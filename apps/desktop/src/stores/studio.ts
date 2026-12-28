import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type {
  HistoryEntry,
  ScriptStatus,
  Status,
  Studio,
  Target,
  Track,
  TrackDetails,
} from '../types';
import { request } from './request';

const EMPTY_STATUS: Status = {
  target: null,
  connected: false,
  simulated: false,
  writes: 'none',
  link: 'none',
  pairingLost: null,
  readOnlyReason: null,
  error: null,
  busy: null,
};

/**
 * What Ableton (or the simulator) looks like right now, and the tools to connect, pair and
 * install the script. It decides nothing: the trusted process does.
 */
export const useStudioStore = defineStore('studio', () => {
  const status = ref<Status>({ ...EMPTY_STATUS });
  const studio = ref<Studio | null>(null);
  const script = ref<ScriptStatus | null>(null);
  const history = ref<HistoryEntry[]>([]);
  const trackDetails = ref<Record<string, TrackDetails>>({});
  const pairingWord = ref<string | null>(null);
  const connecting = ref(false);
  const loaded = ref(false);

  const isLive = computed(() => status.value.target === 'ableton');
  const tracks = computed<Track[]>(() => studio.value?.tracks ?? []);
  const transport = computed(() => studio.value?.transport ?? null);
  const needsPairing = computed(() => isLive.value && status.value.link === 'needs-pairing');

  async function refreshStatus(): Promise<void> {
    const next = await request<Status>('status');
    if (next) status.value = next;
    loaded.value = true;
  }

  async function refreshStudio(): Promise<void> {
    await refreshStatus();
    studio.value = status.value.connected ? await request<Studio>('studio') : null;
  }

  async function refreshScript(): Promise<void> {
    script.value = await request<ScriptStatus>('scriptStatus');
  }

  async function refreshHistory(): Promise<void> {
    history.value = (await request<HistoryEntry[]>('history')) ?? [];
  }

  async function connect(target: Target): Promise<boolean> {
    connecting.value = true;
    pairingWord.value = null;
    const next = await request<Status>('connect', { target });
    if (next) status.value = next;
    await refreshStudio();
    connecting.value = false;
    return status.value.connected;
  }

  async function disconnect(): Promise<void> {
    await request('disconnect');
    studio.value = null;
    await refreshStatus();
  }

  async function loadTrack(trackId: string): Promise<TrackDetails | null> {
    const details = await request<TrackDetails>('trackDetails', { trackId });
    if (details) trackDetails.value = { ...trackDetails.value, [trackId]: details };
    return details;
  }

  async function startPairing(): Promise<void> {
    const result = await request<{ word: string }>('pairBegin');
    pairingWord.value = result?.word ?? null;
  }

  async function finishPairing(code: string): Promise<boolean> {
    const done = (await request('pairFinish', { code })) !== null;
    if (done) pairingWord.value = null;
    await refreshStatus();
    return done;
  }

  /** «Parar todo»: the press is the approval; the host stops every clip and the transport. */
  async function emergencyStop(): Promise<boolean> {
    const done = (await request('emergencyStop')) !== null;
    await refreshStudio();
    return done;
  }

  async function scriptAction(
    method: 'scriptInstall' | 'scriptUninstall' | 'scriptRestore',
    params: Record<string, unknown> = {},
  ): Promise<boolean> {
    const next = await request<ScriptStatus>(method, params);
    if (next) script.value = next;
    return next !== null;
  }

  return {
    status,
    studio,
    script,
    history,
    trackDetails,
    pairingWord,
    connecting,
    loaded,
    isLive,
    tracks,
    transport,
    needsPairing,
    refreshStatus,
    refreshStudio,
    emergencyStop,
    refreshScript,
    refreshHistory,
    connect,
    disconnect,
    loadTrack,
    startPairing,
    finishPairing,
    scriptAction,
  };
});
