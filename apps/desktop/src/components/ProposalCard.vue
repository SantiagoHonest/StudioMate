<script setup lang="ts">
import { computed, ref } from 'vue';
import { useNow } from '../composables/useNow';
import { t } from '../i18n';
import {
  fieldLabel,
  guidanceFor,
  changeRow,
  isPrimaryField,
  operationLabel,
  valueLabel,
} from '../labels';
import { useActivityStore } from '../stores/activity';
import { useStudioStore } from '../stores/studio';
import type { CardStatus } from '../types';
import StepEditor from './StepEditor.vue';

/**
 * A change waiting for the person. Built only from the object the trusted process keeps,
 * never from model text; the same card updates as the change moves on.
 */
const props = defineProps<{ requestId: string }>();

const activity = useActivityStore();
const studio = useStudioStore();

const showDetails = ref(false);
const editing = ref(false);
const now = useNow();

const card = computed(() => activity.proposal(props.requestId));
const busy = computed(() => activity.isBusy(props.requestId));
const status = computed<CardStatus | 'verified-pending'>(() => {
  const value = card.value?.status ?? 'expired';
  if (value === 'applied' && card.value?.verified === false) return 'verified-pending';
  return value;
});
const tone = computed(() => {
  switch (status.value) {
    case 'pending':
    case 'executing':
    case 'verified-pending':
    case 'unknown':
      return 'attention';
    case 'applied':
      return 'ok';
    case 'conflict':
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
});
const primary = computed(
  () => card.value?.preview.filter((row) => isPrimaryField(row.field)).map(changeRow) ?? [],
);
const secondary = computed(
  () => card.value?.preview.filter((row) => !isPrimaryField(row.field)) ?? [],
);
const originLabel = computed(() => {
  const origin = card.value?.origin ?? '';
  if (origin === 'assistant') return t('cards.fromAssistant');
  if (origin === 'manual') return t('cards.fromYou');
  return t('cards.fromExternal', { client: origin });
});
const minutesLeft = computed(() =>
  Math.max(0, Math.ceil(((card.value?.expiresAt ?? 0) - now.value) / 60_000)),
);
const consequence = computed(() =>
  studio.status.simulated ? t('cards.onSimulator') : t('cards.onLive'),
);
const guidance = computed(() =>
  card.value?.error ? guidanceFor(card.value.error.code, card.value.error.message) : null,
);

async function approve(): Promise<void> {
  await activity.approve(props.requestId);
  await studio.refreshStudio();
}

async function saveEdit(args: Record<string, unknown>): Promise<void> {
  if (!card.value) return;
  editing.value = false;
  await activity.modify(props.requestId, card.value.operation, args);
}
</script>

<template>
  <article v-if="card" class="card" :class="tone" :aria-label="operationLabel(card.operation)">
    <header class="card-head">
      <span class="seal">{{ t('cards.seal') }}</span>
      <span class="small muted">{{ originLabel }}</span>
      <span class="pill" :class="tone" role="status">{{ t(`cards.status_${status}`) }}</span>
    </header>

    <h3>{{ operationLabel(card.operation) }}</h3>

    <dl class="changes">
      <template v-for="row in primary" :key="row.field">
        <dt>{{ row.label }}</dt>
        <dd>
          <template v-if="row.before">
            <span class="before">{{ row.before }}</span>
            <span aria-hidden="true">→</span>
            <span class="visually-hidden">{{ t('cards.becomes') }}</span>
          </template>
          <strong>{{ row.after }}</strong>
        </dd>
      </template>
    </dl>

    <p class="small muted">{{ consequence }}</p>
    <p v-if="status === 'pending'" class="small muted">
      {{ t('cards.expiresIn', { n: minutesLeft }) }}
    </p>
    <p v-if="guidance" class="small problem">{{ guidance.text }}</p>

    <StepEditor
      v-if="editing && card.status === 'pending'"
      :args="card.input"
      @save="saveEdit"
      @cancel="editing = false"
    />

    <div v-else-if="card.status === 'pending'" class="actions">
      <button
        type="button"
        class="primary"
        :disabled="busy"
        @click="approve"
        @keydown.enter.prevent
      >
        {{ t('cards.approve') }}
      </button>
      <button type="button" :disabled="busy" @click="editing = true">
        {{ t('cards.modify') }}
      </button>
      <button type="button" :disabled="busy" @click="activity.reject(requestId)">
        {{ t('cards.reject') }}
      </button>
      <button
        type="button"
        class="quiet"
        :aria-expanded="showDetails"
        @click="showDetails = !showDetails"
      >
        {{ t('cards.details') }}
      </button>
    </div>
    <button
      v-else
      type="button"
      class="quiet small"
      :aria-expanded="showDetails"
      @click="showDetails = !showDetails"
    >
      {{ t('cards.details') }}
    </button>

    <dl v-if="showDetails" class="changes details">
      <template v-for="row in secondary" :key="row.field">
        <dt>{{ fieldLabel(row.field) }}</dt>
        <dd>{{ valueLabel(row.field, row.before) }} → {{ valueLabel(row.field, row.after) }}</dd>
      </template>
      <dt>{{ t('cards.reference') }}</dt>
      <dd>
        <code>{{ card.requestId.slice(0, 8) }}</code>
      </dd>
      <template v-if="card.error">
        <dt>{{ t('cards.technical') }}</dt>
        <dd>{{ card.error.message }}</dd>
      </template>
    </dl>
  </article>
</template>

<style scoped>
.card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--raised);
  box-shadow: var(--shadow);
  max-width: 560px;
}

.card.attention {
  border-left-color: var(--attention);
}

.card.ok {
  border-left-color: var(--ok);
}

.card.danger {
  border-left-color: var(--danger);
}

.card-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.card-head .pill {
  margin-left: auto;
}

.seal {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-2);
}

.changes {
  display: grid;
  grid-template-columns: minmax(90px, max-content) 1fr;
  gap: 4px var(--space-3);
  margin: 0;
}

.changes dt {
  color: var(--muted);
}

.changes dd {
  margin: 0;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
  overflow-wrap: anywhere;
}

.before {
  color: var(--muted);
  text-decoration: line-through;
}

.details {
  padding-top: var(--space-2);
  border-top: 1px dashed var(--line);
  font-size: var(--text-s);
}

.actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.problem {
  color: var(--danger);
}
</style>
