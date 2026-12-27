<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import type { ChangePreview, ProposalView } from '../types';

const props = defineProps<{ proposal: ProposalView; now: number }>();
const emit = defineEmits<{ accept: [requestId: string]; reject: [requestId: string] }>();

const secondsLeft = computed(() =>
  Math.max(0, Math.round((props.proposal.expiresAt - props.now) / 1000)),
);
const expiresLabel = computed(() => {
  const minutes = Math.floor(secondsLeft.value / 60);
  const seconds = String(secondsLeft.value % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
});

function valueOf(value: ChangePreview['before']): string {
  if (value === null) return '—';
  return value === 'empty' ? t('field.empty') : String(value);
}
</script>

<template>
  <article class="card proposal" :aria-label="t(`operation.${proposal.operation}`)">
    <h3>{{ t(`operation.${proposal.operation}`) }}</h3>
    <table>
      <thead>
        <tr>
          <th scope="col">
            <span class="visually-hidden">{{ t('field.track') }}</span>
          </th>
          <th scope="col">{{ t('permissions.before') }}</th>
          <th scope="col">{{ t('permissions.after') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in proposal.preview" :key="item.field">
          <th scope="row">{{ t(`field.${item.field}`) }}</th>
          <td>{{ valueOf(item.before) }}</td>
          <td>
            <strong>{{ valueOf(item.after) }}</strong>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="row">
      <button type="button" class="primary" @click="emit('accept', proposal.requestId)">
        {{ t('permissions.accept') }}
      </button>
      <button type="button" @click="emit('reject', proposal.requestId)">
        {{ t('permissions.reject') }}
      </button>
      <span class="muted">{{ t('permissions.expiresIn') }} {{ expiresLabel }}</span>
    </p>
  </article>
</template>

<style scoped>
.proposal {
  border-color: var(--accent);
}
</style>
