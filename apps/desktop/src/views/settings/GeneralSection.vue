<script setup lang="ts">
import { t } from '../../i18n';
import { useChatStore } from '../../stores/chat';
import { useUiStore } from '../../stores/ui';

const ui = useUiStore();
const chat = useChatStore();

async function reopen(id: string): Promise<void> {
  await chat.reopen(id);
  ui.settingsOpen = false;
}
</script>

<template>
  <div class="stack">
    <h2>{{ t('settings.general') }}</h2>

    <section class="stack">
      <h3>{{ t('general.theme') }}</h3>
      <div class="segmented" role="radiogroup" :aria-label="t('general.theme')">
        <button
          v-for="option in ['light', 'dark', 'auto'] as const"
          :key="option"
          type="button"
          role="radio"
          :aria-checked="ui.theme === option"
          @click="ui.setTheme(option)"
        >
          {{ t(`general.theme_${option}`) }}
        </button>
      </div>
    </section>

    <section class="stack">
      <h3>{{ t('general.companion') }}</h3>
      <p class="small muted">{{ t('general.companionHint') }}</p>
      <div class="row">
        <button type="button" @click="ui.setCompact(!ui.compact)">
          {{ ui.compact ? t('header.fullMode') : t('header.compactMode') }}
        </button>
        <label class="row small">
          <input
            type="checkbox"
            :checked="ui.onTop"
            :disabled="!ui.compact"
            @change="ui.setCompact(true, !ui.onTop)"
          />
          {{ t('general.onTop') }}
        </label>
      </div>
    </section>

    <section class="stack">
      <h3>{{ t('general.conversations') }}</h3>
      <p v-if="!chat.archive.length" class="small muted">{{ t('general.noConversations') }}</p>
      <ul v-else class="list">
        <li v-for="entry in chat.archive" :key="entry.id">
          <span>{{ entry.title || t('general.untitled') }}</span>
          <button type="button" class="small" @click="reopen(entry.id)">
            {{ t('general.open') }}
          </button>
        </li>
      </ul>
      <p class="small muted">{{ t('general.conversationsNote') }}</p>
    </section>

    <section class="stack">
      <h3>{{ t('general.welcome') }}</h3>
      <div>
        <button type="button" @click="ui.restartOnboarding()">
          {{ t('general.showWelcome') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.list li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  align-items: center;
}

input[type='checkbox'] {
  min-height: auto;
}

.segmented {
  display: inline-flex;
  justify-self: start;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-s);
  overflow: hidden;
}

.segmented button {
  border: none;
  border-radius: 0;
}

.segmented button + button {
  border-left: 1px solid var(--line-strong);
}

.segmented button[aria-checked='true'] {
  background: var(--ink);
  color: var(--bg);
}
</style>
