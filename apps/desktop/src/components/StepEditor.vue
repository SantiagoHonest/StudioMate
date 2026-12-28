<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { fieldLabel } from '../labels';

/**
 * Edits the plain values of a change (numbers, names, on/off). Ids and references between
 * steps are not editable: changing them would change what the change touches.
 */
const props = defineProps<{ args: Record<string, unknown> }>();
const emit = defineEmits<{ save: [args: Record<string, unknown>]; cancel: [] }>();

const SCENE_KEYS = new Set(['slotIndex', 'targetSlotIndex', 'sceneIndex']);

const values = ref<Record<string, string | number | boolean>>(initialValues());

const editable = computed(() => Object.keys(values.value));

function initialValues(): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props.args)) {
    if (/Id$/.test(key) || key === 'requestId') continue;
    if (typeof value === 'number') result[key] = SCENE_KEYS.has(key) ? value + 1 : value;
    else if (typeof value === 'string' || typeof value === 'boolean') result[key] = value;
  }
  return result;
}

function labelOf(key: string): string {
  return SCENE_KEYS.has(key) ? t('fields.scene') : fieldLabel(key);
}

function save(): void {
  const next: Record<string, unknown> = { ...props.args };
  for (const [key, value] of Object.entries(values.value)) {
    next[key] = SCENE_KEYS.has(key) && typeof value === 'number' ? value - 1 : value;
  }
  emit('save', next);
}
</script>

<template>
  <form class="editor" @submit.prevent="save">
    <p class="small muted">{{ t('cards.editHint') }}</p>
    <label v-for="key in editable" :key="key">
      <span>{{ labelOf(key) }}</span>
      <input v-if="typeof values[key] === 'boolean'" v-model="values[key]" type="checkbox" />
      <input
        v-else-if="typeof values[key] === 'number'"
        v-model.number="values[key]"
        type="number"
        step="any"
      />
      <input v-else v-model="values[key]" type="text" maxlength="128" />
    </label>
    <div class="row">
      <button type="submit" class="primary">{{ t('cards.saveChanges') }}</button>
      <button type="button" @click="emit('cancel')">{{ t('common.cancel') }}</button>
    </div>
  </form>
</template>

<style scoped>
.editor {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--surface-2);
}

label {
  display: grid;
  grid-template-columns: minmax(90px, max-content) 1fr;
  align-items: center;
  gap: var(--space-3);
}

input[type='checkbox'] {
  justify-self: start;
  min-height: auto;
}
</style>
