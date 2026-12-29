<script setup lang="ts">
import { onMounted } from 'vue';
import packageInfo from '../../../package.json';
import { t } from '../../i18n';
import { usePermissionsStore } from '../../stores/permissions';
import { useStudioStore } from '../../stores/studio';

/** Technical detail, kept out of the way. */
const studio = useStudioStore();
const permissions = usePermissionsStore();

const appVersion = packageInfo.version;

onMounted(() => void studio.refreshScript());
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.diagnostics') }}</h2>
    <dl class="facts">
      <dt>{{ t('diagnostics.app') }}</dt>
      <dd>StudioMate {{ appVersion }}</dd>
      <dt>{{ t('diagnostics.target') }}</dt>
      <dd>
        {{ studio.status.target ?? '—' }} · {{ studio.status.simulated ? 'simulated' : 'live' }}
      </dd>
      <dt>{{ t('diagnostics.connected') }}</dt>
      <dd>{{ studio.status.connected }}</dd>
      <dt>Live</dt>
      <dd>{{ studio.status.liveVersion ?? '—' }} {{ studio.status.edition ?? '' }}</dd>
      <dt>{{ t('diagnostics.canWrite') }}</dt>
      <dd>
        {{ studio.status.canWrite ?? '—' }} · {{ t('diagnostics.paired') }}:
        {{ studio.status.paired ?? '—' }}
      </dd>
      <dt>{{ t('diagnostics.writes') }}</dt>
      <dd>{{ studio.status.writes }}</dd>
      <dt>{{ t('diagnostics.script') }}</dt>
      <dd>
        {{ studio.script?.state ?? '—' }} · {{ studio.script?.installedVersion ?? '—' }} →
        {{ studio.script?.bundledVersion ?? '—' }} · writes: {{ studio.script?.withWrites ?? '—' }}
      </dd>
      <dt>{{ t('diagnostics.bridge') }}</dt>
      <dd>
        {{
          studio.script?.bridgeSocket
            ? t('diagnostics.socketPresent')
            : t('diagnostics.socketAbsent')
        }}
      </dd>
      <dt>{{ t('diagnostics.profile') }}</dt>
      <dd>{{ permissions.profile }} · locked: {{ permissions.writesLocked }}</dd>
      <dt>{{ t('diagnostics.error') }}</dt>
      <dd>{{ studio.status.error ?? '—' }}</dd>
    </dl>
    <section class="stack">
      <h3>{{ t('diagnostics.backups') }}</h3>
      <ul class="small">
        <li v-for="entry in studio.script?.backups ?? []" :key="entry.name">
          {{ entry.name }} · {{ entry.version ?? '?' }} · writes: {{ entry.withWrites ?? '?' }}
        </li>
      </ul>
    </section>
    <section class="stack">
      <h3>{{ t('diagnostics.simulator') }}</h3>
      <p class="small muted">{{ t('diagnostics.simulatorHint') }}</p>
      <div>
        <button type="button" @click="studio.connect('simulator')">
          {{ t('ableton.useSimulator') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px var(--space-4);
  margin: 0;
  font-size: var(--text-s);
}

.facts dt {
  color: var(--muted);
}

.facts dd {
  margin: 0;
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}
</style>
