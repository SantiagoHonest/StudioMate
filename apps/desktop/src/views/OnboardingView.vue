<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { t } from '../i18n';
import { useChatStore } from '../stores/chat';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import { useUiStore } from '../stores/ui';
import type { Profile } from '../types';

/**
 * First steps without the README: connect Ableton, choose the AI, choose how much StudioMate
 * may do, pair only if changes are wanted, and ask a first question. It can be left and
 * resumed; each step reads what already exists.
 */
const emit = defineEmits<{ pair: [] }>();

const studio = useStudioStore();
const chat = useChatStore();
const permissions = usePermissionsStore();
const ui = useUiStore();

type Step = 'welcome' | 'ableton' | 'ai' | 'autonomy' | 'pairing' | 'first';
const STEPS: Step[] = ['welcome', 'ableton', 'ai', 'autonomy', 'pairing', 'first'];
const FIRST_QUESTION = () => t('onboarding.firstQuestion');

const step = ref<Step>('welcome');
const checking = ref(false);
const installing = ref(false);
const aiChoice = ref<'ollama' | 'api' | 'mcp' | 'later'>('ollama');

const index = computed(() => STEPS.indexOf(step.value));
const script = computed(() => studio.script);
const liveOk = computed(() => studio.status.target !== null && studio.status.connected);
const wantsChanges = computed(() => permissions.profile !== 'observer');
const ollamaModels = computed(() => chat.models.ollama ?? []);

function go(next: Step): void {
  step.value = next;
}

async function check(target: 'ableton' | 'simulator'): Promise<void> {
  checking.value = true;
  await studio.connect(target);
  await studio.refreshScript();
  checking.value = false;
}

async function installReadOnly(): Promise<void> {
  installing.value = true;
  await studio.scriptAction('scriptInstall', { withWrites: false });
  installing.value = false;
}

async function checkOllama(): Promise<void> {
  checking.value = true;
  await chat.loadModels('ollama');
  checking.value = false;
}

async function chooseProfile(profile: Profile): Promise<void> {
  await permissions.setProfile(profile);
  await studio.refreshStatus();
}

function afterAutonomy(): void {
  go(wantsChanges.value && studio.isLive ? 'pairing' : 'first');
}

function afterAi(): void {
  if (aiChoice.value === 'api') ui.openSettings('ai');
  go('autonomy');
}

async function finish(ask: boolean): Promise<void> {
  ui.finishOnboarding();
  if (ask && studio.status.connected && chat.model) await chat.send(FIRST_QUESTION(), null);
}

onMounted(async () => {
  await Promise.all([studio.refreshScript(), chat.loadSettings(), permissions.refresh()]);
  void chat.loadModels('ollama');
});
</script>

