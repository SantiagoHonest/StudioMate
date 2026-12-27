<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';

const store = useStudioStore();

const tempo = ref(120);
const trackName = ref('');
const clipTrackId = ref('');
const clipSlot = ref(0);
const clipBars = ref(4);

const midiTracks = computed(
  () => store.studio?.tracks.filter((track) => track.type === 'midi' && !track.locked) ?? [],
);
const lastSlot = computed(() => Math.max((store.studio?.liveSet.sceneCount ?? 1) - 1, 0));

function proposeTempo(): void {
  void store.execute('set_tempo', { tempo: tempo.value });
}

function proposeTrack(): void {
  const name = trackName.value.trim();
  void store.execute('create_midi_track', name ? { name } : {});
}

function proposeClip(): void {
  void store.execute('create_empty_midi_clip', {
    trackId: clipTrackId.value,
    slotIndex: clipSlot.value,
    lengthBars: clipBars.value,
  });
}
</script>

<template>
  <section class="card" aria-labelledby="actions-title">
    <h2 id="actions-title">{{ t('actions.title') }}</h2>
    <p class="muted">{{ t('actions.stoppedNote') }}</p>
    <form class="row" @submit.prevent="proposeTempo">
      <label class="row">
        {{ t('actions.tempo') }}
        <input v-model.number="tempo" type="number" min="20" max="999" step="0.5" />
      </label>
      <button type="submit">{{ t('actions.setTempo') }}</button>
    </form>
    <form class="row" @submit.prevent="proposeTrack">
      <label class="row">
        {{ t('actions.trackName') }}
        <input v-model="trackName" maxlength="64" />
      </label>
      <button type="submit">{{ t('actions.createTrack') }}</button>
    </form>
    <form class="row" @submit.prevent="proposeClip">
      <label class="row">
        {{ t('actions.clipTrack') }}
        <select v-model="clipTrackId" required>
          <option v-for="track in midiTracks" :key="track.id" :value="track.id">
            {{ track.name }}
          </option>
        </select>
      </label>
      <label class="row">
        {{ t('actions.clipSlot') }}
        <input v-model.number="clipSlot" type="number" min="0" :max="lastSlot" />
      </label>
      <label class="row">
        {{ t('actions.clipBars') }}
        <input v-model.number="clipBars" type="number" min="1" max="64" />
      </label>
      <button type="submit" :disabled="!clipTrackId">{{ t('actions.createClip') }}</button>
    </form>
  </section>
</template>

<style scoped>
form {
  margin-bottom: 0.6rem;
}
</style>
