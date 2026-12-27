<script setup lang="ts">
import { computed } from 'vue';
import ManualActions from '../components/ManualActions.vue';
import PairingPanel from '../components/PairingPanel.vue';
import StateLabel from '../components/StateLabel.vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';
import type { Track } from '../types';

const store = useStudioStore();

const chosen = computed(() => store.status.target !== null);
const transport = computed(() => store.studio?.transport ?? null);
const signature = computed(() => {
  const value = transport.value?.timeSignature;
  return value ? `${value.numerator}/${value.denominator}` : '—';
});
const transportLabel = computed(() => {
  if (!transport.value) return '—';
  if (transport.value.isRecording) return t('studio.recording');
  return transport.value.isPlaying ? t('studio.playing') : t('studio.stopped');
});
const scriptMode = computed(() => {
  const script = store.script;
  if (!script || script.state === 'absent') return t('studio.scriptAbsent');
  return script.withWrites ? t('studio.scriptWrites') : t('studio.scriptReadOnly');
});
const returnNames = computed(
  () => store.studio?.liveSet.returnTracks.map((track) => track.name).join(', ') || '—',
);

function instrumentsOf(track: Track): string {
  return track.instruments.join(', ') || t('studio.noInstrument');
}

function reconnect(): void {
  if (store.status.target) void store.connect(store.status.target);
}
</script>

<template>
  <section v-if="!chosen" class="card" aria-labelledby="choose-title">
    <h2 id="choose-title">{{ t('target.chooseTitle') }}</h2>
    <p class="row">
      <button
        type="button"
        class="primary"
        :disabled="store.busy"
        @click="store.connect('ableton')"
      >
        {{ t('target.chooseLive') }}
      </button>
      <button type="button" :disabled="store.busy" @click="store.connect('simulator')">
        {{ t('target.chooseSimulator') }}
      </button>
    </p>
  </section>

  <template v-else>
    <div class="grid">
      <section class="card" aria-labelledby="connection-title">
        <h2 id="connection-title">{{ t('studio.connection') }}</h2>
        <StateLabel
          :tone="store.status.connected ? 'ok' : 'danger'"
          :text="store.status.connected ? t('studio.connected') : t('studio.disconnected')"
        />
        <p v-if="store.status.error" class="muted">{{ store.status.error }}</p>
        <dl class="facts">
          <dt>{{ t('studio.edition') }}</dt>
          <dd>{{ store.status.edition ?? '—' }}</dd>
          <dt>{{ t('studio.version') }}</dt>
          <dd>{{ store.status.liveVersion ?? '—' }}</dd>
        </dl>
        <p class="row">
          <button type="button" @click="reconnect">{{ t('studio.reconnect') }}</button>
          <button type="button" @click="store.disconnect()">{{ t('target.disconnect') }}</button>
        </p>
      </section>

      <section class="card" aria-labelledby="transport-title">
        <h2 id="transport-title">{{ t('studio.transport') }}</h2>
        <dl class="facts">
          <dt>{{ t('studio.tempo') }}</dt>
          <dd>{{ transport?.tempo ?? '—' }}</dd>
          <dt>{{ t('studio.signature') }}</dt>
          <dd>{{ signature }}</dd>
          <dt>{{ t('studio.transport') }}</dt>
          <dd>{{ transportLabel }}</dd>
          <dt>{{ t('studio.scenes') }}</dt>
          <dd>{{ store.studio?.liveSet.sceneCount ?? '—' }}</dd>
          <dt>{{ t('studio.returns') }}</dt>
          <dd>{{ returnNames }}</dd>
          <dt>{{ t('studio.master') }}</dt>
          <dd>{{ store.studio?.liveSet.masterTrack?.name ?? '—' }}</dd>
        </dl>
      </section>
    </div>

    <PairingPanel v-if="store.isLive && store.status.connected" />

    <section class="card" aria-labelledby="tracks-title">
      <h2 id="tracks-title">{{ t('studio.tracks') }}</h2>
      <p v-if="!store.studio?.tracks.length" class="muted">{{ t('studio.noTracks') }}</p>
      <table v-else>
        <thead>
          <tr>
            <th scope="col">{{ t('studio.tracks') }}</th>
            <th scope="col">{{ t('studio.instruments') }}</th>
            <th scope="col">
              <span class="visually-hidden">{{ t('studio.lock') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="track in store.studio.tracks" :key="track.id">
            <td>
              {{ track.name }} <span class="muted">({{ track.type }})</span>
              <StateLabel v-if="track.locked" tone="danger" :text="t('studio.locked')" />
            </td>
            <td>{{ instrumentsOf(track) }}</td>
            <td>
              <button
                type="button"
                :aria-pressed="track.locked"
                @click="store.setTrackLock(track, !track.locked)"
              >
                {{ track.locked ? t('studio.unlock') : t('studio.lock') }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <ManualActions v-if="store.status.connected" />
  </template>

  <section class="card" aria-labelledby="diagnostics-title">
    <h2 id="diagnostics-title">{{ t('studio.diagnostics') }}</h2>
    <dl class="facts">
      <dt>{{ t('studio.scriptState') }}</dt>
      <dd>{{ store.script?.state ?? '—' }}</dd>
      <dt>{{ t('studio.scriptMode') }}</dt>
      <dd>{{ scriptMode }}</dd>
    </dl>
    <p class="row">
      <button type="button" @click="store.scriptAction('installScript')">
        {{ t('studio.installReadOnly') }}
      </button>
      <button type="button" @click="store.scriptAction('uninstallScript')">
        {{ t('studio.uninstall') }}
      </button>
      <button type="button" @click="store.scriptAction('restoreScript')">
        {{ t('studio.restore') }}
      </button>
    </p>
    <p class="muted">{{ t('studio.installHint') }}</p>
  </section>
</template>
