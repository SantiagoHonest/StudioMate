import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { host } from '../host';
import type {
  AssistantSettings,
  AssistantTurn,
  ProviderId,
  SecretStatus,
  ShareLevel,
} from '../types';
import { lastError, native, request } from './request';

export type ChatItem =
  | { kind: 'user'; id: string; text: string; trackName: string | null }
  | {
      kind: 'assistant';
      id: string;
      text: string;
      streaming: boolean;
      activity: AssistantTurn['activity'];
      cancelled: boolean;
      failed: boolean;
      /** Performance mode held the local model back: the text to send again on request. */
      deferredText?: string | null;
    }
  /** Cards show the trusted process's own objects, looked up by id. */
  | { kind: 'proposal'; id: string; requestId: string }
  | { kind: 'plan'; id: string; planId: string }
  | { kind: 'external'; id: string; client: string };

export interface Conversation {
  id: string;
  title: string;
  items: ChatItem[];
  startedAt: number;
}

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++counter}`;

/**
 * The conversation with the assistant. Conversations live in memory while the app is open;
 * nothing is written to disk. Proposals and plans the model creates arrive as ids, and the
 * cards read the real objects from the activity store.
 */
export const useChatStore = defineStore('chat', () => {
  const conversation = ref<Conversation>(newConversation());
  const archive = ref<Conversation[]>([]);
  const draft = ref('');
  const sending = ref(false);
  const settings = ref<AssistantSettings | null>(null);
  const secrets = ref<SecretStatus | null>(null);
  const models = ref<Partial<Record<ProviderId, string[]>>>({});
  const modelError = ref<Partial<Record<ProviderId, string>>>({});
  const contextTrackId = ref<string | null>(null);
  let streamingTurn: string | null = null;

  const provider = computed<ProviderId>(() => settings.value?.selected ?? 'ollama');
  const model = computed(() => {
    const chosen = settings.value?.providers[provider.value].model;
    return chosen ?? models.value[provider.value]?.[0] ?? '';
  });
  const isEmpty = computed(() => conversation.value.items.length === 0);

  function newConversation(): Conversation {
    return { id: nextId('c'), title: '', items: [], startedAt: Date.now() };
  }

  function add(item: ChatItem): void {
    conversation.value.items.push(item);
  }

  /** Shows a proposal or plan in the flow once, wherever it came from. */
  function showProposal(requestId: string): void {
    const items = conversation.value.items;
    if (!items.some((item) => item.kind === 'proposal' && item.requestId === requestId)) {
      add({ kind: 'proposal', id: nextId('p'), requestId });
    }
  }

  function showPlan(planId: string): void {
    const items = conversation.value.items;
    if (!items.some((item) => item.kind === 'plan' && item.planId === planId)) {
      add({ kind: 'plan', id: nextId('l'), planId });
    }
  }

  function showExternal(client: string): void {
    add({ kind: 'external', id: nextId('e'), client });
  }

  /** Streamed text from the host, for the answer being written. */
  function appendDelta(turnId: string, text: string): void {
    if (turnId !== streamingTurn) return;
    const last = conversation.value.items.find(
      (item) => item.kind === 'assistant' && item.id === turnId,
    );
    if (last?.kind === 'assistant') last.text += text;
  }

  async function send(text: string, trackName: string | null, force = false): Promise<void> {
    const clean = text.trim();
    if (!clean || sending.value || !model.value) return;
    sending.value = true;
    draft.value = '';
    if (!conversation.value.title) conversation.value.title = clean.slice(0, 60);
    add({ kind: 'user', id: nextId('u'), text: clean, trackName });
    const turnId = nextId('a');
    streamingTurn = turnId;
    add({
      kind: 'assistant',
      id: turnId,
      text: '',
      streaming: true,
      activity: [],
      cancelled: false,
      failed: false,
    });
    const turn = await request<AssistantTurn>('assistantSend', {
      provider: provider.value,
      model: model.value,
      text: clean,
      turnId,
      trackId: contextTrackId.value,
      ...(force ? { force: true } : {}),
    });
    streamingTurn = null;
    const item = conversation.value.items.find((entry) => entry.id === turnId);
    if (item?.kind === 'assistant') {
      item.streaming = false;
      if (turn) {
        item.text = turn.reply;
        item.activity = turn.activity;
        item.cancelled = turn.cancelled;
        item.deferredText = turn.deferred ? clean : null;
      } else {
        item.failed = true;
      }
    }
    for (const id of turn?.proposals ?? []) showProposal(id);
    for (const id of turn?.plans ?? []) showPlan(id);
    sending.value = false;
  }

  /** "Responder igualmente": the held message goes to the local model even while Live plays. */
  async function answerAnyway(itemId: string): Promise<void> {
    const items = conversation.value.items;
    const index = items.findIndex((entry) => entry.id === itemId);
    const item = items[index];
    if (item?.kind !== 'assistant' || !item.deferredText) return;
    const previous = items[index - 1];
    const trackName = previous?.kind === 'user' ? previous.trackName : null;
    const text = item.deferredText;
    // The held exchange is replaced by the real one.
    items.splice(previous?.kind === 'user' ? index - 1 : index, previous?.kind === 'user' ? 2 : 1);
    await send(text, trackName, true);
  }

  async function cancel(): Promise<void> {
    await request('assistantCancel');
  }

  async function startNew(): Promise<void> {
    if (sending.value) await cancel();
    if (!isEmpty.value) archive.value = [conversation.value, ...archive.value].slice(0, 20);
    conversation.value = newConversation();
    await request('assistantReset');
  }

  /** Reopens a past conversation to read it; the model starts fresh from there. */
  async function reopen(id: string): Promise<void> {
    const found = archive.value.find((entry) => entry.id === id);
    if (!found) return;
    await startNew();
    archive.value = archive.value.filter((entry) => entry.id !== id);
    conversation.value = found;
  }

  // --- Providers ---

  async function loadSettings(): Promise<void> {
    settings.value = await request<AssistantSettings>('assistantSettings');
    secrets.value = await native<SecretStatus>('secret_status');
    lastError.value = null; // outside the app there is no keychain: not an error to show
  }

  async function loadModels(id: ProviderId): Promise<boolean> {
    const before = lastError.value;
    const list = await request<string[]>('providerModels', { provider: id });
    if (list) {
      models.value = { ...models.value, [id]: list };
      modelError.value = { ...modelError.value, [id]: undefined };
      return true;
    }
    modelError.value = { ...modelError.value, [id]: lastError.value?.code ?? 'INTERNAL' };
    lastError.value = before;
    return false;
  }

  async function updateProvider(
    id: ProviderId,
    change: { enabled?: boolean; share?: ShareLevel; model?: string | null; acceptCost?: boolean },
  ): Promise<boolean> {
    const next = await request<AssistantSettings>('providerUpdate', { provider: id, ...change });
    if (next) settings.value = next;
    return next !== null;
  }

  async function select(id: ProviderId): Promise<void> {
    const next = await request<AssistantSettings>('providerSelect', { provider: id });
    if (next) settings.value = next;
    if (!models.value[id]) await loadModels(id);
  }

  async function saveSecret(id: ProviderId, key: string, baseUrl?: string): Promise<boolean> {
    const next = await native<SecretStatus>('secret_set', {
      provider: id,
      key,
      baseUrl: baseUrl ?? null,
    });
    if (next) secrets.value = next;
    return next !== null;
  }

  async function deleteSecret(id: ProviderId): Promise<void> {
    const next = await native<SecretStatus>('secret_delete', { provider: id });
    if (next) secrets.value = next;
  }

  function listen(): () => void {
    return host().onEvent((event) => {
      if (event.event === 'assistant.delta') {
        const { turnId, text } = event.data as { turnId: string; text: string };
        appendDelta(turnId, text);
      }
    });
  }

  return {
    conversation,
    archive,
    draft,
    sending,
    settings,
    secrets,
    models,
    modelError,
    contextTrackId,
    provider,
    model,
    isEmpty,
    send,
    answerAnyway,
    cancel,
    startNew,
    reopen,
    showProposal,
    showPlan,
    showExternal,
    appendDelta,
    loadSettings,
    loadModels,
    updateProvider,
    select,
    saveSecret,
    deleteSecret,
    listen,
  };
});
