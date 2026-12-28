<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { guidanceFor, type Guidance } from '../labels';
import { usePermissionsStore } from '../stores/permissions';
import { lastError } from '../stores/request';
import { useStudioStore } from '../stores/studio';

/**
 * What needs attention now, each with its cause and a way to continue. Technical detail
 * stays folded.
 */
const emit = defineEmits<{ action: [action: string] }>();

const studio = useStudioStore();
const permissions = usePermissionsStore();

interface Notice extends Guidance {
  id: string;
  tone: 'attention' | 'danger' | 'info';
  detail?: string;
  dismissible?: boolean;
}

const notices = computed<Notice[]>(() => {
  const list: Notice[] = [];
  const { target, connected, simulated, error } = studio.status;
  if (target === 'ableton' && !connected) {
    list.push({
      id: 'live',
      tone: 'danger',
      text: t('notices.liveUnreachable'),
      detail: error ?? undefined,
      actions: [
        { label: t('notices.checkAgain'), action: 'retry' },
        { label: t('notices.howToEnable'), action: 'settings:ableton' },
      ],
    });
  }
  if (simulated) {
    list.push({ id: 'sim', tone: 'info', text: t('notices.simulator'), actions: [] });
  }
  if (studio.needsPairing && permissions.profile !== 'observer' && !permissions.writesLocked) {
    list.push({
      id: 'pair',
      tone: 'attention',
      text: t('notices.needsPairing'),
      actions: [{ label: t('pairing.start'), action: 'pair' }],
    });
  }
  const failure = lastError.value;
  if (failure && failure.code !== 'NO_HOST' && !list.length) {
    list.push({
      id: 'error',
      tone: 'danger',
      ...guidanceFor(failure.code, failure.message),
      detail: failure.message,
      dismissible: true,
    });
  }
  if (failure?.code === 'NO_HOST') {
    list.push({ id: 'nohost', tone: 'danger', text: t('errors.noHost'), actions: [] });
  }
  return list;
});

function dismiss(): void {
  lastError.value = null;
}
</script>

<template>
  <div v-if="notices.length" class="notices">
    <div
      v-for="notice in notices"
      :key="notice.id"
      class="notice"
      :class="notice.tone"
      :role="notice.tone === 'danger' ? 'alert' : 'status'"
    >
      <p>{{ notice.text }}</p>
      <div class="row">
        <button
          v-for="action in notice.actions"
          :key="action.action"
          type="button"
          class="small"
          @click="emit('action', action.action)"
        >
          {{ action.label }}
        </button>
        <details v-if="notice.detail">
          <summary>{{ t('notices.details') }}</summary>
          <p class="small">{{ notice.detail }}</p>
        </details>
        <button v-if="notice.dismissible" type="button" class="quiet small" @click="dismiss">
          {{ t('notices.dismiss') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notices {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3) 0;
}

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--surface-2);
}

.notice.attention {
  background: var(--attention-soft);
  color: var(--attention);
}

.notice.danger {
  background: var(--danger-soft);
  color: var(--danger);
}

.notice.info {
  color: var(--info);
}

.notice button {
  color: var(--ink);
}
</style>
