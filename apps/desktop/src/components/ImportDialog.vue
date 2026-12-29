<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { onDroppedFiles } from '../host';
import { t } from '../i18n';
import { useSynthmateStore } from '../stores/synthmate';
import type {
  ImportLayerRow,
  ImportMode,
  LayerRepresentation,
  MidiSource,
  SmxLayerSummary,
} from '../types';
import ModalDialog from './ModalDialog.vue';

const importer = useSynthmateStore();

const MODES: ImportMode[] = ['hybrid', 'sound', 'editing'];

const summary = computed(() => importer.summary);
const plan = computed(() => importer.plan);
const layerOf = computed(
  () => new Map((summary.value?.layers ?? []).map((layer) => [layer.id, layer])),
);
const budget = computed(() => {
  if (!plan.value) return '';
  const { tracksNeeded, tracksAvailable } = plan.value;
  return tracksAvailable === null
    ? t('import.tracksNoLimit', { n: tracksNeeded })
    : t('import.tracks', { n: tracksNeeded, available: tracksAvailable });
});
const facts = computed(() => {
  const s = summary.value;
  if (!s) return [];
  return [
    t('import.tempo', { n: s.tempo }),
    s.meterKind === 'compound'
      ? t('import.meterCompound', { meter: `${String(s.beatsPerBar)}/${String(s.denominator)}` })
      : `${String(s.beatsPerBar)}/${String(s.denominator)}`,
    t('import.bars', { n: s.lengthBars }),
    t('import.sections', { n: s.sections.length }),
    t('import.size', { n: Math.round(s.bytes / 1024 / 1024) }),
  ];
});
const dependencies = computed(() =>
  (summary.value?.dependencies ?? []).filter((dep) => dep.name !== 'Ableton Live'),
);

let stopDrop: () => void = () => undefined;

function contentOf(layer: SmxLayerSummary | undefined): string {
  if (!layer) return '';
  const parts: string[] = [];
  if (layer.performedMidi) parts.push(t('import.performedNotes', { n: layer.performedMidi.notes }));
  if (layer.midi) parts.push(t('import.midiNotes', { n: layer.midi.notes }));
  if (layer.stem) parts.push(t('import.audioSeconds', { n: Math.round(layer.stem.seconds) }));
  if (layer.surge?.state) parts.push(t('import.surgeState'));
  if (layer.sfz) parts.push('SFZ');
  return parts.join(' · ');
}

function engineLabel(engine: string): string {
  return t(`import.engine_${engine}`);
}

function onRepresentation(id: string, event: Event): void {
  void importer.setLayer(id, (event.target as HTMLSelectElement).value as LayerRepresentation);
}

function onMidiSource(id: string, event: Event): void {
  void importer.setMidiSource(id, (event.target as HTMLSelectElement).value as MidiSource);
}

/** The MIDI choice only matters when the layer goes as MIDI and has both versions. */
function choosesMidi(row: ImportLayerRow): boolean {
  return row.midiSource !== null && row.midiSources.length > 1;
}

function hasTransfer(row: ImportLayerRow): boolean {
  return row.kept.length + row.approximate.length + row.lost.length > 0;
}

function onOption(key: 'locators' | 'sectionScenes' | 'mixReference', event: Event): void {
  void importer.setOption(key, (event.target as HTMLInputElement).checked);
}

function sizeOf(bytes: number): string {
  return t('import.size', { n: Math.max(1, Math.round(bytes / 1024 / 1024)) });
}

onMounted(() => {
  stopDrop = onDroppedFiles((paths) => {
    const first = paths.find((path) => path.toLowerCase().endsWith('.smx'));
    if (first) void importer.choose(first);
  });
});

onBeforeUnmount(() => {
  stopDrop();
});
</script>

