<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { activityLabel, guidanceFor } from '../labels';
import type { ChatItem } from '../stores/chat';
import { lastError } from '../stores/request';
import PlanCard from './PlanCard.vue';
import ProposalCard from './ProposalCard.vue';
import SafeMarkdown from './SafeMarkdown.vue';

/** One entry of the conversation: what the person said, what the model said, or a card. */
const props = defineProps<{ item: ChatItem }>();
const emit = defineEmits<{ action: [action: string] }>();

const failure = computed(() =>
  props.item.kind === 'assistant' && props.item.failed && lastError.value
    ? guidanceFor(lastError.value.code, lastError.value.message)
    : null,
);
</script>

<template>
  <div v-if="item.kind === 'user'" class="user">
    <p v-if="item.trackName" class="small muted">
      {{ t('chat.aboutTrack', { name: item.trackName }) }}
    </p>
    <p class="bubble">{{ item.text }}</p>
  </div>

  <div v-else-if="item.kind === 'assistant'" class="assistant">
    <p class="who small">
      {{ t('chat.assistant') }} <span class="muted">· {{ t('chat.interpretation') }}</span>
    </p>
    <SafeMarkdown v-if="item.text" :text="item.text" />
    <p v-if="item.streaming && !item.text" class="thinking muted" role="status">
      {{ item.activity.length ? t('chat.working') : t('chat.thinking') }}
    </p>
    <p v-if="item.cancelled" class="small muted">{{ t('chat.cancelled') }}</p>
    <div v-if="item.deferredText" class="row">
      <button type="button" class="small" @click="emit('action', `answerAnyway:${item.id}`)">
        {{ t('chat.answerAnyway') }}
      </button>
    </div>
    <div v-if="failure" class="failure" role="alert">
      <p>{{ failure.text }}</p>
      <div class="row">
        <button
          v-for="action in failure.actions"
          :key="action.action"
          type="button"
          class="small"
          @click="emit('action', action.action)"
        >
          {{ action.label }}
        </button>
      </div>
    </div>
    <details v-if="item.activity.length" class="activity">
      <summary>{{ t('chat.seeActivity', { n: item.activity.length }) }}</summary>
      <ul>
        <li v-for="(entry, index) in item.activity" :key="index" :class="{ failed: !entry.ok }">
          {{ activityLabel(entry.name) }}
          <span v-if="!entry.ok" class="muted"
            >· {{ t(`chat.activity_${entry.code ?? 'failed'}`) }}</span
          >
        </li>
      </ul>
    </details>
  </div>

  <ProposalCard v-else-if="item.kind === 'proposal'" :request-id="item.requestId" />
  <PlanCard v-else-if="item.kind === 'plan'" :plan-id="item.planId" />
  <p v-else-if="item.kind === 'external'" class="external small">
    {{ t('chat.externalRequest', { client: item.client }) }}
  </p>
</template>

<style scoped>
.user {
  display: grid;
  justify-items: end;
  gap: 2px;
}

.bubble {
  max-width: min(560px, 85%);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-l) var(--radius-l) var(--radius-s) var(--radius-l);
  background: var(--surface-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.assistant {
  display: grid;
  gap: var(--space-2);
  max-width: 680px;
  overflow-wrap: anywhere;
}

.who {
  font-weight: 600;
}

.thinking::after {
  content: '…';
  animation: pulse 1.2s infinite;
}

@keyframes pulse {
  50% {
    opacity: 0.3;
  }
}

.failure {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--danger-soft);
  color: var(--danger);
}

.activity ul {
  margin: var(--space-1) 0 0;
  padding-left: 18px;
  font-size: var(--text-s);
  color: var(--ink-2);
}

.activity .failed {
  color: var(--muted);
}

.external {
  justify-self: center;
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  background: var(--attention-soft);
  color: var(--attention);
}
</style>
