<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { t } from '../i18n';
import { useActivityStore } from '../stores/activity';
import { useChatStore, type ChatItem } from '../stores/chat';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import ChatComposer from './ChatComposer.vue';
import ChatEntry from './ChatEntry.vue';

/** The main area: the conversation, its cards and the place to write. */
const emit = defineEmits<{ action: [action: string] }>();

const chat = useChatStore();
const activity = useActivityStore();
const studio = useStudioStore();
const permissions = usePermissionsStore();

const scroller = ref<HTMLElement | null>(null);
const composer = ref<InstanceType<typeof ChatComposer> | null>(null);
/** Follows new messages only while the person is reading the end. */
const following = ref(true);

const canPropose = computed(
  () =>
    !permissions.writesLocked &&
    (permissions.view?.operations.some((entry) => entry.effective !== 'block') ?? false),
);
/** Only what StudioMate can do now. */
const suggestions = computed(() => {
  const list = [t('suggestions.tracks'), t('suggestions.instruments')];
  if (canPropose.value) {
    list.push(t('suggestions.session'));
    if (studio.studio?.selectedTrackId) list.push(t('suggestions.clip'));
  }
  return list;
});
/** Card states that still wait for the person or for Live. */
const OPEN_STATES = new Set(['pending', 'executing', 'draft', 'approved', 'running']);

function isDecided(item: ChatItem): boolean {
  if (item.kind === 'proposal') {
    const status = activity.proposal(item.requestId)?.status;
    return status !== undefined && !OPEN_STATES.has(status);
  }
  if (item.kind === 'plan') {
    const status = activity.plan(item.planId)?.status;
    return status !== undefined && !OPEN_STATES.has(status);
  }
  return false;
}

/**
 * After the person decides the cards that close the conversation, the model can go on with the
 * request. It never does so on its own: that would spend calls the person did not ask for.
 */
const canContinue = computed(() => {
  const items = chat.conversation.items;
  // The cards after the last message: what the model proposed in its last turn.
  const cards: ChatItem[] = [];
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (!item || item.kind === 'user' || item.kind === 'assistant') break;
    if (item.kind !== 'external') cards.unshift(item);
  }
  return !chat.sending && cards.length > 0 && cards.every(isDecided);
});

async function continueConversation(): Promise<void> {
  await chat.send(t('chat.continueMessage'), null);
}

const lastText = computed(() => {
  const last = chat.conversation.items.at(-1);
  return last?.kind === 'assistant' ? last.text.length : chat.conversation.items.length;
});

function onScroll(): void {
  const element = scroller.value;
  if (!element) return;
  following.value = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
}

async function useSuggestion(text: string): Promise<void> {
  chat.draft = text;
  await nextTick();
  composer.value?.focus();
}

watch(lastText, async () => {
  if (!following.value) return;
  await nextTick();
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight });
});
</script>

<template>
  <section class="chat" :aria-label="t('chat.title')">
    <div ref="scroller" class="scroller" @scroll="onScroll">
      <div class="column">
        <div v-if="chat.isEmpty" class="empty">
          <h1>{{ t('chat.emptyTitle') }}</h1>
          <p class="muted">
            {{ studio.status.connected ? t('chat.emptyConnected') : t('chat.emptyDisconnected') }}
          </p>
          <div v-if="studio.status.connected" class="suggestions">
            <button
              v-for="text in suggestions"
              :key="text"
              type="button"
              @click="useSuggestion(text)"
            >
              {{ text }}
            </button>
          </div>
        </div>
        <div v-else class="toolbar">
          <button type="button" class="quiet small" @click="chat.startNew()">
            {{ t('chat.newConversation') }}
          </button>
        </div>
        <ol v-if="!chat.isEmpty" class="items" aria-live="polite">
          <li v-for="item in chat.conversation.items" :key="item.id">
            <ChatEntry :item="item" @action="(action) => emit('action', action)" />
          </li>
        </ol>
        <div v-if="canContinue" class="continue">
          <button type="button" @click="continueConversation">{{ t('chat.continue') }}</button>
          <span class="small muted">{{ t('chat.continueHint') }}</span>
        </div>
      </div>
    </div>
    <div class="composer-wrap">
      <ChatComposer ref="composer" />
    </div>
  </section>
</template>

<style scoped>
.chat {
  display: grid;
  grid-template-rows: 1fr auto;
  min-height: 0;
  min-width: 0;
}

.scroller {
  overflow-y: auto;
  min-height: 0;
}

.column {
  width: min(760px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-4);
}

.empty {
  display: grid;
  gap: var(--space-3);
  padding-top: 12vh;
  text-align: center;
  justify-items: center;
}

.continue {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.suggestions {
  display: grid;
  gap: var(--space-2);
  width: min(460px, 100%);
  margin-top: var(--space-3);
}

.suggestions button {
  justify-content: flex-start;
  min-height: 40px;
  white-space: normal;
  text-align: left;
  background: var(--surface);
}

.toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: var(--space-2);
}

.items {
  display: grid;
  gap: var(--space-5);
  margin: 0;
  padding: 0;
  list-style: none;
}

.items > li {
  display: grid;
  min-width: 0;
}

.composer-wrap {
  width: min(760px, 100%);
  margin: 0 auto;
  padding: 0 var(--space-4) var(--space-4);
}

@media (max-width: 520px) {
  .column {
    padding: var(--space-4) var(--space-3);
  }

  .composer-wrap {
    padding: 0 var(--space-2) var(--space-2);
  }

  .empty {
    padding-top: 4vh;
  }
}
</style>