<template>
  <ModalDialog :title="t('import.title')" wide @close="importer.close()">
    <section v-if="!summary" class="pick">
      <div class="drop" role="note">
        <strong>{{ t('import.drop') }}</strong>
        <span class="small muted">{{ t('import.dropHint') }}</span>
      </div>
      <h3 class="small">{{ t('import.found') }}</h3>
      <p v-if="importer.candidates.length === 0" class="small muted">{{ t('import.none') }}</p>
      <ul v-else class="candidates">
        <li v-for="candidate in importer.candidates" :key="candidate.path">
          <button
            type="button"
            class="quiet"
            :disabled="importer.busy"
            @click="importer.choose(candidate.path)"
          >
            <span>{{ candidate.name }}</span>
            <span class="small muted">{{ sizeOf(candidate.bytes) }}</span>
          </button>
        </li>
      </ul>
      <p v-if="importer.busy" class="small muted" role="status">{{ t('import.reading') }}</p>
    </section>

    <section v-else-if="plan" class="review">
      <header class="project">
        <h3>{{ summary.project.name }}</h3>
        <p class="small muted">{{ facts.join(' · ') }}</p>
        <p class="small muted">{{ summary.app }} · {{ summary.fileName }}</p>
      </header>

      <fieldset class="modes">
        <legend class="small">{{ t('import.mode') }}</legend>
        <label
          v-for="mode in MODES"
          :key="mode"
          class="mode"
          :class="{ on: importer.choices.mode === mode }"
        >
          <input
            type="radio"
            name="mode"
            :checked="importer.choices.mode === mode"
            :disabled="importer.busy"
            @change="importer.setMode(mode)"
          />
          <span>
            <strong>{{ t(`import.mode_${mode}`) }}</strong>
            <span class="small muted">{{ t(`import.mode_${mode}Hint`) }}</span>
          </span>
        </label>
      </fieldset>

      <table class="layers">
        <thead>
          <tr>
            <th>{{ t('import.layer') }}</th>
            <th>{{ t('import.content') }}</th>
            <th>{{ t('import.as') }}</th>
            <th>{{ t('import.fidelity') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in plan.layers" :key="row.id">
            <td>
              <strong>{{ row.label }}</strong>
              <span class="small muted block">{{ engineLabel(row.engine) }}</span>
            </td>
            <td class="small">{{ contentOf(layerOf.get(row.id)) }}</td>
            <td>
              <select
                :value="row.representation"
                :disabled="importer.busy"
                :aria-label="t('import.asFor', { layer: row.label })"
                @change="onRepresentation(row.id, $event)"
              >
                <option v-for="option in row.options" :key="option" :value="option">
                  {{ t(`import.rep_${option}`) }}
                </option>
              </select>
              <select
                v-if="choosesMidi(row)"
                class="midi-source"
                :value="row.midiSource"
                :disabled="importer.busy"
                :aria-label="t('import.midiFrom', { layer: row.label })"
                @change="onMidiSource(row.id, $event)"
              >
                <option v-for="source in row.midiSources" :key="source" :value="source">
                  {{ t(`import.midiSource_${source}`) }}
                </option>
              </select>
            </td>
            <td>
              <span class="pill" :class="`fidelity-${row.fidelity}`">{{
                t(`import.fidelity_${row.fidelity}`)
              }}</span>
              <ul v-if="row.notes.length" class="notes small muted">
                <li v-for="note in row.notes" :key="note">{{ note }}</li>
              </ul>
              <details v-if="hasTransfer(row)" class="transfer small">
                <summary>{{ t('import.transfer') }}</summary>
                <dl>
                  <template v-if="row.kept.length">
                    <dt>{{ t('import.kept') }}</dt>
                    <dd v-for="item in row.kept" :key="item">{{ item }}</dd>
                  </template>
                  <template v-if="row.approximate.length">
                    <dt>{{ t('import.approximate') }}</dt>
                    <dd v-for="item in row.approximate" :key="item">{{ item }}</dd>
                  </template>
                  <template v-if="row.lost.length">
                    <dt>{{ t('import.lost') }}</dt>
                    <dd v-for="item in row.lost" :key="item">{{ item }}</dd>
                  </template>
                </dl>
              </details>
            </td>
          </tr>
        </tbody>
      </table>

      <p class="small" :class="{ attention: plan.overLimit }" role="status">{{ budget }}</p>
      <div v-if="plan.overLimit" class="notice attention">
        <strong class="small">{{ t('import.overLimit') }}</strong>
        <ul class="small">
          <li v-for="strategy in plan.strategies" :key="strategy">{{ strategy }}</li>
        </ul>
      </div>

      <div class="options">
        <label class="small">
          <input
            type="checkbox"
            :checked="importer.choices.locators"
            :disabled="importer.busy"
            @change="onOption('locators', $event)"
          />
          {{ t('import.locators') }}
        </label>
        <label class="small">
          <input
            type="checkbox"
            :checked="importer.choices.sectionScenes"
            :disabled="importer.busy"
            @change="onOption('sectionScenes', $event)"
          />
          {{ t('import.sectionScenes') }}
        </label>
        <label v-if="summary.mixReference" class="small">
          <input
            type="checkbox"
            :checked="importer.choices.mixReference"
            :disabled="importer.busy"
            @change="onOption('mixReference', $event)"
          />
          {{ t('import.mixReference') }}
        </label>
      </div>

      <div v-if="plan.manualSteps.length || dependencies.length" class="notice">
        <strong class="small">{{ t('import.manual') }}</strong>
        <ul class="small">
          <li v-for="step in plan.manualSteps" :key="step">{{ step }}</li>
          <li v-for="dep in dependencies" :key="dep.name">
            {{ dep.name }} {{ dep.version }}: {{ dep.why }}
          </li>
        </ul>
      </div>

      <details
        v-if="summary.caveats.length || summary.warnings.length || plan.notes.length"
        class="small"
      >
        <summary>{{ t('import.details') }}</summary>
        <ul>
          <li v-for="note in plan.notes" :key="note">{{ note }}</li>
          <li v-for="caveat in summary.caveats" :key="caveat">SynthMate: {{ caveat }}</li>
          <li v-for="warning in summary.warnings" :key="warning" class="attention">
            {{ warning }}
          </li>
        </ul>
      </details>

      <footer class="actions">
        <button type="button" class="quiet" :disabled="importer.busy" @click="importer.reset()">
          {{ t('import.other') }}
        </button>
        <span class="small muted">{{ t('import.nothingYet') }}</span>
        <button
          type="button"
          class="primary"
          :disabled="!importer.canImport"
          @click="importer.startImport()"
        >
          {{ importer.busy ? t('import.working') : t('import.prepare', { n: plan.steps ?? 0 }) }}
        </button>
      </footer>
    </section>
  </ModalDialog>
</template>

<style scoped>
.drop {
  display: grid;
  gap: 0.25rem;
  padding: 1.5rem;
  border: 1px dashed var(--line-strong, #bbb);
  border-radius: 12px;
  text-align: center;
}
.candidates {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.25rem;
}
.candidates button {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  text-align: left;
}
.review {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.9rem;
}
.project h3 {
  margin: 0;
}
.project p {
  margin: 0.15rem 0 0;
}
.modes {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0; /* a fieldset is as wide as its content otherwise */
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
  gap: 0.5rem;
}
.mode {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  padding: 0.6rem;
  border: 1px solid var(--line, #ddd);
  border-radius: 10px;
  cursor: pointer;
}
.mode.on {
  border-color: var(--accent, #c76b2b);
}
.mode span {
  display: grid;
  gap: 0.15rem;
}
.layers {
  width: 100%;
  border-collapse: collapse;
}
.layers th,
.layers td {
  text-align: left;
  vertical-align: top;
  padding: 0.45rem 0.4rem;
  border-bottom: 1px solid var(--line, #e5e5e5);
}
.block {
  display: block;
}
.notes {
  margin: 0.3rem 0 0;
  padding-left: 1rem;
}
.fidelity-exact {
  background: color-mix(in srgb, #3ddc97 25%, transparent);
}
.fidelity-exact-after-step {
  background: color-mix(in srgb, #5fb4ff 25%, transparent);
}
.fidelity-approximate,
.fidelity-reference {
  background: color-mix(in srgb, #ff9f43 25%, transparent);
}
.options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
}
.notice {
  padding: 0.6rem 0.8rem;
  border-radius: 10px;
  background: var(--surface-2, #f4efe6);
}
.notice ul {
  margin: 0.3rem 0 0;
  padding-left: 1.1rem;
}
.midi-source {
  margin-top: 0.35rem;
  display: block;
  max-width: 100%;
}
.transfer {
  margin-top: 0.35rem;
}
.transfer dl {
  margin: 0.25rem 0 0;
}
.transfer dt {
  font-weight: 600;
  margin-top: 0.25rem;
}
.transfer dd {
  margin: 0 0 0 0.75rem;
}
.actions {
  /* Always visible: the review scrolls under it. */
  position: sticky;
  bottom: calc(-1 * var(--space-4));
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin: 0 calc(-1 * var(--space-4)) calc(-1 * var(--space-4));
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.actions .muted {
  flex: 1;
  text-align: right;
}
@media (max-width: 640px) {
  .actions {
    flex-wrap: wrap;
  }
  .actions .muted {
    flex-basis: 100%;
    order: -1;
    text-align: left;
  }
  .layers thead {
    display: none;
  }
  .layers tr {
    display: grid;
    gap: 0.25rem;
    padding: 0.4rem 0;
  }
  .layers td {
    border: 0;
    padding: 0;
  }
}
</style>
