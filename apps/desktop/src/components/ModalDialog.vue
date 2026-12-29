<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { t } from '../i18n';
import AppIcon from './AppIcon.vue';

/**
 * A modal that keeps focus inside, closes with Escape and gives focus back to whatever
 * opened it.
 */
defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();

const panel = ref<HTMLElement | null>(null);
let opener: HTMLElement | null = null;

function focusables(): HTMLElement[] {
  return [
    ...(panel.value?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
    ) ?? []),
  ];
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.stopPropagation();
    emit('close');
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusables();
  const first = items[0];
  const last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

onMounted(async () => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  await nextTick();
  // Start where the person is: the current section if there is one, else the first control.
  const current = panel.value?.querySelector<HTMLElement>('[aria-current="page"]');
  (current ?? focusables()[1] ?? focusables()[0])?.focus({ focusVisible: false } as FocusOptions);
});
onBeforeUnmount(() => opener?.focus());
</script>

<template>
  <div class="backdrop" @mousedown.self="emit('close')">
    <section
      ref="panel"
      class="panel"
      :class="{ wide }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      @keydown="onKeydown"
    >
      <header class="head">
        <h2>{{ title }}</h2>
        <button
          type="button"
          class="quiet icon"
          :aria-label="t('common.close')"
          @click="emit('close')"
        >
          <AppIcon name="close" />
        </button>
      </header>
      <div class="body">
        <slot />
      </div>
    </section>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: var(--space-4);
  background: rgb(29 27 24 / 35%);
}

.panel {
  display: grid;
  grid-template-rows: auto 1fr;
  width: min(520px, 100%);
  max-height: calc(100vh - 32px);
  border-radius: var(--radius-l);
  background: var(--surface);
  box-shadow: 0 20px 60px rgb(0 0 0 / 25%);
  overflow: hidden;
}

.panel.wide {
  width: min(980px, 100%);
  height: min(720px, calc(100vh - 32px));
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--line);
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--space-3);
  padding: var(--space-4);
  overflow-y: auto;
  min-height: 0;
}

@media (max-width: 560px) {
  .backdrop {
    padding: 0;
  }

  .panel,
  .panel.wide {
    width: 100%;
    height: 100%;
    max-height: none;
    border-radius: 0;
  }
}
</style>
