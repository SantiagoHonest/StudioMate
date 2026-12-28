<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { t } from '../i18n';
import { minutesLabel, operationLabel } from '../labels';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import { useUiStore } from '../stores/ui';

/**
 * What can change right now, in one phrase, and a quick way to allow some changes for a
 * while. Approving one card is "allow this once"; this menu adds "this session" and
 * "for a period". Only operations verified for it can be automatic in real Live.
 */
const permissions = usePermissionsStore();
const studio = useStudioStore();
const ui = useUiStore();

const open = ref(false);
const trigger = ref<HTMLButtonElement | null>(null);
const chosen = ref<string[]>([]);
const duration = ref<string>('30');

const phrase = computed(() => {
  const writes = studio.status.writes;
  if (writes === 'locked') return t('writes.locked');
  if (studio.status.link === 'needs-pairing') return t('writes.needsPairing');
  if (writes === 'autonomy')
    return t('writes.autonomy', { time: minutesLabel(permissions.autonomyMinutes) });
  if (writes === 'ask') return t('writes.ask');
  if (writes === 'read-only') return t('writes.readOnly');
  return t('writes.none');
});
const tone = computed(() => {
  const writes = studio.status.writes;
  if (writes === 'locked') return 'danger';
  if (writes === 'autonomy') return 'attention';
  return 'neutral';
});
const grantable = computed(
  () =>
    permissions.view?.operations.filter(
      (entry) => entry.canGrant && entry.effective !== 'block' && entry.rule !== 'block',
    ) ?? [],
);

async function toggle(): Promise<void> {
  open.value = !open.value;
  if (open.value) await permissions.refresh();
}

async function close(): Promise<void> {
  open.value = false;
  await nextTick();
  trigger.value?.focus();
}

async function grant(): Promise<void> {
  const minutes = duration.value === 'session' ? null : Number(duration.value);
  if (await permissions.grant(chosen.value, minutes)) {
    chosen.value = [];
    await studio.refreshStatus();
  }
}

async function revoke(id: string): Promise<void> {
  await permissions.revokeGrant(id);
  await studio.refreshStatus();
}

function openSettings(): void {
  open.value = false;
  ui.openSettings('permissions');
}
</script>

<template>
  <div class="menu" @keydown.esc.stop="close">
    <button
      ref="trigger"
      type="button"
      class="quiet trigger"
      :class="tone"
      :aria-expanded="open"
      aria-haspopup="dialog"
      :title="phrase"
      @click="toggle"
    >
      {{ phrase }}
    </button>
    <div v-if="open" class="popover" role="dialog" :aria-label="t('autonomy.title')">
      <h3>{{ t('autonomy.title') }}</h3>
      <p class="small muted">
        {{ t(`profiles.${permissions.profile}Hint`) }}
      </p>

      <div v-if="permissions.grants.length" class="stack">
        <h4 class="small">{{ t('autonomy.active') }}</h4>
        <ul class="grants">
          <li v-for="entry in permissions.grants" :key="entry.id">
            <span>
              {{ entry.operations.map(operationLabel).join(', ') }}
              <span class="muted small"
                >·
                {{
                  minutesLabel(
                    entry.expiresAt === null
                      ? null
                      : Math.max(1, Math.ceil((entry.expiresAt - Date.now()) / 60000)),
                  )
                }}</span
              >
            </span>
            <button type="button" class="small" @click="revoke(entry.id)">
              {{ t('autonomy.revoke') }}
            </button>
          </li>
        </ul>
      </div>

      <form
        v-if="!permissions.writesLocked && grantable.length"
        class="stack"
        @submit.prevent="grant"
      >
        <h4 class="small">{{ t('autonomy.allowWithoutAsking') }}</h4>
        <label v-for="entry in grantable" :key="entry.operation" class="check">
          <input v-model="chosen" type="checkbox" :value="entry.operation" />
          {{ operationLabel(entry.operation) }}
        </label>
        <label class="small">
          {{ t('autonomy.duration') }}
          <select v-model="duration">
            <option value="session">{{ t('autonomy.forSession') }}</option>
            <option value="15">{{ t('autonomy.forMinutes', { n: 15 }) }}</option>
            <option value="30">{{ t('autonomy.forMinutes', { n: 30 }) }}</option>
            <option value="60">{{ t('autonomy.forMinutes', { n: 60 }) }}</option>
          </select>
        </label>
        <p class="small muted">
          {{ studio.status.simulated ? t('autonomy.simulatorNote') : t('autonomy.liveNote') }}
        </p>
        <button type="submit" class="primary" :disabled="!chosen.length">
          {{ t('autonomy.allow') }}
        </button>
      </form>
      <p v-else-if="!permissions.writesLocked" class="small muted">{{ t('autonomy.nothing') }}</p>

      <button type="button" class="quiet small" @click="openSettings">
        {{ t('autonomy.adjust') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.menu {
  position: relative;
}

.trigger {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-s);
  color: var(--ink-2);
}

.trigger.attention {
  color: var(--attention);
  background: var(--attention-soft);
}

.trigger.danger {
  color: var(--danger);
  background: var(--danger-soft);
}

.popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 30;
  display: grid;
  gap: var(--space-3);
  width: min(340px, calc(100vw - 24px));
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--raised);
  box-shadow: var(--shadow);
}

.grants {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.grants li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  align-items: center;
}

.check {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.check input {
  min-height: auto;
}

label.small {
  display: grid;
  gap: 4px;
}
</style>

<style scoped>
@media (max-width: 560px) {
  .popover {
    position: fixed;
    top: 104px;
    left: 12px;
    right: 12px;
    width: auto;
  }
}
</style>
