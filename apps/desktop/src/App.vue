<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import AppHeader from './components/AppHeader.vue';
import ChatPanel from './components/ChatPanel.vue';
import ContextNotices from './components/ContextNotices.vue';
import InspectorPanel from './components/InspectorPanel.vue';
import PairingDialog from './components/PairingDialog.vue';
import { host } from './host';
import { t } from './i18n';
import { useActivityStore } from './stores/activity';
import { useChatStore } from './stores/chat';
import { usePermissionsStore } from './stores/permissions';
import { lastError } from './stores/request';
import { useStudioStore } from './stores/studio';
import { usePerformanceStore } from './stores/performance';
import { useUiStore, type SettingsSection } from './stores/ui';
import OnboardingView from './views/OnboardingView.vue';
import SettingsDialog from './views/SettingsDialog.vue';
import ImportDialog from './components/ImportDialog.vue';
import { useSoundStore } from './stores/sound';
import { useSynthmateStore } from './stores/synthmate';

const POLL_MS = 3_000;
const PERFORMANCE_POLL_MS = 10_000;

const studio = useStudioStore();
const permissions = usePermissionsStore();
const activity = useActivityStore();
const chat = useChatStore();
const ui = useUiStore();
const importer = useSynthmateStore();
const sound = useSoundStore();
const performance = usePerformanceStore();

let poll: ReturnType<typeof setInterval> | undefined;
const stops: (() => void)[] = [];

const showInspector = computed(() => ui.inspectorOpen && !ui.compact);

/** Actions offered by notices and errors: each one continues the task where it stopped. */
async function onAction(action: string): Promise<void> {
  lastError.value = null;
  if (action.startsWith('settings:')) {
    ui.openSettings(action.slice('settings:'.length) as SettingsSection);
  } else if (action === 'retry') {
    if (studio.status.target) await studio.connect(studio.status.target);
  } else if (action === 'pair') {
    ui.openPairing = true;
  } else if (action === 'inspector') {
    if (ui.compact) await ui.setCompact(false);
    ui.inspectorOpen = true;
  } else if (action === 'unlock') {
    await permissions.unlock();
    await studio.refreshStatus();
  } else if (action === 'checkProvider') {
    await chat.loadModels(chat.provider);
  } else if (action.startsWith('answerAnyway:')) {
    await chat.answerAnyway(action.slice('answerAnyway:'.length));
  }
}

/** Events from the trusted process: cards update in place, external requests are shown. */
function onHostEvent(event: { event: string; data: unknown }): void {
  if (event.event === 'proposals' || event.event === 'plans') {
    void activity.refresh();
    void sound.refresh();
  }
  if (event.event === 'performance') {
    void performance.load().then(restartPolling);
  }
  if (event.event === 'policy') {
    void permissions.refresh();
    void studio.refreshStatus();
  }
  // Another set, a restart, a pairing lost or recovered: show the real state at once.
  if (event.event === 'connection') {
    void studio.refreshStudio();
    void activity.refresh();
  }
  if (event.event === 'external') {
    const { client } = event.data as { client: string };
    chat.showExternal(client);
    void activity.refresh().then(() => {
      const newest = activity.proposals.find((card) => card.status === 'pending');
      const plan = activity.plans.find((entry) => entry.status === 'draft');
      if (newest && newest.origin === client) chat.showProposal(newest.requestId);
      else if (plan && plan.origin === client) chat.showPlan(plan.id);
    });
    ui.notify(t('chat.externalRequest', { client }));
  }
}

async function refreshAll(): Promise<void> {
  await Promise.all([
    studio.refreshStudio(),
    permissions.refresh(),
    activity.refresh(),
    chat.loadSettings(),
    performance.load(),
  ]);
  restartPolling();
  if (!chat.models[chat.provider]) await chat.loadModels(chat.provider);
}

onMounted(() => {
  ui.setTheme(ui.theme);
  void refreshAll();
  stops.push(chat.listen(), host().onEvent(onHostEvent));
  restartPolling();
});

/**
 * Normal: the whole set every 3 s. Performance mode: only the status every 10 s, so Live's
 * main thread answers fewer queries while it plays.
 */
function restartPolling(): void {
  clearInterval(poll);
  const live = performance.settings.enabled;
  poll = setInterval(
    () => {
      if (studio.status.target !== null) {
        void (live ? studio.refreshStatus() : studio.refreshStudio());
      }
      permissions.tick();
    },
    live ? PERFORMANCE_POLL_MS : POLL_MS,
  );
}

onBeforeUnmount(() => {
  clearInterval(poll);
  for (const stop of stops) stop();
});

// Proposals made outside the chat (for example from the inspector) also appear in it.
watch(
  () =>
    activity.proposals.filter((card) => card.status === 'pending').map((card) => card.requestId),
  (ids) => {
    for (const id of ids) chat.showProposal(id);
  },
);
</script>

<template>
  <div class="app" :class="{ compact: ui.compact }">
    <OnboardingView v-if="ui.onboarding" @pair="ui.openPairing = true" />
    <template v-else>
      <AppHeader />
      <ContextNotices @action="onAction" />
      <div class="main" :class="{ 'with-inspector': showInspector }">
        <ChatPanel @action="onAction" />
        <InspectorPanel v-if="showInspector" @close="ui.inspectorOpen = false" />
      </div>
    </template>

    <SettingsDialog v-if="ui.settingsOpen" />
    <ImportDialog v-if="importer.open" />
    <PairingDialog v-if="ui.openPairing" @close="ui.openPairing = false" />
    <div v-if="ui.toast" class="toast" role="status">{{ ui.toast }}</div>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
}

.main {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr;
  min-height: 0;
  min-width: 0;
}

.main.with-inspector {
  grid-template-columns: minmax(0, 1fr) 320px;
}

.toast {
  position: fixed;
  bottom: 96px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100vw - 32px);
  padding: var(--space-2) var(--space-4);
  border-radius: 999px;
  background: var(--ink);
  color: var(--bg);
  box-shadow: var(--shadow);
  font-size: var(--text-s);
}

@media (max-width: 900px) {
  .main.with-inspector {
    grid-template-columns: 1fr;
  }

  .main.with-inspector :deep(.inspector) {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    width: min(360px, 92vw);
    box-shadow: -8px 0 32px rgb(0 0 0 / 15%);
  }
}
</style>
