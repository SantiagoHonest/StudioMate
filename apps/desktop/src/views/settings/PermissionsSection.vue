<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { t } from '../../i18n';
import { minutesLabel, operationLabel } from '../../labels';
import { usePermissionsStore } from '../../stores/permissions';
import { useStudioStore } from '../../stores/studio';
import type { Category, OperationRow, Profile, Rule } from '../../types';

/**
 * Profiles, rules per category and what applies right now. Only the active environment is
 * shown, and each rule says what really happens when it differs from what is stored.
 */
const permissions = usePermissionsStore();
const studio = useStudioStore();

const PROFILES: Profile[] = ['observer', 'assisted', 'creative', 'custom'];
const CATEGORY_ORDER: Category[] = [
  'transport',
  'tracks',
  'clips',
  'instruments',
  'effects',
  'mixer',
  'destructive',
];

const view = computed(() => permissions.view);
const onLive = computed(() => view.value?.target === 'live');
const groups = computed(() =>
  CATEGORY_ORDER.map((category) => ({
    category,
    rows: view.value?.operations.filter((row) => row.category === category) ?? [],
  })),
);

function minutesOf(expiresAt: number | null): number | null {
  return expiresAt === null ? null : Math.max(1, Math.ceil((expiresAt - Date.now()) / 60_000));
}

function effectiveNote(row: OperationRow): string {
  if (row.effective === row.rule) return '';
  if (permissions.writesLocked) return t('permissions.nowLocked');
  if (row.effective === 'auto') return t('permissions.nowGranted');
  return t('permissions.nowIs', { rule: t(`rules.${row.effective}`) });
}

async function choose(row: OperationRow, rule: Rule): Promise<void> {
  await permissions.setRule(row.operation, rule);
  await studio.refreshStatus();
}

async function pick(profile: Profile): Promise<void> {
  await permissions.setProfile(profile);
  await studio.refreshStatus();
}

onMounted(() => void permissions.refresh());
</script>

<template>
  <div v-if="view" class="stack">
    <h2>{{ t('settings.permissions') }}</h2>
    <p class="small muted">
      {{ onLive ? t('permissions.showingLive') : t('permissions.showingSimulator') }}
    </p>

    <fieldset class="profiles">
      <legend>{{ t('permissions.profile') }}</legend>
      <label
        v-for="profile in PROFILES"
        :key="profile"
        class="profile"
        :class="{ chosen: view.policy.profile === profile }"
      >
        <input
          type="radio"
          name="profile"
          :checked="view.policy.profile === profile"
          :disabled="profile === 'creative' && onLive"
          @change="pick(profile)"
        />
        <span>
          <strong>{{ t(`profiles.${profile}`) }}</strong>
          <span class="small muted">{{ t(`profiles.${profile}Hint`) }}</span>
        </span>
      </label>
    </fieldset>

    <section v-for="group in groups" :key="group.category" class="stack category">
      <h3>{{ t(`categories.${group.category}`) }}</h3>
      <p v-if="!group.rows.length" class="small muted">
        {{ t(`categories.${group.category}Empty`) }}
      </p>
      <div v-for="row in group.rows" :key="row.operation" class="rule">
        <span class="op">{{ operationLabel(row.operation) }}</span>
        <div class="segmented" role="radiogroup" :aria-label="operationLabel(row.operation)">
          <button
            v-for="choice in row.choices"
            :key="choice"
            type="button"
            role="radio"
            :aria-checked="row.rule === choice"
            @click="choose(row, choice)"
          >
            {{ t(`rules.${choice}`) }}
          </button>
        </div>
        <span v-if="effectiveNote(row)" class="small effective">{{ effectiveNote(row) }}</span>
      </div>
    </section>

    <p v-if="onLive" class="small muted">{{ t('permissions.liveAllowNote') }}</p>

    <section class="stack">
      <h3>{{ t('permissions.grants') }}</h3>
      <p v-if="!view.grants.length" class="small muted">{{ t('permissions.noGrants') }}</p>
      <ul v-else class="list">
        <li v-for="entry in view.grants" :key="entry.id">
          <span
            >{{ entry.operations.map(operationLabel).join(', ') }} ·
            {{ minutesLabel(minutesOf(entry.expiresAt)) }}</span
          >
          <button type="button" class="small" @click="permissions.revokeGrant(entry.id)">
            {{ t('autonomy.revoke') }}
          </button>
        </li>
      </ul>
    </section>

    <section class="stack">
      <h3>{{ t('permissions.protectedTracks') }}</h3>
      <p v-if="!view.policy.lockedTracks.length" class="small muted">
        {{ t('permissions.noProtected') }}
      </p>
      <ul v-else class="list">
        <li v-for="track in view.policy.lockedTracks" :key="track.id">
          <span>{{ track.name }}</span>
          <button type="button" class="small" @click="permissions.protect(track, false)">
            {{ t('inspector.unprotect') }}
          </button>
        </li>
      </ul>
    </section>

    <details>
      <summary>{{ t('permissions.howItWorks') }}</summary>
      <ul class="small explain">
        <li>{{ t('permissions.explainPairing') }}</li>
        <li>{{ t('permissions.explainOnce') }}</li>
        <li>{{ t('permissions.explainPlan') }}</li>
        <li>{{ t('permissions.explainGrant') }}</li>
        <li>{{ t('permissions.explainStored') }}</li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.profiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.profiles legend {
  margin-bottom: var(--space-2);
  font-weight: 600;
}

.profile {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--raised);
  cursor: pointer;
}

.profile span {
  display: grid;
  gap: 2px;
}

.profile.chosen {
  border-color: var(--ink);
}

.profile input,
input[type='radio'] {
  min-height: auto;
  margin-top: 3px;
}

.category {
  gap: var(--space-2);
}

.rule {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) auto;
  gap: 4px var(--space-3);
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid var(--line);
}

.effective {
  grid-column: 1 / -1;
  color: var(--attention);
}

.segmented {
  display: inline-flex;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-s);
  overflow: hidden;
}

.segmented button {
  min-height: 28px;
  border: none;
  border-radius: 0;
  background: var(--raised);
  font-size: var(--text-s);
}

.segmented button + button {
  border-left: 1px solid var(--line-strong);
}

.segmented button[aria-checked='true'] {
  background: var(--ink);
  color: var(--bg);
}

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

.explain {
  display: grid;
  gap: var(--space-1);
  margin: var(--space-2) 0 0;
  padding-left: 18px;
}

@media (max-width: 520px) {
  .rule {
    grid-template-columns: 1fr;
  }
}
</style>
