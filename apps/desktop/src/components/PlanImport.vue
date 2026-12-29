<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import type { ImportPlanFacts, Plan } from '../types';

/** What an import plan brings, how faithful each layer is and what stays to do by hand. */
const props = defineProps<{ plan: Plan }>();

const facts = computed(() =>
  props.plan.facts?.kind === 'synthmate-import'
    ? (props.plan.facts as unknown as ImportPlanFacts)
    : null,
);
const layers = computed(() =>
  (facts.value?.layers ?? []).filter((row) => row.representation !== 'skip'),
);
</script>

<template>
  <section v-if="facts" class="import" :aria-label="t('import.title')">
    <ul class="rows small">
      <li v-for="row in layers" :key="row.id">
        <strong>{{ row.label }}</strong> · {{ t(`import.rep_${row.representation}`) }} ·
        <template v-if="row.midiSource && row.midiSources.length > 1">
          {{ t(`import.midiSource_${row.midiSource}`) }} ·
        </template>
        <span class="pill" :class="`fidelity-${row.fidelity}`">{{
          t(`import.fidelity_${row.fidelity}`)
        }}</span>
      </li>
    </ul>
    <div v-if="facts.manualSteps.length" class="manual small">
      <strong>{{ t('import.manualAfter') }}</strong>
      <ol>
        <li v-for="step in facts.manualSteps" :key="step">{{ step }}</li>
      </ol>
    </div>
    <p v-if="facts.folder" class="small muted">{{ t('import.folder', { path: facts.folder }) }}</p>
  </section>
</template>

<style scoped>
.import {
  display: grid;
  gap: 0.5rem;
  margin: 0.25rem 0 0.5rem;
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.2rem;
}
.manual ol {
  margin: 0.25rem 0 0;
  padding-left: 1.2rem;
}
.fidelity-exact {
  background: color-mix(in srgb, #3ddc97 25%, transparent);
}
.fidelity-exact-after-step {
  background: color-mix(in srgb, #5fb4ff 25%, transparent);
}
.fidelity-approximate,
.fidelity-reference {
  background: color-mix(in srgb, #ff9f43 25%, transparent);
}
</style>
