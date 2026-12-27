<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { useStudioStore } from '../stores/studio';
import StateLabel from './StateLabel.vue';

const store = useStudioStore();

const code = ref('');

const paired = computed(() => store.status.canWrite === true);
const validCode = computed(() => /^\d{6}$/.test(code.value));

async function confirm(): Promise<void> {
  if (await store.finishPairing(code.value)) code.value = '';
}
</script>

<template>
  <section class="card" aria-labelledby="pairing-title">
    <h2 id="pairing-title">{{ t('pairing.title') }}</h2>
    <StateLabel
      :tone="paired ? 'ok' : 'neutral'"
      :text="paired ? t('pairing.paired') : t('pairing.notPaired')"
    />
    <template v-if="!paired">
      <p v-if="!store.pairingWord">
        <button type="button" class="primary" @click="store.startPairing()">
          {{ t('pairing.start') }}
        </button>
      </p>
      <form v-else class="pairing" @submit.prevent="confirm">
        <p>{{ t('pairing.explain') }}</p>
        <p class="word" :aria-label="t('pairing.word')">{{ store.pairingWord }}</p>
        <label class="row">
          {{ t('pairing.code') }}
          <input
            v-model="code"
            inputmode="numeric"
            autocomplete="off"
            maxlength="6"
            pattern="\d{6}"
            required
          />
        </label>
        <p class="row">
          <button type="submit" class="primary" :disabled="!validCode">
            {{ t('pairing.confirm') }}
          </button>
        </p>
        <p class="muted">{{ t('pairing.warning') }}</p>
      </form>
    </template>
    <p class="muted">{{ t('pairing.onceNote') }}</p>
  </section>
</template>

<style scoped>
.word {
  font-family: 'Iowan Old Style', Georgia, serif;
  font-size: 1.6rem;
  letter-spacing: 0.12em;
  margin: 0.3rem 0;
}
</style>
