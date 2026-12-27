<script setup lang="ts">
import { onMounted, ref } from 'vue';
import StateLabel from '../components/StateLabel.vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';
import type { Provider } from '../types';

const store = useStudioStore();

const copied = ref<string | null>(null);

async function copy(id: string, text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  copied.value = id;
}

function billingOf(provider: Provider): string {
  return provider.billing === 'free' ? t('connections.billingFree') : t('connections.billingApi');
}

function stateOf(provider: Provider): string {
  if (!provider.implemented) return t('connections.notImplemented');
  return provider.enabled ? t('connections.enabled') : t('connections.disabled');
}

onMounted(() => {
  void store.loadConnections();
});
</script>

<template>
  <section class="card" aria-labelledby="external-title">
    <h2 id="external-title">{{ t('connections.external') }}</h2>
    <p>{{ t('connections.externalHint') }}</p>
    <p class="muted">{{ t('connections.noEdit') }}</p>
    <p class="muted">{{ t('connections.noShell') }}</p>
    <article v-for="client in store.connections?.clients ?? []" :key="client.id" class="client">
      <h3>{{ client.name }}</h3>
      <p class="muted">{{ t('connections.file') }}: {{ client.file }}</p>
      <pre><code>{{ client.snippet }}</code></pre>
      <p class="row">
        <button type="button" @click="copy(client.id, client.snippet)">
          {{ copied === client.id ? t('connections.copied') : t('connections.copy') }}
        </button>
        <span class="muted"
          >{{ t('connections.check') }}: <code>{{ client.check }}</code></span
        >
      </p>
    </article>
  </section>

  <section class="card" aria-labelledby="providers-title">
    <h2 id="providers-title">{{ t('connections.providers') }}</h2>
    <table>
      <tbody>
        <tr v-for="provider in store.connections?.providers ?? []" :key="provider.id">
          <th scope="row">{{ provider.name }}</th>
          <td>
            <StateLabel :tone="provider.enabled ? 'ok' : 'neutral'" :text="stateOf(provider)" />
          </td>
          <td>
            {{ provider.location === 'local' ? t('connections.local') : t('connections.remote') }}
            · {{ billingOf(provider) }}
            <br />
            <span class="muted">{{ t('connections.shares') }}: {{ provider.shares }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  <section class="card" aria-labelledby="models-title">
    <h2 id="models-title">{{ t('connections.models') }}</h2>
    <p v-if="store.models.length === 0" class="muted">{{ t('connections.noModels') }}</p>
    <label v-else class="row">
      {{ t('assistant.model') }}
      <select v-model="store.selectedModel">
        <option v-for="model in store.models" :key="model" :value="model">{{ model }}</option>
      </select>
    </label>
    <p>
      <button type="button" @click="store.loadConnections()">{{ t('connections.reload') }}</button>
    </p>
  </section>
</template>

<style scoped>
.client {
  border-top: 1px solid var(--line);
  padding-top: 0.6rem;
  margin-top: 0.6rem;
}
</style>
