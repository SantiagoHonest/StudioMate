<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { useSoundStore } from '../stores/sound';
import type { Plan } from '../types';

/** A and B of an applied sound change: the press is the approval, like «Parar todo». */
const props = defineProps<{ plan: Plan }>();

const sound = useSoundStore();

const entry = computed(() =>
  props.plan.status === 'done' ? sound.entryOf(props.plan.id) : undefined,
);
const busy = computed(() => entry.value !== undefined && sound.busy === entry.value.id);
</script>

<template>
  <section v-if="entry" class="ab" :aria-label="t('sound.compare')">
    <span class="small">{{ t('sound.compare') }}</span>
    <div class="buttons" role="group">
      <button
        type="button"
        class="quiet"
        :class="{ on: entry.side === 'A' }"
        :aria-pressed="entry.side === 'A'"
        :disabled="busy"
        @click="sound.switchTo(entry.id, 'A')"
      >
        {{ t('sound.a') }}
      </button>
      <button
        type="button"
        class="quiet"
        :class="{ on: entry.side === 'B' }"
        :aria-pressed="entry.side === 'B'"
        :disabled="busy"
        @click="sound.switchTo(entry.id, 'B')"
      >
        {{ t('sound.b') }}
      </button>
    </div>
    <p class="small muted">{{ t('sound.limits') }}</p>
  </section>
</template>

<style scoped>
.ab {
  display: grid;
  gap: 0.35rem;
  margin: 0.4rem 0;
}
.buttons {
  display: flex;
  gap: 0.4rem;
}
.buttons .on {
  border-color: var(--accent, #c76b2b);
  font-weight: 600;
}
.ab p {
  margin: 0;
}
</style>
