<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { t } from '../../i18n';
import { request } from '../../stores/request';
import type { Connections } from '../../types';

/** Configuration examples to copy. StudioMate never edits another application's settings. */
const connections = ref<Connections | null>(null);
const copied = ref<string | null>(null);

async function copy(id: string, text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  copied.value = id;
}

onMounted(async () => {
  connections.value = await request<Connections>('connections');
});
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.integrations') }}</h2>
    <p>{{ t('integrations.intro') }}</p>
    <ul class="small rules">
      <li>{{ t('integrations.rule1') }}</li>
      <li>{{ t('integrations.rule2') }}</li>
      <li>{{ t('integrations.rule3') }}</li>
    </ul>
    <p class="small muted">{{ t('integrations.generated') }}</p>
    <p class="small muted">{{ t('integrations.needsApp') }}</p>

    <details v-for="client in connections?.clients ?? []" :key="client.id" class="client">
      <summary>
        {{ client.name }}
        <span class="pill" :class="client.verified ? 'ok' : 'attention'">
          {{ client.verified ? t('integrations.verified') : t('integrations.unverified') }}
        </span>
      </summary>
      <p class="small">{{ t('integrations.file', { file: client.file }) }}</p>
      <pre><code>{{ client.snippet }}</code></pre>
      <div class="row">
        <button type="button" class="small" @click="copy(client.id, client.snippet)">
          {{ copied === client.id ? t('integrations.copied') : t('integrations.copy') }}
        </button>
        <span class="small muted">{{ t('integrations.check', { check: client.check }) }}</span>
      </div>
    </details>
  </div>
</template>

<style scoped>
.rules {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
}

.client {
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--raised);
}

.client summary {
  color: var(--ink);
  font-weight: 600;
  font-size: var(--text);
}

pre {
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--surface-2);
  overflow-x: auto;
  white-space: pre;
}
</style>
