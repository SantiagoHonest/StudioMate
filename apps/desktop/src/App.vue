<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import StateLabel from './components/StateLabel.vue';
import { t } from './i18n';
import { useStudioStore } from './stores/studio';
import AssistantView from './views/AssistantView.vue';
import ConnectionsView from './views/ConnectionsView.vue';
import PermissionsView from './views/PermissionsView.vue';
import StudioView from './views/StudioView.vue';

type Tab = 'studio' | 'permissions' | 'connections' | 'assistant';

const POLL_MS = 3_000;
const TABS: Tab[] = ['studio', 'permissions', 'connections', 'assistant'];
const VIEWS = {
  studio: StudioView,
  permissions: PermissionsView,
  connections: ConnectionsView,
  assistant: AssistantView,
};

const store = useStudioStore();

const tab = ref<Tab>('studio');
let poll: ReturnType<typeof setInterval> | undefined;

const targetLabel = computed(() => {
  if (store.status.target === 'ableton') return t('target.live');
  if (store.status.target === 'simulator') return t('target.simulator');
  return t('target.none');
});
const targetTone = computed(() => {
  if (store.status.target === null) return 'neutral';
  return store.status.simulated ? 'warn' : store.status.connected ? 'ok' : 'danger';
});
const lockLabel = computed(() =>
  store.writesLocked ? t('app.unlockWrites') : t('app.lockWrites'),
);
const activeView = computed(() => VIEWS[tab.value]);
const pendingCount = computed(() => store.proposals.length);
const noHost = computed(() => store.error?.code === 'NO_HOST');

function toggleLock(): void {
  void (store.writesLocked ? store.unlockWrites() : store.lockWrites());
}

/** Arrow keys move between tabs, as screen-reader users expect from a tab list. */
function moveTab(step: number): void {
  const next = (TABS.indexOf(tab.value) + step + TABS.length) % TABS.length;
  tab.value = TABS[next] ?? 'studio';
  document.getElementById(`tab-${tab.value}`)?.focus();
}

onMounted(() => {
  void store.refreshAll();
  poll = setInterval(() => {
    if (store.status.target !== null) void store.refreshStudio();
    void store.refreshPermissions();
  }, POLL_MS);
});

onBeforeUnmount(() => {
  clearInterval(poll);
});
</script>

<template>
  <header class="top">
    <h1>{{ t('app.title') }}</h1>
    <StateLabel :tone="targetTone" :text="targetLabel" />
    <span class="spacer" />
    <StateLabel
      :tone="store.writesLocked ? 'danger' : 'neutral'"
      :text="store.writesLocked ? t('app.writesLocked') : t('app.writesOpen')"
    />
    <button
      type="button"
      :class="store.writesLocked ? '' : 'danger'"
      :aria-pressed="store.writesLocked"
      @click="toggleLock"
    >
      {{ lockLabel }}
    </button>
  </header>

  <nav
    class="tabs"
    role="tablist"
    :aria-label="t('app.title')"
    @keydown.right.prevent="moveTab(1)"
    @keydown.left.prevent="moveTab(-1)"
  >
    <button
      v-for="name in TABS"
      :id="`tab-${name}`"
      :key="name"
      type="button"
      role="tab"
      :aria-selected="tab === name"
      :tabindex="tab === name ? 0 : -1"
      @click="tab = name"
    >
      {{ t(`nav.${name}`) }}
      <span v-if="name === 'permissions' && pendingCount > 0">({{ pendingCount }})</span>
    </button>
  </nav>

  <main role="tabpanel" :aria-labelledby="`tab-${tab}`">
    <p v-if="noHost" class="banner danger" role="alert">{{ t('app.noHost') }}</p>
    <p v-else-if="store.error" class="banner danger row" role="alert">
      <span>{{ store.error.message }}</span>
      <button type="button" @click="store.error = null">{{ t('app.dismiss') }}</button>
    </p>
    <p v-if="store.status.simulated" class="banner warn">{{ t('target.simulatorWarning') }}</p>
    <component :is="activeView" />
  </main>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.8rem 1.4rem;
  background: var(--ink);
  color: var(--ivory);
}

.top h1 {
  margin: 0;
  font-size: 1.3rem;
}

.top button {
  background: var(--ivory);
}

.top .state.neutral {
  color: #cfc8ba;
}

.spacer {
  flex: 1;
}

.tabs {
  display: flex;
  gap: 0.25rem;
  padding: 0.6rem 1.4rem 0;
  border-bottom: 1px solid var(--line);
}

.tabs button {
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: var(--radius) var(--radius) 0 0;
  background: transparent;
}

.tabs button[aria-selected='true'] {
  background: var(--paper);
  border-color: var(--line);
  font-weight: 600;
}

main {
  padding: 1.2rem 1.4rem;
  max-width: 1100px;
}
</style>
