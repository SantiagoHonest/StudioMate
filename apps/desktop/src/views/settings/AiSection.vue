<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../../i18n';
import { useChatStore } from '../../stores/chat';
import type { ProviderId, ShareLevel } from '../../types';

/**
 * Chat providers. Local first; remote ones start disabled, need the person to accept costs,
 * keep their keys in the macOS keychain and share only what the person chooses.
 */
const chat = useChatStore();

const PROVIDERS: ProviderId[] = ['ollama', 'openai', 'anthropic', 'compatible'];
const keys = ref<Partial<Record<ProviderId, string>>>({});
const endpoint = ref('');
const consent = ref<ProviderId | null>(null);
const accepted = ref(false);
const testing = ref<ProviderId | null>(null);

const settings = computed(() => chat.settings);

function hasKey(id: ProviderId): boolean {
  const secrets = chat.secrets;
  if (!secrets || id === 'ollama') return false;
  return secrets[id];
}

async function test(id: ProviderId): Promise<void> {
  testing.value = id;
  await chat.loadModels(id);
  testing.value = null;
}

async function enable(id: ProviderId): Promise<void> {
  if (await chat.updateProvider(id, { enabled: true, acceptCost: true })) {
    consent.value = null;
    accepted.value = false;
  }
}

async function saveKey(id: ProviderId): Promise<void> {
  const key = keys.value[id] ?? '';
  const saved = await chat.saveSecret(id, key, id === 'compatible' ? endpoint.value : undefined);
  if (saved) keys.value = { ...keys.value, [id]: '' };
}

const setShare = (id: ProviderId, share: ShareLevel) => chat.updateProvider(id, { share });

onMounted(async () => {
  await chat.loadSettings();
  endpoint.value = chat.secrets?.compatibleBaseUrl ?? '';
});
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.ai') }}</h2>
    <p class="small muted">{{ t('ai.intro') }}</p>

    <article v-for="id in PROVIDERS" :key="id" class="provider">
      <header class="row">
        <h3>{{ settings?.info[id].name }}</h3>
        <span class="pill" :class="settings?.info[id].location === 'local' ? 'ok' : ''">
          {{ settings?.info[id].location === 'local' ? t('ai.local') : t('ai.remote') }}
        </span>
        <span v-if="chat.provider === id" class="pill">{{ t('ai.inUse') }}</span>
      </header>
      <p class="small muted">{{ t(`ai.about_${id}`) }}</p>

      <template v-if="settings && (id === 'ollama' || settings.providers[id].enabled)">
        <template v-if="id !== 'ollama'">
          <label v-if="id === 'compatible'" class="field">
            <span>{{ t('ai.endpoint') }}</span>
            <input v-model="endpoint" type="url" placeholder="http://127.0.0.1:1234/v1" />
          </label>
          <label class="field">
            <span>{{ hasKey(id) ? t('ai.keyStored') : t('ai.key') }}</span>
            <input
              v-model="keys[id]"
              type="password"
              autocomplete="off"
              :placeholder="hasKey(id) ? '••••••••' : t('ai.keyPlaceholder')"
            />
          </label>
          <div class="row">
            <button type="button" @click="saveKey(id)">{{ t('ai.saveKey') }}</button>
            <button v-if="hasKey(id)" type="button" class="danger" @click="chat.deleteSecret(id)">
              {{ t('ai.deleteKey') }}
            </button>
          </div>
          <fieldset class="share">
            <legend>{{ t('ai.share') }}</legend>
            <label v-for="level in settings.shareLevels" :key="level">
              <input
                type="radio"
                :name="`share-${id}`"
                :checked="settings.providers[id].share === level"
                @change="setShare(id, level)"
              />
              <span>
                <strong>{{ t(`ai.share_${level}`) }}</strong>
                <span class="small muted"> · {{ t(`ai.share_${level}Hint`) }}</span>
              </span>
            </label>
            <p class="small muted">{{ t('ai.shareAlways') }}</p>
          </fieldset>
        </template>

        <div class="row">
          <button type="button" :disabled="testing === id" @click="test(id)">
            {{ testing === id ? t('ai.testing') : t('ai.test') }}
          </button>
          <span v-if="chat.models[id]" class="small ok">
            {{ t('ai.modelsFound', { n: chat.models[id]?.length ?? 0 }) }}
          </span>
          <span v-else-if="chat.modelError[id]" class="small problem">
            {{ t(`ai.error_${chat.modelError[id]}`) }}
          </span>
        </div>
        <label v-if="chat.models[id]?.length" class="field">
          <span>{{ t('chat.model') }}</span>
          <select
            :value="settings.providers[id].model ?? ''"
            @change="chat.updateProvider(id, { model: ($event.target as HTMLSelectElement).value })"
          >
            <option value="" disabled>{{ t('ai.chooseModel') }}</option>
            <option v-for="name in chat.models[id]" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <div class="row">
          <button
            v-if="chat.provider !== id"
            type="button"
            class="primary"
            @click="chat.select(id)"
          >
            {{ t('ai.use') }}
          </button>
          <button
            v-if="id !== 'ollama'"
            type="button"
            class="quiet"
            @click="chat.updateProvider(id, { enabled: false })"
          >
            {{ t('ai.disable') }}
          </button>
        </div>
      </template>

      <template v-else-if="settings">
        <div v-if="consent === id" class="confirm">
          <p>{{ t('ai.costWarning', { name: settings.info[id].name }) }}</p>
          <label class="row small">
            <input v-model="accepted" type="checkbox" />
            {{ t('ai.acceptCost') }}
          </label>
          <div class="row">
            <button type="button" class="primary" :disabled="!accepted" @click="enable(id)">
              {{ t('ai.enable') }}
            </button>
            <button type="button" @click="consent = null">{{ t('common.cancel') }}</button>
          </div>
        </div>
        <div v-else>
          <button type="button" @click="consent = id">{{ t('ai.enableEllipsis') }}</button>
        </div>
      </template>
    </article>
  </div>
</template>

<style scoped>
.provider {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--raised);
}

.field {
  display: grid;
  gap: 4px;
  max-width: 420px;
}

.share {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
}

.share label {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
}

input[type='radio'],
input[type='checkbox'] {
  min-height: auto;
}

.confirm {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--attention-soft);
}

.ok {
  color: var(--ok);
}

.problem {
  color: var(--danger);
}
</style>
