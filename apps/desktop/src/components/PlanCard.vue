<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import {
  blockerNotice,
  changeRow,
  fieldLabel,
  guidanceFor,
  isPrimaryField,
  issueLabel,
  operationLabel,
  valueLabel,
} from '../labels';
import { useActivityStore } from '../stores/activity';
import { useChatStore } from '../stores/chat';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import { useUiStore, type SettingsSection } from '../stores/ui';
import type { PlanStep } from '../types';
import PlanImport from './PlanImport.vue';
import PlanMusic from './PlanMusic.vue';
import PlanSound from './PlanSound.vue';
import StepEditor from './StepEditor.vue';

/**
 * A plan the person approves once. Built from the trusted process's plan object; any edit
 * produces a new version that must be approved again.
 */
const props = defineProps<{ planId: string }>();

const activity = useActivityStore();
const studio = useStudioStore();
const chat = useChatStore();
const permissions = usePermissionsStore();
const ui = useUiStore();

const showDetails = ref(false);
const editingStep = ref<string | null>(null);

const plan = computed(() => activity.plan(props.planId));
const busy = computed(() => activity.isBusy(props.planId));
const isDraft = computed(() => plan.value?.status === 'draft');
const included = computed(() => plan.value?.steps.filter((step) => !step.excluded) ?? []);
const blocked = computed(() => included.value.filter((step) => step.issues.length > 0));
/** What stops the whole plan now (no pairing, lock...), with the one action that fixes it. */
const blocker = computed(() =>
  isDraft.value && plan.value?.blocker
    ? blockerNotice(plan.value.blocker.code, plan.value.blocker.reason)
    : null,
);
const canApprove = computed(() => Boolean(plan.value?.ready) && !plan.value?.blocker);
/** What is different in the set the plan was checked against again. */
const review = computed(() => {
  const value = isDraft.value ? plan.value?.review : undefined;
  if (!value) return null;
  return {
    differences: value.differences.map((row) =>
      t('plan.difference', {
        field: fieldLabel(row.field),
        was: valueLabel(row.field, row.was),
        now: valueLabel(row.field, row.now),
      }),
    ),
    issues: value.newIssues.map((row) => issueLabel(row.issue)),
  };
});
const canResume = computed(
  () => plan.value?.status === 'partial' || plan.value?.status === 'failed',
);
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
  // Singular and plural are separate texts: "1 pista nueva", "4 pistas nuevas".
  const counted = (n: number, one: string, many: string) => (n === 1 ? t(one) : t(many, { n }));
  if (value.newTracks) parts.push(counted(value.newTracks, 'plan.newTrack', 'plan.newTracks'));
  if (value.newClips) parts.push(counted(value.newClips, 'plan.newClip', 'plan.newClips'));
  if (value.newScenes) parts.push(counted(value.newScenes, 'plan.newScene', 'plan.newScenes'));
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

/** A step's failure in words; the technical message stays in the details. */
const stepError = (step: PlanStep): string => {
  if (!step.error) return '';
  if (step.reconciled === true) return t('plan.reconciledApplied');
  if (step.reconciled === null) return t('plan.reconciledUnknown');
  return guidanceFor(step.error.code, step.error.message).text;
};

/** The blocker's action, done from the card: the conversation stays where it is. */
async function runAction(action: string): Promise<void> {
  if (action === 'pair') ui.openPairing = true;
  else if (action === 'unlock') {
    await permissions.unlock();
    await studio.refreshStatus();
    await activity.refreshPlan(props.planId);
  } else if (action.startsWith('settings:')) {
    ui.openSettings(action.slice('settings:'.length) as SettingsSection);
  } else {
    await studio.refreshStatus();
    await activity.refreshPlan(props.planId);
  }
}

async function resume(): Promise<void> {
  const next = await activity.resumePlan(props.planId);
  if (next) chat.showPlan(next.id);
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
    <p v-if="isDraft && plan.resumedFrom" class="small muted">
      {{ t('plan.resumed') }}
      {{ t('plan.resumedConfirmed', { n: plan.resumedFrom.confirmed.length })
      }}<template v-if="plan.resumedFrom.repeated.length"
        >. {{ t('plan.resumedRepeated', { n: plan.resumedFrom.repeated.length }) }}</template
      >
    </p>
    <p class="small muted">
      {{ t('plan.stepsCount', { n: included.length })
      }}<template v-if="resources"> · {{ resources }}</template>
    </p>

    <PlanMusic :plan="plan" />
    <PlanImport :plan="plan" />
    <PlanSound :plan="plan" />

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
          <p v-if="step.error" class="small problem">{{ stepError(step) }}</p>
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

    <div v-if="review" class="review small">
      <p v-if="review.differences.length || review.issues.length">{{ t('plan.review') }}</p>
      <p v-else>{{ t('plan.reviewSame') }}</p>
      <ul v-if="review.differences.length || review.issues.length">
        <li v-for="line in review.differences" :key="line">{{ line }}</li>
        <li v-for="line in review.issues" :key="line" class="warn">{{ line }}</li>
      </ul>
      <p class="muted">{{ t('plan.reapprove') }}</p>
    </div>
    <div v-if="blocker" class="blocker" role="status">
      <p>{{ blocker.text }}</p>
      <button
        v-if="blocker.action"
        type="button"
        class="primary small"
        @click="runAction(blocker.action.action)"
      >
        {{ blocker.action.label }}
      </button>
    </div>
    <div v-if="isDraft" class="actions">
      <button
        type="button"
        class="primary"
        :disabled="busy || !canApprove"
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
    <div v-else class="actions">
      <button v-if="canResume" type="button" :disabled="busy" @click="resume">
        {{ t('plan.resume') }}
      </button>
      <button
        type="button"
        class="quiet small"
        :aria-expanded="showDetails"
        @click="showDetails = !showDetails"
      >
        {{ t('cards.details') }}
      </button>
    </div>
    <p v-if="canResume" class="small muted">{{ t('plan.resumeHint') }}</p>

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
          <span v-if="step.error" class="muted"> ({{ step.error.message }})</span>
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

.blocker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--attention-soft);
  color: var(--attention);
}

.blocker p {
  margin: 0;
  flex: 1 1 240px;
}

.review {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--surface-2);
}

.review p,
.review ul {
  margin: 0;
}

.review ul {
  padding-left: 18px;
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
