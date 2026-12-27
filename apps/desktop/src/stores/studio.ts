import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { errorOf, tauriTransport, type HostError, type HostTransport } from '../host';
import type {
  ChatEntry,
  Connections,
  HistoryEntry,
  OperationResult,
  PlanStep,
  PolicyView,
  Profile,
  ProposalView,
  Rule,
  ScriptStatus,
  Status,
  Studio,
  Track,
  WriteOperation,
} from '../types';

let transport: HostTransport = tauriTransport;

/** Tests replace the trusted process with a double. */
export function useTransport(next: HostTransport): void {
  transport = next;
}

/**
 * Holds what the views show. It decides nothing: every permission, proposal and change is
 * decided by the trusted process, and this store only asks and displays.
 */
export const useStudioStore = defineStore('studio', () => {
  const status = ref<Status>({ target: null, connected: false, simulated: false, error: null });
  const studio = ref<Studio | null>(null);
  const policy = ref<PolicyView | null>(null);
  const proposals = ref<ProposalView[]>([]);
  const history = ref<HistoryEntry[]>([]);
  const script = ref<ScriptStatus | null>(null);
  const connections = ref<Connections | null>(null);
  const models = ref<string[]>([]);
  const selectedModel = ref('');
  const chat = ref<ChatEntry[]>([]);
  const pairingWord = ref<string | null>(null);
  const busy = ref(false);
  const thinking = ref(false);
  const error = ref<HostError | null>(null);
  const notice = ref<string | null>(null);

  const isLive = computed(() => status.value.target === 'ableton');
  const writesLocked = computed(() => policy.value?.policy.writesLocked ?? false);
  const lockedTracks = computed<Track[]>(() => studio.value?.tracks.filter((t) => t.locked) ?? []);

  async function call<T>(method: string, params?: Record<string, unknown>): Promise<T | null> {
    try {
      error.value = null;
      return await transport.call<T>(method, params);
    } catch (failure) {
      error.value = errorOf(failure);
      return null;
    }
  }

  async function refreshStatus(): Promise<void> {
    const next = await call<Status>('status');
    if (next) status.value = next;
  }

  async function refreshStudio(): Promise<void> {
    await refreshStatus();
    studio.value = status.value.connected ? await call<Studio>('studio') : null;
  }

  async function refreshPermissions(): Promise<void> {
    const [nextPolicy, nextProposals, nextHistory] = await Promise.all([
      call<PolicyView>('getPolicy'),
      call<ProposalView[]>('proposals'),
      call<HistoryEntry[]>('history'),
    ]);
    if (nextPolicy) policy.value = nextPolicy;
    proposals.value = nextProposals ?? [];
    history.value = nextHistory ?? [];
  }

  async function refreshAll(): Promise<void> {
    await Promise.all([refreshStudio(), refreshPermissions(), refreshScript()]);
  }

  async function connect(target: 'simulator' | 'ableton'): Promise<void> {
    busy.value = true;
    pairingWord.value = null;
    const next = await call<Status>('connect', { target });
    if (next) status.value = next;
    await refreshAll();
    busy.value = false;
  }

  async function disconnect(): Promise<void> {
    await call('disconnect');
    studio.value = null;
    await refreshAll();
  }

  async function startPairing(): Promise<void> {
    const result = await call<{ word: string }>('pairBegin');
    pairingWord.value = result?.word ?? null;
  }

  async function finishPairing(code: string): Promise<boolean> {
    const done = (await call('pairFinish', { code })) !== null;
    if (done) pairingWord.value = null;
    await refreshStatus();
    return done;
  }

  async function lockWrites(): Promise<void> {
    const next = await call<PolicyView>('lockWrites');
    if (next) policy.value = next;
    await refreshAll();
  }

  async function unlockWrites(): Promise<void> {
    const next = await call<PolicyView>('unlockWrites');
    if (next) policy.value = next;
  }

  async function setProfile(profile: Profile): Promise<void> {
    const next = await call<PolicyView>('setProfile', { profile });
    if (next) policy.value = next;
  }

  async function setRule(operation: WriteOperation, rule: Rule): Promise<void> {
    const next = await call<PolicyView>('setRule', { operation, rule });
    if (next) policy.value = next;
  }

  async function setTrackLock(track: Track, locked: boolean): Promise<void> {
    await call('setTrackLock', { track: { id: track.id, name: track.name }, locked });
    await refreshAll();
  }

  async function execute(operation: WriteOperation, args: Record<string, unknown>): Promise<void> {
    const result = await call<OperationResult>('execute', { operation, args });
    if (result && !result.ok && result.error?.code !== 'APPROVAL_REQUIRED') {
      error.value = result.error ?? null;
    }
    await refreshAll();
  }

  async function approve(requestId: string): Promise<void> {
    const result = await call<OperationResult>('approve', { requestId });
    if (result && !result.ok) error.value = result.error ?? null;
    await refreshAll();
  }

  async function reject(requestId: string): Promise<void> {
    await call('reject', { requestId });
    await refreshPermissions();
  }

  async function previewPlan(
    steps: { operation: string; args: Record<string, unknown> }[],
  ): Promise<PlanStep[] | null> {
    const result = await call<{ steps: PlanStep[] }>('previewPlan', { steps });
    return result?.steps ?? null;
  }

  async function refreshScript(): Promise<void> {
    script.value = await call<ScriptStatus>('scriptStatus');
  }

  async function scriptAction(method: 'installScript' | 'uninstallScript' | 'restoreScript') {
    const next = await call<ScriptStatus>(method);
    if (next) script.value = next;
  }

  async function loadConnections(): Promise<void> {
    connections.value = await call<Connections>('connections');
    models.value = (await call<string[]>('ollamaModels')) ?? [];
    if (!selectedModel.value && models.value.length > 0)
      selectedModel.value = models.value[0] ?? '';
  }

  async function ask(text: string): Promise<void> {
    chat.value = [...chat.value, { role: 'user', text }];
    thinking.value = true;
    const turn = await call<ChatEntry['turn']>('assistantSend', {
      model: selectedModel.value,
      text,
    });
    thinking.value = false;
    if (turn) chat.value = [...chat.value, { role: 'assistant', text: turn.reply, turn }];
    await refreshPermissions();
  }

  async function resetChat(): Promise<void> {
    await call('assistantReset');
    chat.value = [];
  }

  return {
    status,
    studio,
    policy,
    proposals,
    history,
    script,
    connections,
    models,
    selectedModel,
    chat,
    pairingWord,
    busy,
    thinking,
    error,
    notice,
    isLive,
    writesLocked,
    lockedTracks,
    refreshStatus,
    refreshStudio,
    refreshPermissions,
    refreshAll,
    connect,
    disconnect,
    startPairing,
    finishPairing,
    lockWrites,
    unlockWrites,
    setProfile,
    setRule,
    setTrackLock,
    execute,
    approve,
    reject,
    previewPlan,
    refreshScript,
    scriptAction,
    loadConnections,
    ask,
    resetChat,
  };
});
