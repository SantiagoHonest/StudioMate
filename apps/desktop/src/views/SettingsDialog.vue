<script setup lang="ts">
import { type Component } from 'vue';
import ModalDialog from '../components/ModalDialog.vue';
import { t } from '../i18n';
import { useUiStore, type SettingsSection } from '../stores/ui';
import AbletonSection from './settings/AbletonSection.vue';
import AiSection from './settings/AiSection.vue';
import ControllersSection from './settings/ControllersSection.vue';
import DiagnosticsSection from './settings/DiagnosticsSection.vue';
import GeneralSection from './settings/GeneralSection.vue';
import HistorySection from './settings/HistorySection.vue';
import IntegrationsSection from './settings/IntegrationsSection.vue';
import PerformanceSection from './settings/PerformanceSection.vue';
import PermissionsSection from './settings/PermissionsSection.vue';

/** Secondary level: everything that is set once and rarely touched. */
const ui = useUiStore();

const SECTIONS: { id: SettingsSection; component: Component }[] = [
  { id: 'general', component: GeneralSection },
  { id: 'ableton', component: AbletonSection },
  { id: 'ai', component: AiSection },
  { id: 'performance', component: PerformanceSection },
  { id: 'permissions', component: PermissionsSection },
  { id: 'integrations', component: IntegrationsSection },
  { id: 'controllers', component: ControllersSection },
  { id: 'history', component: HistorySection },
  { id: 'diagnostics', component: DiagnosticsSection },
];

const current = () => SECTIONS.find((entry) => entry.id === ui.section) ?? SECTIONS[0];
</script>

<template>
  <ModalDialog :title="t('settings.title')" wide @close="ui.settingsOpen = false">
    <div class="layout">
      <nav :aria-label="t('settings.title')">
        <button
          v-for="entry in SECTIONS"
          :key="entry.id"
          type="button"
          class="quiet"
          :aria-current="ui.section === entry.id ? 'page' : undefined"
          @click="ui.section = entry.id"
        >
          {{ t(`settings.${entry.id}`) }}
        </button>
      </nav>
      <section class="content" :aria-label="t(`settings.${ui.section}`)">
        <component :is="current()?.component" />
      </section>
    </div>
  </ModalDialog>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: var(--space-5);
  min-height: 0;
}

nav {
  display: grid;
  align-content: start;
  gap: 2px;
}

nav button {
  justify-content: flex-start;
}

nav button[aria-current='page'] {
  background: var(--surface-2);
  font-weight: 600;
}

.content {
  display: grid;
  align-content: start;
  gap: var(--space-4);
  min-width: 0;
}

@media (max-width: 720px) {
  .layout {
    grid-template-columns: 1fr;
    gap: var(--space-3);
  }

  nav {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding-bottom: var(--space-1);
  }
}
</style>
