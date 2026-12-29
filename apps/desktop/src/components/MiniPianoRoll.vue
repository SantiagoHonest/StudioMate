<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { pitchRange, type RollNote } from '../music-summary';

/** A small, read-only piano roll of the notes a plan step will write. */
const props = defineProps<{ notes: RollNote[]; lengthBeats: number }>();

const WIDTH = 320;
const HEIGHT = 120;
const BEATS_PER_BAR = 4;

const range = computed(() => pitchRange(props.notes));
const beats = computed(() => Math.max(props.lengthBeats, 1));
const rowHeight = computed(() => HEIGHT / (range.value.high - range.value.low + 1));
const bars = computed(() =>
  Array.from({ length: Math.floor(beats.value / BEATS_PER_BAR) + 1 }, (_, index) => index),
);
const rects = computed(() =>
  props.notes
    .filter((note) => note.start < beats.value)
    .map((note, index) => ({
      key: index,
      x: (note.start / beats.value) * WIDTH,
      y: (range.value.high - note.pitch) * rowHeight.value,
      width: Math.max(
        (Math.min(note.duration, beats.value - note.start) / beats.value) * WIDTH,
        1.5,
      ),
      // At least 3 units tall so a wide range stays readable; neighbours may touch.
      height: Math.max(rowHeight.value - 0.5, 3),
      opacity: 0.35 + (note.velocity / 127) * 0.65,
    })),
);
const label = computed(() =>
  t('music.rollLabel', { n: props.notes.length, bars: Math.round(beats.value / BEATS_PER_BAR) }),
);

const barX = (bar: number) => ((bar * BEATS_PER_BAR) / beats.value) * WIDTH;
</script>

<template>
  <svg
    class="roll"
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    preserveAspectRatio="none"
    role="img"
    :aria-label="label"
  >
    <line
      v-for="bar in bars"
      :key="`bar-${bar}`"
      :x1="barX(bar)"
      :x2="barX(bar)"
      y1="0"
      :y2="HEIGHT"
      class="bar"
    />
    <rect
      v-for="rect in rects"
      :key="rect.key"
      :x="rect.x"
      :y="rect.y"
      :width="rect.width"
      :height="rect.height"
      :opacity="rect.opacity"
      rx="1"
      class="note"
    />
  </svg>
</template>

<style scoped>
.roll {
  width: 100%;
  height: 120px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
}

.bar {
  stroke: var(--line-strong);
  stroke-width: 0.5;
}

.note {
  fill: var(--info);
}
</style>
