<script setup lang="ts">
import { t } from '../../i18n';
import { usePerformanceStore } from '../../stores/performance';

const performance = usePerformanceStore();

const THREAD_OPTIONS = [null, 2, 4, 6] as const;

async function setThreads(event: Event): Promise<void> {
  const value = (event.target as HTMLSelectElement).value;
  await performance.update({ localThreads: value === 'auto' ? null : Number(value) });
}
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.performance') }}</h2>
    <p class="small muted">{{ t('performance.intro') }}</p>

    <section class="stack">
      <label class="row">
        <input
          type="checkbox"
          :checked="performance.settings.enabled"
          @change="performance.toggle()"
        />
        <strong>{{ t('performance.enable') }}</strong>
      </label>
      <ul class="small muted effects">
        <li>{{ t('performance.effectPolling') }}</li>
        <li>{{ t('performance.effectWait') }}</li>
        <li>{{ t('performance.effectThreads') }}</li>
        <li>{{ t('performance.effectLoads') }}</li>
      </ul>
    </section>

    <section class="stack">
      <h3>{{ t('performance.localModel') }}</h3>
      <label class="row small">
        {{ t('performance.threads') }}
        <select
          :value="performance.settings.localThreads ?? 'auto'"
          :aria-label="t('performance.threads')"
          @change="setThreads"
        >
          <option v-for="option in THREAD_OPTIONS" :key="String(option)" :value="option ?? 'auto'">
            {{ option === null ? t('performance.threadsAuto') : option }}
          </option>
        </select>
      </label>
      <label class="row small">
        <input
          type="checkbox"
          :checked="performance.settings.unloadAfterReply"
          @change="performance.update({ unloadAfterReply: !performance.settings.unloadAfterReply })"
        />
        {{ t('performance.unloadAfterReply') }}
      </label>
      <div>
        <button type="button" :disabled="performance.unloading" @click="performance.unloadModel()">
          {{ t('performance.unloadNow') }}
        </button>
      </div>
      <p class="small muted">{{ t('performance.noRemote') }}</p>
    </section>
  </div>
</template>

<style scoped>
.effects {
  margin: 0;
  padding-left: var(--space-4);
}
</style>
