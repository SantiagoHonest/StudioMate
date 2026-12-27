<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import ProposalCard from '../components/ProposalCard.vue';
import StateLabel from '../components/StateLabel.vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';
import type { PlanStep, Profile, Rule, WriteOperation } from '../types';

const PROFILES: Profile[] = ['observer', 'assisted', 'custom', 'creative'];
const RULES: Rule[] = ['auto', 'ask', 'block'];
const RULE_TONES = { auto: 'ok', ask: 'warn', block: 'danger' } as const;

const store = useStudioStore();

const now = ref(Date.now());
const plan = ref<PlanStep[] | null>(null);
let clock: ReturnType<typeof setInterval> | undefined;

const profile = computed(() => store.policy?.policy.profile ?? 'observer');
const operations = computed(() => store.policy?.operations ?? []);
const future = computed(() => store.policy?.future ?? []);
const lockedTracks = computed(() => store.policy?.policy.lockedTracks ?? []);
const firstMidiTrack = computed(() => store.studio?.tracks.find((track) => track.type === 'midi'));

function chooseProfile(next: Profile): void {
  void store.setProfile(next);
}

function chooseRule(operation: WriteOperation, event: Event): void {
  const rule = (event.target as HTMLSelectElement).value as Rule;
  void store.setRule(operation, rule);
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('es');
}

function ruleLabel(rule: Rule): string {
  return t(`permissions.${rule}`);
}

function historyLabel(outcome: string): string {
  const key = `outcome.${outcome}`;
  return t(key) === key ? outcome : t(key);
}

/** A sample plan built from the current set, previewed only: nothing is applied. */
async function previewPlan(): Promise<void> {
  const tempo = (store.studio?.transport.tempo ?? 120) + 1;
  const steps: { operation: string; args: Record<string, unknown> }[] = [
    { operation: 'set_tempo', args: { tempo } },
    { operation: 'create_midi_track', args: { name: 'Idea' } },
  ];
  if (firstMidiTrack.value) {
    steps.push({
      operation: 'create_empty_midi_clip',
      args: { trackId: firstMidiTrack.value.id, slotIndex: 0, lengthBars: 4 },
    });
  }
  plan.value = await store.previewPlan(steps);
}

onMounted(() => {
  void store.refreshPermissions();
  clock = setInterval(() => (now.value = Date.now()), 1_000);
});

onBeforeUnmount(() => {
  clearInterval(clock);
});
</script>

<template>
  <section class="card" aria-labelledby="proposals-title">
    <h2 id="proposals-title">{{ t('permissions.proposals') }}</h2>
    <p v-if="store.proposals.length === 0" class="muted">{{ t('permissions.noProposals') }}</p>
    <ProposalCard
      v-for="proposal in store.proposals"
      :key="proposal.requestId"
      :proposal="proposal"
      :now="now"
      @accept="store.approve"
      @reject="store.reject"
    />
  </section>

  <section class="card">
    <fieldset>
      <legend>
        <h2>{{ t('permissions.profile') }}</h2>
      </legend>
      <label v-for="name in PROFILES" :key="name" class="profile">
        <input
          type="radio"
          name="profile"
          :value="name"
          :checked="profile === name"
          @change="chooseProfile(name)"
        />
        <strong>{{ t(`permissions.${name}`) }}</strong>
        <span class="muted">— {{ t(`permissions.${name}Hint`) }}</span>
      </label>
    </fieldset>
  </section>

  <section class="card" aria-labelledby="operations-title">
    <h2 id="operations-title">{{ t('permissions.operations') }}</h2>
    <p class="muted">{{ t('permissions.liveCap') }}</p>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ t('permissions.operations') }}</th>
          <th scope="col">{{ t('permissions.rule') }}</th>
          <th scope="col">{{ t('permissions.effectiveSimulator') }}</th>
          <th scope="col">{{ t('permissions.effectiveLive') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in operations" :key="entry.operation">
          <th scope="row">{{ t(`operation.${entry.operation}`) }}</th>
          <td>
            <select
              :value="entry.rule"
              :aria-label="`${t('permissions.rule')}: ${t(`operation.${entry.operation}`)}`"
              @change="chooseRule(entry.operation, $event)"
            >
              <option v-for="rule in RULES" :key="rule" :value="rule">{{ ruleLabel(rule) }}</option>
            </select>
          </td>
          <td>
            <StateLabel
              :tone="RULE_TONES[entry.effective.simulator]"
              :text="ruleLabel(entry.effective.simulator)"
            />
          </td>
          <td>
            <StateLabel
              :tone="RULE_TONES[entry.effective.live]"
              :text="ruleLabel(entry.effective.live)"
            />
          </td>
        </tr>
        <tr v-for="name in future" :key="name" aria-disabled="true">
          <th scope="row" class="muted">{{ t(`operation.${name}`) }}</th>
          <td colspan="3">
            <select disabled :aria-label="t(`operation.${name}`)">
              <option>{{ t('permissions.future') }}</option>
            </select>
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  <section class="card" aria-labelledby="locks-title">
    <h2 id="locks-title">{{ t('permissions.trackLocks') }}</h2>
    <p class="muted">{{ t('permissions.trackLocksHint') }}</p>
    <ul>
      <li v-for="track in lockedTracks" :key="track.id">{{ track.name || track.id }}</li>
    </ul>
  </section>

  <section class="card" aria-labelledby="plan-title">
    <h2 id="plan-title">{{ t('permissions.plan') }}</h2>
    <p class="muted">{{ t('permissions.planHint') }}</p>
    <p class="row">
      <button type="button" :disabled="!store.status.connected" @click="previewPlan">
        {{ t('permissions.plan') }}
      </button>
    </p>
    <ol v-if="plan">
      <li v-for="(step, index) in plan" :key="index">
        {{ t(`operation.${step.operation}`) }} —
        <StateLabel :tone="RULE_TONES[step.rule]" :text="ruleLabel(step.rule)" />
        <span v-for="item in step.preview" :key="item.field" class="muted">
          · {{ t(`field.${item.field}`) }}: {{ item.before ?? '—' }} → {{ item.after ?? '—' }}
        </span>
      </li>
    </ol>
    <button v-if="plan" type="button" disabled>{{ t('permissions.planApprove') }}</button>
  </section>

  <section class="card" aria-labelledby="history-title">
    <h2 id="history-title">{{ t('permissions.history') }}</h2>
    <p v-if="store.history.length === 0" class="muted">{{ t('permissions.noHistory') }}</p>
    <ul v-else class="history">
      <li v-for="entry in store.history.slice(0, 30)" :key="entry.time + entry.operation">
        <time :datetime="entry.time">{{ timeOf(entry.time) }}</time>
        · {{ t(`operation.${entry.operation}`) }} · {{ historyLabel(entry.outcome) }}
        <span class="muted">({{ entry.target }}, {{ entry.origin }})</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
fieldset {
  border: none;
  margin: 0;
  padding: 0;
}

.profile {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  padding: 0.25rem 0;
}

.history {
  list-style: none;
  padding: 0;
  margin: 0;
}
</style>
