<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../../i18n';
import { request } from '../../stores/request';
import type { Connections, IntegrationsStatus, LinkTestResult } from '../../types';

/**
 * Configuration to copy, where each client stands and a connection test. StudioMate never
 * edits another application's settings: it only checks whether StudioMate is in them.
 */
const connections = ref<Connections | null>(null);
const status = ref<IntegrationsStatus | null>(null);
const copied = ref<string | null>(null);
const testing = ref(false);
const result = ref<LinkTestResult | null>(null);

const stateOf = computed(() => {
  const states = new Map((status.value?.configs ?? []).map((config) => [config.id, config.state]));
  return (clientId: string) => states.get(clientId) ?? null;
});
const readLine = computed(() => {
  const read = result.value?.read;
  if (!read) return null;
  if (!read.ok)
    return { ok: false, text: t('integrations.testReadFail', { code: read.error ?? '?' }) };
  const source = read.simulated ? t('integrations.sourceSimulator') : t('integrations.sourceLive');
  return { ok: true, text: t('integrations.testReadOk', { source }) };
});
const proposalLine = computed(() => {
  const value = result.value;
  if (!value?.read.ok) return null;
  return value.proposal.ok
    ? { ok: true, text: t('integrations.testProposalOk') }
    : {
        ok: false,
        text: t('integrations.testProposalFail', { code: value.proposal.error ?? '?' }),
      };
});
const recent = computed(() =>
  (status.value?.clients ?? []).map((entry) => ({
    key: entry.client,
    text: t('integrations.recentEntry', {
      client: entry.client,
      kind: t(`integrations.kind_${entry.kind}`),
      time: new Date(entry.lastAt).toLocaleTimeString(),
    }),
  })),
);

function stateTone(clientId: string): string {
  const state = stateOf.value(clientId);
  if (state === 'up-to-date') return 'ok';
  if (state === 'outdated' || state === 'unreadable') return 'attention';
  return '';
}

async function copy(id: string, text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  copied.value = id;
}

async function refreshStatus(): Promise<void> {
  status.value = await request<IntegrationsStatus>('integrationsStatus');
}

async function runTest(): Promise<void> {
  testing.value = true;
  result.value = await request<LinkTestResult>('integrationTest');
  testing.value = false;
  await refreshStatus();
}

onMounted(async () => {
  connections.value = await request<Connections>('connections');
  await refreshStatus();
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
        <span v-if="stateOf(client.id)" class="pill" :class="stateTone(client.id)">
          {{ t(`integrations.state_${stateOf(client.id)}`) }}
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
      <template v-if="client.command">
        <p class="small">{{ t('integrations.command') }}</p>
        <pre><code>{{ client.command }}</code></pre>
        <button type="button" class="small" @click="copy(`${client.id}-command`, client.command)">
          {{
            copied === `${client.id}-command` ? t('integrations.copied') : t('integrations.copy')
          }}
        </button>
      </template>
      <p v-if="client.id === 'claude-code'" class="small muted">
        {{ t('integrations.claudeCodeHint') }}
      </p>
    </details>
    <p class="small muted">{{ t('integrations.stateHint') }}</p>

    <section class="stack test">
      <h3>{{ t('integrations.testTitle') }}</h3>
      <p class="small muted">{{ t('integrations.testHint') }}</p>
      <div class="row">
        <button type="button" :disabled="testing" @click="runTest">
          {{ testing ? t('integrations.testRunning') : t('integrations.testRun') }}
        </button>
        <span v-if="result" class="small muted">
          {{ t('integrations.testTime', { ms: result.milliseconds }) }}
        </span>
      </div>
      <ul v-if="readLine" class="small results" role="status">
        <li :class="readLine.ok ? 'ok' : 'problem'">{{ readLine.text }}</li>
        <li v-if="proposalLine" :class="proposalLine.ok ? 'ok' : 'problem'">
          {{ proposalLine.text }}
        </li>
      </ul>
    </section>

    <section class="stack">
      <h3>{{ t('integrations.recentTitle') }}</h3>
      <p v-if="recent.length === 0" class="small muted">{{ t('integrations.recentNone') }}</p>
      <ul v-else class="small rules">
        <li v-for="entry in recent" :key="entry.key">{{ entry.text }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.rules,
.results {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
}

.results .ok {
  color: var(--ok);
}

.results .problem {
  color: var(--danger);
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

h3 {
  margin: 0;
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
