<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../../i18n';
import { useStudioStore } from '../../stores/studio';
import { useUiStore } from '../../stores/ui';

/** Connecting, installing the script and pairing, each explicit and reversible. */
const studio = useStudioStore();
const ui = useUiStore();

const confirming = ref<null | 'read' | 'writes' | 'uninstall'>(null);
const backup = ref('');
const done = ref<string | null>(null);

const script = computed(() => studio.script);
const scriptState = computed(() => {
  const value = script.value;
  if (!value) return '';
  if (value.state === 'absent') return t('ableton.scriptAbsent');
  const mode = value.withWrites ? t('ableton.modeWrites') : t('ableton.modeRead');
  return t('ableton.scriptInstalled', { version: value.installedVersion ?? '?', mode });
});

async function install(withWrites: boolean): Promise<void> {
  confirming.value = null;
  if (await studio.scriptAction('scriptInstall', { withWrites }))
    done.value = t('ableton.restartLive');
}

async function uninstall(): Promise<void> {
  confirming.value = null;
  if (await studio.scriptAction('scriptUninstall')) done.value = t('ableton.uninstalled');
}

async function restore(): Promise<void> {
  if (await studio.scriptAction('scriptRestore', backup.value ? { backup: backup.value } : {})) {
    done.value = t('ableton.restartLive');
  }
}

async function pair(): Promise<void> {
  ui.settingsOpen = false;
  ui.openPairing = true;
}

onMounted(() => void studio.refreshScript());
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.ableton') }}</h2>

    <section class="stack">
      <h3>{{ t('ableton.connection') }}</h3>
      <p>
        <span class="dot" :class="studio.status.connected ? 'ok' : 'danger'" />
        {{
          studio.status.target === 'ableton'
            ? studio.status.connected
              ? t('ableton.connectedTo', {
                  version: studio.status.liveVersion ?? '',
                  edition: studio.status.edition ?? '',
                })
              : t('ableton.notResponding')
            : studio.status.target === 'simulator'
              ? t('ableton.usingSimulator')
              : t('ableton.notConnected')
        }}
      </p>
      <div class="row">
        <button
          type="button"
          class="primary"
          :disabled="studio.connecting"
          @click="studio.connect('ableton')"
        >
          {{
            studio.status.target === 'ableton' ? t('ableton.checkAgain') : t('ableton.connectLive')
          }}
        </button>
        <button type="button" :disabled="studio.connecting" @click="studio.connect('simulator')">
          {{ t('ableton.useSimulator') }}
        </button>
        <button
          v-if="studio.status.target"
          type="button"
          class="quiet"
          @click="studio.disconnect()"
        >
          {{ t('ableton.disconnect') }}
        </button>
      </div>
    </section>

    <section class="stack">
      <h3>{{ t('ableton.script') }}</h3>
      <p v-if="script && !script.abletonApps.length" class="small warn">
        {{ t('ableton.noAbleton') }}
      </p>
      <p v-else-if="script" class="small muted">
        {{
          t('ableton.found', {
            apps: script.abletonApps.map((app) => `${app.name} ${app.version ?? ''}`).join(', '),
          })
        }}
      </p>
      <p>{{ scriptState }}</p>
      <p v-if="script?.updateAvailable" class="small warn">
        {{ t('ableton.updateAvailable', { version: script.bundledVersion ?? '' }) }}
      </p>
      <ol class="small how">
        <li>{{ t('ableton.how1') }}</li>
        <li>{{ t('ableton.how2') }}</li>
        <li>{{ t('ableton.how3') }}</li>
      </ol>

      <div
        v-if="confirming"
        class="confirm"
        role="alertdialog"
        :aria-label="t('ableton.confirmTitle')"
      >
        <p>{{ t(`ableton.confirm_${confirming}`) }}</p>
        <div class="row">
          <button
            type="button"
            class="primary"
            @click="confirming === 'uninstall' ? uninstall() : install(confirming === 'writes')"
          >
            {{ t('ableton.confirmYes') }}
          </button>
          <button type="button" @click="confirming = null">{{ t('common.cancel') }}</button>
        </div>
      </div>
      <div v-else class="row">
        <button type="button" @click="confirming = 'read'">
          {{ script?.state === 'absent' ? t('ableton.installRead') : t('ableton.reinstallRead') }}
        </button>
        <button type="button" @click="confirming = 'writes'">
          {{ t('ableton.installWrites') }}
        </button>
        <button
          v-if="script && script.state !== 'absent'"
          type="button"
          class="danger"
          @click="confirming = 'uninstall'"
        >
          {{ t('ableton.uninstall') }}
        </button>
      </div>
      <div v-if="script?.state === 'absent' && script.backups.length" class="row">
        <label class="small">
          {{ t('ableton.restoreFrom') }}
          <select v-model="backup">
            <option value="">{{ t('ableton.latest') }}</option>
            <option v-for="entry in script.backups" :key="entry.name" :value="entry.name">
              {{ entry.name }} · {{ entry.version ?? '?' }} ·
              {{ entry.withWrites ? t('ableton.modeWrites') : t('ableton.modeRead') }}
            </option>
          </select>
        </label>
        <button type="button" @click="restore">{{ t('ableton.restore') }}</button>
      </div>
      <p v-if="done" class="small ok" role="status">{{ done }}</p>
    </section>

    <section v-if="studio.isLive && studio.status.connected" class="stack">
      <h3>{{ t('pairing.title') }}</h3>
      <p>{{ studio.status.paired ? t('pairing.paired') : t('pairing.notPaired') }}</p>
      <div v-if="!studio.status.paired && script?.withWrites">
        <button type="button" class="primary" @click="pair">{{ t('pairing.start') }}</button>
      </div>
      <p v-else-if="!studio.status.paired" class="small muted">{{ t('pairing.needsWrites') }}</p>
    </section>
  </div>
</template>

<style scoped>
.how {
  margin: 0;
  padding-left: 18px;
  color: var(--ink-2);
}

.confirm {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--attention-soft);
}

.warn {
  color: var(--attention);
}

.ok {
  color: var(--ok);
}

label.small {
  display: grid;
  gap: 4px;
}
</style>