<template>
  <main class="onboarding">
    <div class="panel">
      <p class="progress small muted" aria-live="polite">
        {{ t('onboarding.progress', { n: index + 1, total: STEPS.length }) }}
      </p>

      <section v-if="step === 'welcome'" class="stack">
        <h1>{{ t('onboarding.welcomeTitle') }}</h1>
        <p>{{ t('onboarding.welcomeText') }}</p>
        <ul class="promises small">
          <li>{{ t('onboarding.promise1') }}</li>
          <li>{{ t('onboarding.promise2') }}</li>
          <li>{{ t('onboarding.promise3') }}</li>
        </ul>
        <div class="row">
          <button type="button" class="primary" @click="go('ableton')">
            {{ t('onboarding.start') }}
          </button>
          <button type="button" class="quiet" @click="finish(false)">
            {{ t('onboarding.skip') }}
          </button>
        </div>
      </section>

      <section v-else-if="step === 'ableton'" class="stack">
        <h1>{{ t('onboarding.abletonTitle') }}</h1>
        <ul class="checks">
          <li :class="script?.abletonApps.length ? 'ok' : 'todo'">
            {{
              script?.abletonApps.length
                ? t('onboarding.abletonFound', { name: script.abletonApps[0]?.name ?? '' })
                : t('onboarding.abletonMissing')
            }}
          </li>
          <li :class="script && script.state !== 'absent' ? 'ok' : 'todo'">
            {{
              script && script.state !== 'absent'
                ? t('onboarding.scriptInstalled')
                : t('onboarding.scriptMissing')
            }}
            <button
              v-if="script?.state === 'absent'"
              type="button"
              class="small"
              :disabled="installing"
              @click="installReadOnly"
            >
              {{ t('onboarding.installScript') }}
            </button>
          </li>
          <li :class="liveOk && !studio.status.simulated ? 'ok' : 'todo'">
            {{
              liveOk && !studio.status.simulated
                ? t('onboarding.liveAnswers')
                : t('onboarding.liveSilent')
            }}
          </li>
        </ul>
        <ol class="how small">
          <li>{{ t('ableton.how1') }}</li>
          <li>{{ t('ableton.how2') }}</li>
          <li>{{ t('ableton.how3') }}</li>
        </ol>
        <div class="row">
          <button type="button" class="primary" :disabled="checking" @click="check('ableton')">
            {{ checking ? t('onboarding.checking') : t('onboarding.checkLive') }}
          </button>
          <button type="button" :disabled="checking" @click="check('simulator')">
            {{ t('onboarding.trySimulator') }}
          </button>
        </div>
        <p v-if="studio.status.simulated" class="small warn">{{ t('notices.simulator') }}</p>
        <div class="row nav">
          <button type="button" class="quiet" @click="go('welcome')">
            {{ t('onboarding.back') }}
          </button>
          <button type="button" :disabled="!liveOk" @click="go('ai')">
            {{ t('onboarding.next') }}
          </button>
        </div>
      </section>

      <section v-else-if="step === 'ai'" class="stack">
        <h1>{{ t('onboarding.aiTitle') }}</h1>
        <fieldset class="choices">
          <label
            v-for="choice in ['ollama', 'api', 'mcp', 'later'] as const"
            :key="choice"
            class="choice"
          >
            <input v-model="aiChoice" type="radio" name="ai" :value="choice" />
            <span>
              <strong>{{ t(`onboarding.ai_${choice}`) }}</strong>
              <span class="small muted">{{ t(`onboarding.ai_${choice}Hint`) }}</span>
            </span>
          </label>
        </fieldset>
        <div v-if="aiChoice === 'ollama'" class="row">
          <button type="button" :disabled="checking" @click="checkOllama">
            {{ t('ai.test') }}
          </button>
          <span v-if="ollamaModels.length" class="small ok">{{
            t('ai.modelsFound', { n: ollamaModels.length })
          }}</span>
          <span v-else-if="chat.modelError.ollama" class="small warn">{{
            t('errors.ollama')
          }}</span>
        </div>
        <p v-if="aiChoice === 'mcp'" class="small muted">{{ t('onboarding.mcpNote') }}</p>
        <div class="row nav">
          <button type="button" class="quiet" @click="go('ableton')">
            {{ t('onboarding.back') }}
          </button>
          <button type="button" class="primary" @click="afterAi">{{ t('onboarding.next') }}</button>
        </div>
      </section>

      <section v-else-if="step === 'autonomy'" class="stack">
        <h1>{{ t('onboarding.autonomyTitle') }}</h1>
        <p class="small muted">{{ t('onboarding.autonomyText') }}</p>
        <fieldset class="choices">
          <label
            v-for="profile in ['observer', 'assisted', 'creative'] as const"
            :key="profile"
            class="choice"
          >
            <input
              type="radio"
              name="profile"
              :checked="permissions.profile === profile"
              :disabled="profile === 'creative' && studio.isLive"
              @change="chooseProfile(profile)"
            />
            <span>
              <strong
                >{{ t(`profiles.${profile}`)
                }}<template v-if="profile === 'observer'">
                  · {{ t('onboarding.recommended') }}</template
                ></strong
              >
              <span class="small muted">{{ t(`profiles.${profile}Hint`) }}</span>
            </span>
          </label>
        </fieldset>
        <div class="row nav">
          <button type="button" class="quiet" @click="go('ai')">{{ t('onboarding.back') }}</button>
          <button type="button" class="primary" @click="afterAutonomy">
            {{ t('onboarding.next') }}
          </button>
        </div>
      </section>

      <section v-else-if="step === 'pairing'" class="stack">
        <h1>{{ t('onboarding.pairingTitle') }}</h1>
        <p>{{ t('onboarding.pairingText') }}</p>
        <p v-if="!script?.withWrites" class="small warn">{{ t('pairing.needsWrites') }}</p>
        <p v-if="studio.status.paired" class="small ok">{{ t('pairing.paired') }}</p>
        <div class="row">
          <button
            v-if="!studio.status.paired && script?.withWrites"
            type="button"
            class="primary"
            @click="emit('pair')"
          >
            {{ t('pairing.start') }}
          </button>
        </div>
        <div class="row nav">
          <button type="button" class="quiet" @click="go('autonomy')">
            {{ t('onboarding.back') }}
          </button>
          <button type="button" @click="go('first')">
            {{ studio.status.paired ? t('onboarding.next') : t('onboarding.later') }}
          </button>
        </div>
      </section>

      <section v-else class="stack">
        <h1>{{ t('onboarding.firstTitle') }}</h1>
        <p>{{ t('onboarding.firstText') }}</p>
        <div class="row">
          <button
            type="button"
            class="primary"
            :disabled="!studio.status.connected || !chat.model"
            @click="finish(true)"
          >
            {{ FIRST_QUESTION() }}
          </button>
          <button type="button" class="quiet" @click="finish(false)">
            {{ t('onboarding.enter') }}
          </button>
        </div>
        <p v-if="!chat.model" class="small muted">{{ t('onboarding.noModel') }}</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.onboarding {
  display: grid;
  place-items: center;
  height: 100%;
  padding: var(--space-4);
  overflow-y: auto;
}

.panel {
  display: grid;
  gap: var(--space-4);
  width: min(560px, 100%);
  padding: var(--space-6);
  border: 1px solid var(--line);
  border-radius: var(--radius-l);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.promises,
.how {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 18px;
}

.checks {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.checks li {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-wrap: wrap;
}

.checks li::before {
  content: '○';
  color: var(--muted);
}

.checks li.ok::before {
  content: '✓';
  color: var(--ok);
}

.choices {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.choice {
  display: flex;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--raised);
  cursor: pointer;
}

.choice span {
  display: grid;
  gap: 2px;
}

.choice input {
  min-height: auto;
  margin-top: 3px;
}

.nav {
  justify-content: space-between;
  padding-top: var(--space-2);
  border-top: 1px solid var(--line);
}

.ok {
  color: var(--ok);
}

.warn {
  color: var(--attention);
}

@media (max-width: 520px) {
  .panel {
    padding: var(--space-4);
  }
}
</style>
