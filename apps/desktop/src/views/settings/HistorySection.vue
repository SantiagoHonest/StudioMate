<script setup lang="ts">
import { onMounted } from 'vue';
import { t } from '../../i18n';
import { operationLabel } from '../../labels';
import { useStudioStore } from '../../stores/studio';

const studio = useStudioStore();

const outcome = (value: string) =>
  t(`history.${value}`) === `history.${value}` ? value : t(`history.${value}`);
const when = (time: string) =>
  new Date(time).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
const label = (operation: string) =>
  ['pair', 'lock', 'grant', 'plan'].includes(operation)
    ? t(`history.op_${operation}`)
    : operationLabel(operation);

onMounted(() => void studio.refreshHistory());
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.history') }}</h2>
    <p class="small muted">{{ t('history.hint') }}</p>
    <p v-if="!studio.history.length" class="muted">{{ t('history.empty') }}</p>
    <ol v-else class="list">
      <li v-for="(entry, index) in studio.history" :key="index">
        <span class="small muted">{{ when(entry.time) }}</span>
        <span>{{ label(entry.operation) }}</span>
        <span class="pill">{{ outcome(entry.outcome) }}</span>
        <span class="small muted"
          >{{ t(`history.origin_${entry.origin}`) }} ·
          {{ entry.target === 'live' ? 'Ableton Live' : t('header.simulator') }}</span
        >
      </li>
    </ol>
  </div>
</template>

<style scoped>
.list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.list li {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  align-items: center;
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
}
</style>
