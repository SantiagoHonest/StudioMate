<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';
import type { ChatEntry } from '../types';

const store = useStudioStore();

const text = ref('');

const canSend = computed(
  () =>
    text.value.trim().length > 0 &&
    store.selectedModel !== '' &&
    store.status.target !== null &&
    !store.thinking,
);
const ollamaDown = computed(
  () => store.error?.code === 'DISCONNECTED' && store.models.length === 0,
);

function speaker(entry: ChatEntry): string {
  return entry.role === 'user' ? t('assistant.you') : t('assistant.studiomate');
}

function toolsOf(entry: ChatEntry): string {
  return (
    entry.turn?.toolCalls.map((call) => (call.ok ? call.name : `${call.name} ✗`)).join(', ') ?? ''
  );
}

async function send(): Promise<void> {
  const question = text.value.trim();
  text.value = '';
  await store.ask(question);
}

onMounted(() => {
  if (store.models.length === 0) void store.loadConnections();
});
</script>

<template>
  <section class="card">
    <p class="muted">{{ t('assistant.readOnlyNote') }}</p>
    <p v-if="ollamaDown" class="banner warn">{{ t('assistant.ollamaDown') }}</p>
    <div class="row">
      <label class="row">
        {{ t('assistant.model') }}
        <select v-model="store.selectedModel">
          <option value="" disabled>{{ t('assistant.chooseModel') }}</option>
          <option v-for="model in store.models" :key="model" :value="model">{{ model }}</option>
        </select>
      </label>
      <button type="button" @click="store.resetChat()">{{ t('assistant.reset') }}</button>
    </div>
    <p v-if="!store.selectedModel" class="muted">{{ t('assistant.noModel') }}</p>
  </section>

  <section class="card chat" aria-live="polite" :aria-busy="store.thinking">
    <article v-for="(entry, index) in store.chat" :key="index" :class="entry.role">
      <h3>{{ speaker(entry) }}</h3>
      <p class="message">{{ entry.text }}</p>
      <p v-if="toolsOf(entry)" class="muted">{{ t('assistant.tools') }}: {{ toolsOf(entry) }}</p>
      <p v-if="entry.turn?.proposed" class="banner warn">{{ t('assistant.proposed') }}</p>
    </article>
    <p v-if="store.thinking" class="muted">{{ t('assistant.thinking') }}</p>
  </section>

  <form class="card" @submit.prevent="send">
    <label for="question" class="visually-hidden">{{ t('assistant.placeholder') }}</label>
    <textarea
      id="question"
      v-model="text"
      rows="3"
      maxlength="2000"
      :placeholder="t('assistant.placeholder')"
      @keydown.meta.enter.prevent="send"
    />
    <p class="row">
      <button type="submit" class="primary" :disabled="!canSend">{{ t('assistant.send') }}</button>
    </p>
  </form>
</template>

<style scoped>
textarea {
  width: 100%;
}

.chat article {
  border-bottom: 1px solid var(--line);
  padding: 0.5rem 0;
}

.message {
  white-space: pre-wrap;
  margin: 0;
}
</style>
