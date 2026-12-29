import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { t } from '../i18n';
import type {
  ImportMode,
  ImportPlanFacts,
  ImportPreview,
  LayerRepresentation,
  MidiSource,
  PackageCandidate,
  SmxSummary,
} from '../types';
import { request } from './request';
import { useUiStore } from './ui';

interface Choices {
  mode: ImportMode;
  layers: Record<string, LayerRepresentation>;
  midiSources: Record<string, MidiSource>;
  locators: boolean;
  sectionScenes: boolean;
  mixReference: boolean;
}

/** «Importar desde SynthMate»: choose a package, see what would happen, then propose it. */
export const useSynthmateStore = defineStore('synthmate', () => {
  const ui = useUiStore();

  const open = ref(false);
  const candidates = ref<PackageCandidate[]>([]);
  const path = ref<string | null>(null);
  const summary = ref<SmxSummary | null>(null);
  const plan = ref<ImportPlanFacts | null>(null);
  const busy = ref(false);
  const choices = reactive<Choices>(freshChoices());

  const canImport = computed(() => plan.value !== null && !plan.value.overLimit && !busy.value);

  function freshChoices(): Choices {
    return {
      mode: 'hybrid',
      layers: {},
      midiSources: {},
      locators: true,
      sectionScenes: false,
      mixReference: false,
    };
  }

  async function openDialog(): Promise<void> {
    open.value = true;
    await refreshCandidates();
  }

  function close(): void {
    open.value = false;
    reset();
  }

  function reset(): void {
    path.value = null;
    summary.value = null;
    plan.value = null;
    Object.assign(choices, freshChoices());
  }

  async function refreshCandidates(): Promise<void> {
    candidates.value = (await request<PackageCandidate[]>('smxCandidates')) ?? [];
  }

  /** A package chosen from the list or dropped on the window. */
  async function choose(next: string): Promise<void> {
    if (!next.toLowerCase().endsWith('.smx')) {
      ui.notify(t('import.onlySmx'));
      return;
    }
    reset();
    path.value = next;
    await preview();
  }

  async function preview(): Promise<void> {
    if (!path.value) return;
    busy.value = true;
    const result = await request<ImportPreview>('smxPreview', {
      path: path.value,
      choices: { ...choices },
    });
    busy.value = false;
    if (!result) {
      path.value = null;
      return;
    }
    summary.value = result.inspection;
    plan.value = result.plan;
  }

  async function setMode(mode: ImportMode): Promise<void> {
    choices.mode = mode;
    choices.layers = {};
    choices.midiSources = {};
    await preview();
  }

  async function setLayer(id: string, representation: LayerRepresentation): Promise<void> {
    choices.layers = { ...choices.layers, [id]: representation };
    await preview();
  }

  async function setMidiSource(id: string, source: MidiSource): Promise<void> {
    choices.midiSources = { ...choices.midiSources, [id]: source };
    await preview();
  }

  async function setOption(key: 'locators' | 'sectionScenes' | 'mixReference', value: boolean) {
    choices[key] = value;
    await preview();
  }

  /** Copies the files and proposes the plan; the person approves it in the chat. */
  async function startImport(): Promise<boolean> {
    if (!path.value || !canImport.value) return false;
    busy.value = true;
    const result = await request<{ planId: string; folder: string }>('smxImport', {
      path: path.value,
      choices: { ...choices },
    });
    busy.value = false;
    if (!result) return false;
    ui.notify(t('import.proposed'));
    close();
    return true;
  }

  return {
    open,
    candidates,
    path,
    summary,
    plan,
    busy,
    choices,
    canImport,
    openDialog,
    close,
    reset,
    refreshCandidates,
    choose,
    setMode,
    setLayer,
    setMidiSource,
    setOption,
    startImport,
  };
});
