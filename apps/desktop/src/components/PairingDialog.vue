<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../i18n';
import { lastError } from '../stores/request';
import { useStudioStore } from '../stores/studio';
import ModalDialog from './ModalDialog.vue';

/** Pairing with Live: the code is shown only in Live, the person types it here. */
const emit = defineEmits<{ close: [] }>();

const studio = useStudioStore();

const code = ref('');
const failed = ref(false);
/** Why the last attempt failed, in words; a wrong code is the most common case. */
const failure = ref('');
const working = ref(false);

const valid = computed(() => /^\d{6}$/.test(code.value.replace(/\s/g, '')));

async function start(): Promise<void> {
  failed.value = false;
  await studio.startPairing();
}

async function confirm(): Promise<void> {
  if (!valid.value || working.value) return;
  working.value = true;
  const done = await studio.finishPairing(code.value.replace(/\s/g, ''));
  working.value = false;
  if (done) {
    emit('close');
    return;
  }
  failure.value = failureMessage(lastError.value?.code);
  failed.value = true;
}

function failureMessage(code: string | undefined): string {
  if (code === 'NOT_FOUND') return t('pairing.noPairing');
  if (code === 'PERMISSION_DENIED') return t('pairing.tooMany');
  return t('pairing.failed');
}

onMounted(() => {
  if (!studio.pairingWord) void start();
});
</script>

<template>
  <ModalDialog :title="t('pairing.title')" @close="emit('close')">
    <ol class="steps">
      <li>{{ t('pairing.step1') }}</li>
      <li>
        {{ t('pairing.step2') }}
        <strong v-if="studio.pairingWord" class="word">{{ studio.pairingWord }}</strong>
      </li>
      <li>{{ t('pairing.step3') }}</li>
    </ol>
    <form class="row" @submit.prevent="confirm">
      <label class="visually-hidden" for="pair-code">{{ t('pairing.code') }}</label>
      <input
        id="pair-code"
        v-model="code"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="7"
        :placeholder="t('pairing.codePlaceholder')"
      />
      <button type="submit" class="primary" :disabled="!valid || working">
        {{ t('pairing.confirm') }}
      </button>
      <button type="button" @click="start">{{ t('pairing.newCode') }}</button>
    </form>
    <p v-if="failed" class="small problem" role="alert">{{ failure }}</p>
    <p class="small muted">{{ t('pairing.warning') }}</p>
    <p class="small muted">{{ t('pairing.onceNote') }}</p>
  </ModalDialog>
</template>

<style scoped>
.steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-left: 20px;
}

.word {
  display: inline-block;
  margin-left: 4px;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--attention-soft);
  color: var(--attention);
  letter-spacing: 0.04em;
}

#pair-code {
  width: 120px;
  font-size: 18px;
  letter-spacing: 0.15em;
  font-variant-numeric: tabular-nums;
}

.problem {
  color: var(--danger);
}
</style>
