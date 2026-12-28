<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import {
  changeRow,
  fieldLabel,
  isPrimaryField,
  issueLabel,
  operationLabel,
  valueLabel,
} from '../labels';
import { useActivityStore } from '../stores/activity';
import { useStudioStore } from '../stores/studio';
import type { PlanStep } from '../types';
import StepEditor from './StepEditor.vue';

/**
 * A plan the person approves once. Built from the trusted process's plan object; any edit
 * produces a new version that must be approved again.
 */
const props = defineProps<{ planId: string }>();

const activity = useActivityStore();
const studio = useStudioStore();

const showDetails = ref(false);
const editingStep = ref<string | null>(null);

const plan = computed(() => activity.plan(props.planId));
const busy = computed(() => activity.isBusy(props.planId));
const isDraft = computed(() => plan.value?.status === 'draft');
const included = computed(() => plan.value?.steps.filter((step) => !step.excluded) ?? []);
const blocked = computed(() => included.value.filter((step) => step.issues.length > 0));
const tone = computed(() => {
  switch (plan.value?.status) {
    case 'draft':
    case 'running':
    case 'partial':
      return 'attention';
    case 'done':
      return 'ok';
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
});
const originLabel = computed(() => {
  const origin = plan.value?.origin ?? '';
  if (origin === 'assistant') return t('cards.fromAssistant');
  if (origin === 'manual' || origin === 'app') return t('cards.fromYou');
  return t('cards.fromExternal', { client: origin });
});
const resources = computed(() => {
  const value = plan.value?.resources;
  if (!value) return '';
  const parts: string[] = [];
  if (value.newTracks) parts.push(t('plan.newTracks', { n: value.newTracks }));
  if (value.newClips) parts.push(t('plan.newClips', { n: value.newClips }));
  if (value.newScenes) parts.push(t('plan.newScenes', { n: value.newScenes }));
  if (value.trackLimit !== null) parts.push(t('plan.trackLimit', { n: value.trackLimit }));
  return parts.join(' · ');
});

function summary(step: PlanStep): string {
  return step.preview
    .filter((row) => isPrimaryField(row.field) && row.after !== null && row.field !== 'track')
    .slice(0, 3)
    .map(changeRow)
    .map((row) => `${row.label}: ${row.after}`)
    .join(' · ');
}

const stepIcon = (step: PlanStep): string =>
  step.excluded
    ? '–'
    : ({ done: '✓', failed: '✕', running: '…', skipped: '–', 'not-run': '·', pending: '○' }[
        step.status
      ] ?? '○');

async function toggleStep(step: PlanStep): Promise<void> {
  await activity.editStep(props.planId, step.id, { excluded: !step.excluded });
}

async function saveStep(step: PlanStep, args: Record<string, unknown>): Promise<void> {
  editingStep.value = null;
  await activity.editStep(props.planId, step.id, { args });
}

async function approve(): Promise<void> {
  if (!plan.value) return;
  await activity.approvePlan(plan.value);
  await studio.refreshStudio();
}
</script>

<template>
  <article v-if="plan" class="card" :class="tone" :aria-label="plan.goal">
    <header class="card-head">
      <span class="seal">{{ t('plan.seal') }}</span>
      <span class="small muted">{{ originLabel }}</span>
      <span class="pill" :class="tone" role="status">{{ t(`plan.status_${plan.status}`) }}</span>
    </header>

    <h3>{{ plan.goal }}</h3>
    <p class="small muted">
      {{ t('plan.stepsCount', { n: included.length })
      }}<template v-if="resources"> · {{ resources }}</template>
    </p>

    <ol class="steps">
      <li
        v-for="step in plan.steps"
        :key="step.id"
        :class="{ excluded: step.excluded, issue: step.issues.length > 0 && !step.excluded }"
      >
        <span class="icon" :class="step.status" aria-hidden="true">{{ stepIcon(step) }}</span>
        <div class="step-body">
          <div class="step-title">
            <strong>{{ operationLabel(step.operation) }}</strong>
            <span v-if="summary(step)" class="small muted">{{ summary(step) }}</span>
          </div>
          <p v-for="issue in step.excluded ? [] : step.issues" :key="issue" class="small warn">
            {{ issueLabel(issue) }}
          </p>
          <p v-if="step.error" class="small problem">{{ step.error.message }}</p>
          <StepEditor
            v-if="editingStep === step.id"
            :args="step.args"
            @save="(args) => saveStep(step, args)"
            @cancel="editingStep = null"
          />
          <div v-else-if="isDraft" class="row step-actions">
            <label class="small">
              <input
                type="checkbox"
                :checked="!step.excluded"
                :disabled="busy"
                @change="toggleStep(step)"
              />
              {{ t('plan.include') }}
            </label>
            <button
              v-if="!step.excluded"
              type="button"
              class="quiet small"
              :disabled="busy"
              @click="editingStep = step.id"
            >
              {{ t('cards.modify') }}
            </button>
          </div>
        </div>
      </li>
    </ol>

    <p v-if="isDraft" class="small muted">
      {{ studio.status.simulated ? t('cards.onSimulator') : t('plan.strategy') }}
    </p>
    <p v-if="isDraft && blocked.length" class="small warn">
      {{ t('plan.blockedSteps', { n: blocked.length }) }}
    </p>

    <div v-if="isDraft" class="actions">
      <button
        type="button"
        class="primary"
        :disabled="busy || !plan.ready"
        @click="approve"
        @keydown.enter.prevent
      >
        {{ t('plan.approve', { n: included.length }) }}
      </button>
      <button type="button" :disabled="busy" @click="activity.refreshPlan(planId)">
        {{ t('plan.recheck') }}
      </button>
      <button type="button" :disabled="busy" @click="activity.cancelPlan(planId)">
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

    <div v-if="showDetails" class="details small">
      <p>{{ t('plan.detailsOrder') }}</p>
      <p>{{ t('plan.detailsUndo') }}</p>
      <ul>
        <li v-for="step in plan.steps" :key="step.id">
          {{ operationLabel(step.operation) }}:
          <span v-for="row in step.preview" :key="row.field">
            {{ fieldLabel(row.field) }} {{ valueLabel(row.field, row.before) }} →
            {{ valueLabel(row.field, row.after) }};
          </span>
        </li>
      </ul>
    </div>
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
  max-width: 620px;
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

.steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.steps li {
  display: grid;
  grid-template-columns: 20px 1fr;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-s);
  background: var(--surface);
}

.steps li.excluded {
  opacity: 0.55;
}

.steps li.issue {
  background: var(--attention-soft);
}

.icon {
  font-weight: 600;
  color: var(--muted);
  text-align: center;
}

.icon.done {
  color: var(--ok);
}

.icon.failed {
  color: var(--danger);
}

.step-body {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.step-title {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  align-items: baseline;
}

.step-actions {
  gap: var(--space-3);
}

.step-actions input {
  min-height: auto;
}

.actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.warn {
  color: var(--attention);
}

.problem {
  color: var(--danger);
}

.details {
  display: grid;
  gap: var(--space-1);
  padding-top: var(--space-2);
  border-top: 1px dashed var(--line);
  color: var(--ink-2);
}

.details ul {
  margin: 0;
  padding-left: 18px;
}
</style>
