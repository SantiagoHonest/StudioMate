<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { t } from '../i18n';
import { useChatStore } from '../stores/chat';
import { useStudioStore } from '../stores/studio';
import { useUiStore } from '../stores/ui';

/** Where the person writes. Enter sends, Shift+Enter adds a line; Enter never approves. */
const chat = useChatStore();
const studio = useStudioStore();
const ui = useUiStore();

const field = ref<HTMLTextAreaElement | null>(null);

const connected = computed(() => studio.status.connected);
const contextTrack = computed(
  () => studio.tracks.find((track) => track.id === chat.contextTrackId) ?? null,
);
const providerName = computed(() => chat.settings?.info[chat.provider]?.name ?? '');
const models = computed(() => chat.models[chat.provider] ?? []);
const canSend = computed(
  () => connected.value && chat.draft.trim().length > 0 && !chat.sending && chat.model !== '',
);
const placeholder = computed(() => {
  if (!connected.value) return t('chat.placeholderDisconnected');
  if (!chat.model) return t('chat.placeholderNoModel');
  return t('chat.placeholder');
});

function resize(): void {
  const element = field.value;
  if (!element) return;
  element.style.height = 'auto';
  element.style.height = `${Math.min(element.scrollHeight, 200)}px`;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  void submit();
}

async function submit(): Promise<void> {
  if (!canSend.value) return;
  await chat.send(chat.draft, contextTrack.value?.name ?? null);
  await nextTick();
  field.value?.focus();
}

function chooseModel(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value === '__settings') {
    ui.openSettings('ai');
    return;
  }
  void chat.updateProvider(chat.provider, { model: value });
}

watch(
  () => chat.draft,
  () => void nextTick(resize),
);
onMounted(resize);
defineExpose({ focus: () => field.value?.focus() });
</script>

<template>
  <form class="composer" @submit.prevent="submit">
    <div v-if="contextTrack" class="context">
      <span class="pill">
        <span class="swatch" :style="{ background: contextTrack.color ?? 'var(--muted)' }" />
        {{ t('chat.contextTrack', { name: contextTrack.name }) }}
        <button
          type="button"
          class="quiet icon remove"
          :aria-label="t('chat.removeContext')"
          @click="chat.contextTrackId = null"
        >
          ×
        </button>
      </span>
    </div>
    <label class="visually-hidden" for="composer-input">{{ t('chat.inputLabel') }}</label>
    <textarea
      id="composer-input"
      ref="field"
      v-model="chat.draft"
      rows="1"
      maxlength="4000"
      :placeholder="placeholder"
      :disabled="!connected"
      @keydown="onKeydown"
      @input="resize"
    />
    <div class="bar">
      <label class="model">
        <span class="visually-hidden">{{ t('chat.model') }}</span>
        <select :value="chat.model" @change="chooseModel">
          <option v-if="!models.length" value="" disabled>
            {{ t('chat.noModels', { provider: providerName }) }}
          </option>
          <option v-for="name in models" :key="name" :value="name">
            {{ providerName }} · {{ name }}
          </option>
          <option value="__settings">{{ t('chat.changeProvider') }}</option>
        </select>
      </label>
      <span class="small muted hint">{{ t('chat.enterHint') }}</span>
      <button v-if="chat.sending" type="button" class="stop" @click="chat.cancel()">
        {{ t('chat.stop') }}
      </button>
      <button v-else type="submit" class="primary" :disabled="!canSend">
        {{ t('chat.send') }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.composer {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-l);
  background: var(--raised);
  box-shadow: var(--shadow);
}

textarea {
  width: 100%;
  min-height: 24px;
  max-height: 200px;
  padding: var(--space-1) var(--space-1);
  border: none;
  resize: none;
  background: transparent;
  font-size: var(--text-l);
  line-height: 1.45;
}

textarea:focus-visible {
  outline: none;
}

.composer:focus-within {
  border-color: var(--ink-2);
}

.bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.model select {
  max-width: 220px;
  border-color: transparent;
  background: var(--surface-2);
  font-size: var(--text-s);
  min-height: 28px;
}

.hint {
  margin-left: auto;
}

.stop {
  border-color: var(--ink);
}

.context .pill {
  gap: 6px;
}

.swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.remove {
  width: 20px;
  min-height: 20px;
}

@media (max-width: 520px) {
  .hint {
    display: none;
  }

  .model {
    margin-right: auto;
  }

  .model select {
    max-width: 170px;
  }
}
</style>
