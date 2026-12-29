<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { useActivityStore } from '../stores/activity';
import { usePerformanceStore } from '../stores/performance';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import { useSynthmateStore } from '../stores/synthmate';
import { useUiStore } from '../stores/ui';
import AppIcon from './AppIcon.vue';
import AutonomyMenu from './AutonomyMenu.vue';

/** Identity, Ableton at a glance, what can change, and the immediate write lock. */
const studio = useStudioStore();
const permissions = usePermissionsStore();
const activity = useActivityStore();
const ui = useUiStore();
const performance = usePerformanceStore();
const importer = useSynthmateStore();

/** One of the five states of Live, from the trusted process: never guessed here. */
const LINK_LABELS: Record<string, { key: string; tone: string }> = {
  disconnected: { key: 'header.liveUnreachable', tone: 'danger' },
  'read-only': { key: 'header.liveReadOnly', tone: '' },
  'needs-pairing': { key: 'header.liveNeedsPairing', tone: 'attention' },
  ready: { key: 'header.livePaired', tone: 'ok' },
  locked: { key: 'header.liveLocked', tone: 'danger' },
};

const connection = computed(() => {
  const { target, simulated, link } = studio.status;
  if (target === null) return { label: t('header.notConnected'), tone: '' };
  if (simulated) return { label: t('header.simulator'), tone: 'attention' };
  const busy = studio.status.busy;
  if (busy) {
    const key =
      busy.kind === 'instrument' ? 'header.liveLoadingInstrument' : 'header.liveAddingDevice';
    return { label: t(key), tone: 'attention' };
  }
  const known = LINK_LABELS[link] ?? LINK_LABELS.disconnected;
  return { label: t(known?.key ?? 'header.live'), tone: known?.tone ?? '' };
});
const transport = computed(() => studio.transport);
const lockLabel = computed(() =>
  permissions.writesLocked ? t('header.unlock') : t('header.lock'),
);
const signature = computed(() => {
  const value = transport.value?.timeSignature;
  return value ? `${value.numerator}/${value.denominator}` : '';
});
/** Only where it can act: real Live, paired, and something is sounding or recording. */
const canStopEverything = computed(
  () =>
    studio.status.link === 'ready' &&
    !studio.status.simulated &&
    (transport.value?.isPlaying === true || transport.value?.isRecording === true),
);
const playState = computed(() => {
  if (!transport.value) return '';
  if (transport.value.isRecording) return t('header.recording');
  return transport.value.isPlaying ? t('header.playing') : t('header.stopped');
});

async function toggleLock(): Promise<void> {
  await (permissions.writesLocked ? permissions.unlock() : permissions.lock());
  await Promise.all([studio.refreshStatus(), activity.refresh()]);
}
</script>

<template>
  <header class="header">
    <div class="brand">
      <span class="mark" aria-hidden="true" />
      <span class="name">StudioMate</span>
    </div>

    <button
      type="button"
      class="quiet connection"
      :aria-label="t('header.connectionLabel', { state: connection.label })"
      @click="ui.openSettings('ableton')"
    >
      <span class="dot" :class="connection.tone" />
      <span>{{ connection.label }}</span>
    </button>

    <div v-if="transport" class="transport" :aria-label="t('header.transport')">
      <span class="chip" :class="{ live: transport.isPlaying }">
        <AppIcon :name="transport.isPlaying ? 'play' : 'stop'" />
        <span class="visually-hidden">{{ playState }}</span>
      </span>
      <span class="chip">{{
        t('header.bpm', { n: Math.round(transport.tempo * 100) / 100 })
      }}</span>
      <span class="chip">{{ signature }}</span>
    </div>

    <div class="spacer" />

    <button
      v-if="studio.status.target"
      type="button"
      class="quiet import"
      :title="t('import.title')"
      @click="importer.openDialog()"
    >
      {{ t('header.import') }}
    </button>

    <button
      v-if="canStopEverything"
      type="button"
      class="danger stop-all"
      :title="t('header.stopAllHint')"
      @click="studio.emergencyStop()"
    >
      {{ t('header.stopAll') }}
    </button>

    <button
      v-if="studio.status.target"
      type="button"
      class="quiet performance"
      :class="{ on: performance.settings.enabled }"
      :aria-pressed="performance.settings.enabled"
      :title="performance.settings.enabled ? t('performance.toggleOn') : t('performance.toggleOff')"
      @click="performance.toggle()"
    >
      {{ t('performance.toggle') }}
    </button>

    <AutonomyMenu v-if="studio.status.target" />

    <span v-if="activity.pendingCount" class="pill attention pending" role="status">
      {{ t('header.pending', { n: activity.pendingCount }) }}
    </span>

    <button
      type="button"
      class="lock"
      :class="permissions.writesLocked ? 'locked' : 'danger'"
      :aria-pressed="permissions.writesLocked"
      :aria-label="lockLabel"
      :title="lockLabel"
      @click="toggleLock"
    >
      <AppIcon :name="permissions.writesLocked ? 'unlock' : 'lock'" />
      <span class="label" aria-hidden="true">{{ lockLabel }}</span>
    </button>

    <div class="tools">
      <button
        v-if="!ui.compact"
        type="button"
        class="quiet icon"
        :aria-label="ui.inspectorOpen ? t('header.hideInspector') : t('header.showInspector')"
        :aria-pressed="ui.inspectorOpen"
        @click="ui.inspectorOpen = !ui.inspectorOpen"
      >
        <AppIcon name="panel" />
      </button>
      <button
        type="button"
        class="quiet icon"
        :aria-label="ui.compact ? t('header.fullMode') : t('header.compactMode')"
        @click="ui.setCompact(!ui.compact)"
      >
        <AppIcon :name="ui.compact ? 'expand' : 'compact'" />
      </button>
      <button
        type="button"
        class="quiet icon"
        :aria-label="t('header.settings')"
        @click="ui.openSettings()"
      >
        <AppIcon name="settings" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.stop-all {
  font-weight: 600;
}

.performance.on {
  color: var(--attention, inherit);
  font-weight: 600;
}

.header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-right: var(--space-2);
}

.mark {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: linear-gradient(135deg, var(--ink) 0 50%, var(--attention) 50% 100%);
}

.name {
  font-family: var(--font-display);
  font-weight: 650;
  letter-spacing: -0.01em;
}

.connection {
  font-size: var(--text-s);
  gap: 6px;
}

.transport {
  display: flex;
  gap: 4px;
}

.chip {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 0 8px;
  border-radius: var(--radius-s);
  background: var(--surface-2);
  font-size: var(--text-s);
  font-variant-numeric: tabular-nums;
}

.chip .icon {
  width: 12px;
  height: 12px;
  color: var(--muted);
}

.chip.live .icon {
  color: var(--ok);
}

.spacer {
  flex: 1;
}

.lock.locked {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
}

.tools {
  display: flex;
  gap: 2px;
}

@media (max-width: 960px) {
  .lock .label,
  .brand .name {
    display: none;
  }
}

@media (max-width: 560px) {
  .header {
    row-gap: var(--space-1);
  }

  .brand .name {
    display: none;
  }

  .transport {
    order: 10;
  }

  /* Second row, with the transport: the first row keeps only identity, lock and tools. */
  .performance,
  .stop-all {
    order: 9;
  }

  .spacer {
    display: none;
  }

  .tools {
    margin-left: auto;
  }

  .pending {
    order: 11;
  }

  :deep(.menu) {
    order: 12;
    min-width: 0;
    flex: 1 1 0;
  }
}
</style>
