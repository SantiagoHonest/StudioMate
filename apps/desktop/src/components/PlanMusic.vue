<script setup lang="ts">
import { computed } from 'vue';
import { has, t } from '../i18n';
import { hasMusic, musicSummary } from '../music-summary';
import type { Plan } from '../types';
import MiniPianoRoll from './MiniPianoRoll.vue';

/** What a musical plan will write, before approving it: chords, rhythm, notes, structure. */
const props = defineProps<{ plan: Plan }>();

const summary = computed(() => musicSummary(props.plan));
const visible = computed(() => hasMusic(summary.value));
const keyAndBars = computed(() =>
  [
    summary.value.key,
    summary.value.bars === null ? null : t('music.bars', { n: summary.value.bars }),
  ]
    .filter(Boolean)
    .join(' · '),
);

const optional = (key: string, fallback: string) => (has(key) ? t(key) : fallback);
const round = (value: number) => Math.round(value * 1000) / 1000;
const voiceLabel = (voice: string) => optional(`music.voice_${voice}`, voice);
const looperLabel = (type: string) => optional(`music.looper_${type}`, type);
</script>

<template>
  <section v-if="visible" class="music" :aria-label="t('music.title')">
    <p v-if="keyAndBars" class="small muted">{{ keyAndBars }}</p>

    <ul v-if="summary.chords.length" class="chords" :aria-label="t('music.chords')">
      <li v-for="(chord, index) in summary.chords" :key="index" class="chip">{{ chord }}</li>
    </ul>

    <div v-if="summary.rhythm.length" class="rhythm" role="group" :aria-label="t('music.rhythm')">
      <div v-for="row in summary.rhythm" :key="row.voice" class="rhythm-row">
        <span class="small">{{ voiceLabel(row.voice) }}</span>
        <span
          v-for="(cell, index) in row.cells"
          :key="index"
          class="cell"
          :class="[cell, { beat: index % 4 === 0 }]"
        />
      </div>
    </div>
    <p v-if="summary.variationBars.length" class="small muted">
      {{ t('music.variationBars', { bars: summary.variationBars.join(', ') }) }}
    </p>

    <MiniPianoRoll
      v-for="clip in summary.clips"
      :key="clip.stepId"
      :notes="clip.notes"
      :length-beats="clip.lengthBeats"
    />

    <ol v-if="summary.variations.length" class="small list">
      <li v-for="variation in summary.variations" :key="variation.number">
        {{ variation.description }}
        <span v-if="variation.notes !== null" class="muted">
          · {{ t('music.notes', { n: variation.notes }) }}</span
        >
      </li>
    </ol>

    <ul v-if="summary.sceneTracks.length" class="small list">
      <li v-for="item in summary.sceneTracks" :key="item.track">
        <strong>{{ item.track }}</strong> · {{ item.change }}
      </li>
    </ul>

    <p v-if="summary.scenes.length" class="small">
      {{ t('music.scenes') }}: {{ summary.scenes.join(' → ') }}
    </p>
    <ul v-if="summary.markers.length" class="small list">
      <li v-for="marker in summary.markers" :key="marker.bar">
        {{ t('music.marker', { bar: marker.bar, name: marker.name }) }}
      </li>
    </ul>
    <ul v-if="summary.loopers.length" class="small list">
      <li v-for="looper in summary.loopers" :key="looper.name">
        {{ looper.name }} · {{ looperLabel(looper.type) }}
      </li>
    </ul>

    <ul v-if="summary.soundChanges.length" class="small list" :aria-label="t('music.sound')">
      <li v-for="(change, index) in summary.soundChanges" :key="index">
        {{ t('music.soundChange', { ...change, from: round(change.from), to: round(change.to) }) }}
      </li>
    </ul>
    <p v-if="summary.soundChanges.length" class="small muted">{{ t('music.soundRestore') }}</p>

    <p v-if="summary.keptInstrument" class="small muted">
      {{ t('music.keptInstrument', { name: summary.keptInstrument }) }}
    </p>
    <ul v-if="summary.notes.length" class="small muted list">
      <li v-for="(note, index) in summary.notes" :key="index">{{ note }}</li>
    </ul>
  </section>
</template>

<style scoped>
.music {
  display: grid;
  min-width: 0;
  gap: var(--space-2);
  margin: var(--space-2) 0;
}

.chords {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.chords .chip {
  padding: 2px var(--space-2);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-s);
  background: var(--surface-2);
  font-family: var(--font-mono);
  font-weight: 600;
}

.rhythm {
  display: grid;
  gap: 2px;
}

.rhythm-row {
  display: grid;
  grid-template-columns: minmax(3.5rem, 8rem) repeat(16, minmax(5px, 12px));
  gap: 2px;
  align-items: center;
}

.cell {
  height: 12px;
  min-width: 0;
  border-radius: 2px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}

.cell.beat {
  border-color: var(--line-strong);
}

.cell.hit {
  background: var(--info);
}

.cell.accent {
  background: var(--ink);
}

.cell.ghost {
  background: var(--info);
  opacity: 0.4;
}

.list {
  margin: 0;
  padding-left: var(--space-4);
}
</style>
