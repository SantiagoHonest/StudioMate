/**
 * «Importar desde SynthMate»: turns an inspected .smx package into one plan of checked steps.
 * Pure and deterministic: the same inspection and choices give the same plan. Nothing here
 * reads files or Live; the host gives the facts and approves nothing by itself.
 *
 * Where things land: the song goes to the Arrangement from bar 1, every layer aligned as in
 * SynthMate's Línea (stems all start at the same point); sections become locators, and
 * optionally Session scenes with each MIDI part cut by section.
 */
import type { LibraryMatch } from '@studiomate/contracts';
import type { SmxInspection, SmxLayer } from '@studiomate/synthmate';
import type { PlanStepInput } from './plans.js';

/** Fidelidad sonora, edición musical o híbrida (Prompt 07 §6). */
export type ImportMode = 'sound' | 'editing' | 'hybrid';
export type LayerRepresentation = 'audio' | 'midi' | 'both' | 'skip';

export interface ImportChoices {
  mode: ImportMode;
  /** Per layer id; layers left out take the mode's default. */
  layers?: Record<string, LayerRepresentation> | undefined;
  /** Sections as locators in the Arrangement. */
  locators?: boolean | undefined;
  /** Sections as Session scenes with each MIDI part cut by section. */
  sectionScenes?: boolean | undefined;
  /** SynthMate's whole mix on one muted track, to compare. */
  mixReference?: boolean | undefined;
}

export interface ImportLiveFacts {
  trackCount: number;
  sceneCount: number;
  trackLimit: number | null;
  sceneLimit: number | null;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
  /** Bars (1-based) where the set already has a locator. */
  locatorBars: number[];
}

/** Where the importer put the files Live will reference: one folder, flat names. */
export interface ImportFolder {
  importId: string;
  /** Package path → file name in the import folder. */
  files: Record<string, string>;
}

export type Fidelity = 'exact' | 'exact-after-step' | 'approximate' | 'reference' | 'none';

export interface ImportLayerRow {
  id: string;
  label: string;
  engine: string;
  representation: LayerRepresentation;
  options: LayerRepresentation[];
  fidelity: Fidelity;
  /** What the person should know: why it is approximate, what to do by hand. */
  notes: string[];
  tracks: number;
  instrument: string | null;
}

export interface ImportPlan {
  goal: string;
  steps: PlanStepInput[];
  facts: {
    kind: 'synthmate-import';
    project: string;
    mode: ImportMode;
    layers: ImportLayerRow[];
    tracksNeeded: number;
    tracksAvailable: number | null;
    overLimit: boolean;
    strategies: string[];
    manualSteps: string[];
    notes: string[];
  };
}

/** Steps an import plan may hold: an import is many small, checked steps. */
export const MAX_IMPORT_STEPS = 160;

const COLORS: Record<string, string> = {
  'surge-xt': '#5fb4ff',
  synthmate: '#b48cff',
  drums: '#ff9f43',
  audio: '#3ddc97',
  unknown: '#c8c8c8',
};

export function representationOptions(layer: SmxLayer): LayerRepresentation[] {
  const options: LayerRepresentation[] = [];
  if (layer.stem) options.push('audio');
  if (layer.midi && layer.midi.notes.length > 0) options.push('midi');
  if (options.length === 2) options.push('both');
  options.push('skip');
  return options;
}

/** The mode's choice for a layer, among what the layer actually has. */
export function defaultRepresentation(layer: SmxLayer, mode: ImportMode): LayerRepresentation {
  const options = representationOptions(layer);
  const has = (rep: LayerRepresentation) => options.includes(rep);
  if (!has('audio') && !has('midi')) return 'skip';
  if (mode === 'sound') return has('audio') ? 'audio' : 'midi';
  if (mode === 'editing') return has('midi') ? 'midi' : 'audio';
  // Hybrid, as SynthMate's own export: what Live can play with the same sound stays MIDI
  // (Surge XT with its state, drums); SynthMate's synth does not exist in Live, so it is audio.
  const playableInLive =
    (layer.engine === 'surge-xt' && layer.surge?.state != null) || layer.engine === 'drums';
  if (playableInLive && has('midi')) return 'midi';
  return has('audio') ? 'audio' : 'midi';
}

function describeLayer(
  layer: SmxLayer,
  representation: LayerRepresentation,
  instrument: LibraryMatch | null,
): Pick<ImportLayerRow, 'fidelity' | 'notes'> {
  const notes: string[] = [];
  if (!layer.declared)
    notes.push('SynthMate no declara esta capa en el paquete: solo llega su audio.');
  if (representation === 'skip') return { fidelity: 'none', notes };
  let audio: Fidelity = 'exact';
  if (layer.sound.stemSound === 'frozen-stale') {
    audio = 'reference';
    notes.push('Su audio es un congelado de antes de los últimos cambios.');
  } else if (layer.sound.stemSound === 'synthmate-instead') {
    audio = 'approximate';
    notes.push('Su audio suena con el sintetizador de SynthMate, no con Surge XT.');
  }
  let midi: Fidelity = 'approximate';
  if (layer.engine === 'surge-xt' && layer.surge?.state) {
    midi = 'exact-after-step';
    notes.push(
      'Para el sonido exacto: carga Surge XT en la pista y abre su estado .fxp (paso manual).',
    );
  } else if (layer.engine === 'drums') {
    notes.push(
      instrument
        ? `Suena con ${instrument.name}, no con la batería de SynthMate.`
        : 'Necesita una batería de Live: no se encontró ninguna.',
    );
  } else if (representation !== 'audio') {
    notes.push(
      layer.sfz
        ? 'El sinte de SynthMate no existe en Live: elige un instrumento (su SFZ queda en la carpeta, para sfizz).'
        : 'El sinte de SynthMate no existe en Live: elige un instrumento de Live.',
    );
  }
  if (layer.liveModes.length > 0 && representation !== 'audio') {
    midi = 'approximate';
    const names = layer.liveModes.map((mode) => (mode === 'ghost' ? 'Fantasma' : 'arpegiador'));
    notes.push(`El MIDI es lo escrito: el ${names.join(' y el ')} solo existe en SynthMate.`);
  }
  if (representation === 'audio') return { fidelity: audio, notes };
  if (representation === 'midi') return { fidelity: midi, notes };
  notes.push('La pista MIDI queda silenciada: suena el audio. Cambia cuál suena desde Live.');
  return { fidelity: audio, notes };
}

const beatsPerBarOf = (inspection: SmxInspection) =>
  inspection.beatsPerBar * (4 / inspection.denominator);

export function planImport(
  inspection: SmxInspection,
  choices: ImportChoices,
  live: ImportLiveFacts,
  folder: ImportFolder,
  instruments: Partial<Record<string, LibraryMatch>> = {},
): ImportPlan {
  const barBeats = beatsPerBarOf(inspection);
  const steps: PlanStepInput[] = [];
  const manualSteps: string[] = [];
  const notes: string[] = [];
  const rows: ImportLayerRow[] = [];

  if (Math.abs(live.tempo - inspection.tempo) > 0.001) {
    steps.push({ id: 'tempo', operation: 'set_tempo', args: { tempo: inspection.tempo } });
  }
  if (
    live.timeSignature.numerator !== inspection.beatsPerBar ||
    live.timeSignature.denominator !== inspection.denominator
  ) {
    steps.push({
      id: 'meter',
      operation: 'set_time_signature',
      args: { numerator: inspection.beatsPerBar, denominator: inspection.denominator },
    });
  }

  const midiTracks: { layer: SmxLayer; stepId: string }[] = [];
  let tracksNeeded = 0;
  for (const [index, layer] of inspection.layers.entries()) {
    const options = representationOptions(layer);
    const wanted = choices.layers?.[layer.id];
    const representation =
      wanted && options.includes(wanted) ? wanted : defaultRepresentation(layer, choices.mode);
    const instrument =
      representation === 'midi' || representation === 'both'
        ? (instruments[layer.id] ?? null)
        : null;
    const tracks = representation === 'both' ? 2 : representation === 'skip' ? 0 : 1;
    tracksNeeded += tracks;
    rows.push({
      id: layer.id,
      label: layer.label,
      engine: layer.engine,
      representation,
      options,
      tracks,
      instrument: instrument?.name ?? null,
      ...describeLayer(layer, representation, instrument),
    });
    const n = String(index + 1);
    const color = COLORS[layer.engine] ?? '#c8c8c8';
    if (representation === 'midi' || representation === 'both') {
      const id = `m${n}`;
      midiTracks.push({ layer, stepId: id });
      steps.push({ id, operation: 'create_midi_track', args: { name: layer.label } });
      if (instrument) {
        steps.push({
          id: `${id}-inst`,
          operation: 'load_instrument',
          args: {
            trackId: { $ref: `${id}.trackId` },
            category: instrument.category,
            path: instrument.path,
            itemName: instrument.name,
          },
        });
      }
      const midi = layer.midi;
      if (midi) {
        steps.push({
          id: `${id}-clip`,
          operation: 'import_midi_clip',
          args: {
            trackId: { $ref: `${id}.trackId` },
            startBar: 1,
            lengthBars: Math.max(inspection.lengthBars, Math.ceil(midi.endBeats / barBeats - 1e-6)),
            notes: midi.notes.map((note) => ({
              pitch: note.pitch,
              start: round(note.start),
              duration: round(note.duration),
              velocity: note.velocity,
            })),
            name: layer.label,
          },
        });
      }
      steps.push({
        id: `${id}-color`,
        operation: 'set_track_color',
        args: { trackId: { $ref: `${id}.trackId` }, color },
      });
      if (representation === 'both' || layer.muted) {
        steps.push({
          id: `${id}-mute`,
          operation: 'set_track_mute',
          args: { trackId: { $ref: `${id}.trackId` }, muted: true },
        });
      }
      if (layer.engine === 'surge-xt' && layer.surge?.state) {
        const fxp = folder.files[layer.surge.state];
        manualSteps.push(
          `«${layer.label}»: arrastra Surge XT (Plug-ins › VST3) a su pista y, en Surge, «Open Patch…» › ${fxp ?? layer.surge.state}.`,
        );
      }
    }
    if ((representation === 'audio' || representation === 'both') && layer.stem) {
      const id = `a${n}`;
      const file = folder.files[layer.stem.path];
      steps.push({
        id,
        operation: 'create_audio_track',
        args: { name: representation === 'both' ? `${layer.label} · audio` : layer.label },
      });
      if (file) {
        steps.push({
          id: `${id}-clip`,
          operation: 'import_audio_clip',
          args: {
            trackId: { $ref: `${id}.trackId` },
            importId: folder.importId,
            file,
            startBar: 1,
            lengthBeats: round((layer.stem.seconds * inspection.tempo) / 60),
            name: layer.label,
          },
        });
      }
      steps.push({
        id: `${id}-color`,
        operation: 'set_track_color',
        args: { trackId: { $ref: `${id}.trackId` }, color },
      });
      if (layer.muted) {
        steps.push({
          id: `${id}-mute`,
          operation: 'set_track_mute',
          args: { trackId: { $ref: `${id}.trackId` }, muted: true },
        });
      }
    }
  }

  if (choices.mixReference && inspection.mixReference) {
    tracksNeeded++;
    const file = folder.files[inspection.mixReference.path];
    steps.push({ id: 'mix', operation: 'create_audio_track', args: { name: 'Mezcla SynthMate' } });
    if (file) {
      steps.push({
        id: 'mix-clip',
        operation: 'import_audio_clip',
        args: {
          trackId: { $ref: 'mix.trackId' },
          importId: folder.importId,
          file,
          startBar: 1,
          lengthBeats: round((inspection.mixReference.seconds * inspection.tempo) / 60),
          name: 'Mezcla SynthMate',
        },
      });
    }
    steps.push({
      id: 'mix-mute',
      operation: 'set_track_mute',
      args: { trackId: { $ref: 'mix.trackId' }, muted: true },
    });
  }

  if (choices.locators !== false) {
    for (const [index, section] of inspection.sections.entries()) {
      if (live.locatorBars.includes(section.startBar)) continue;
      steps.push({
        id: `loc${String(index + 1)}`,
        operation: 'add_locator',
        args: { bar: section.startBar, name: section.name },
      });
    }
  }

  if (choices.sectionScenes) addSectionScenes(inspection, live, midiTracks, steps, notes);

  const tracksAvailable =
    live.trackLimit === null ? null : Math.max(0, live.trackLimit - live.trackCount);
  const overLimit = tracksAvailable !== null && tracksNeeded > tracksAvailable;
  const strategies = overLimit ? strategiesFor(rows, tracksNeeded, tracksAvailable, live) : [];
  if (rows.some((row) => row.representation === 'audio' || row.representation === 'both')) {
    notes.push(
      'El audio entra sin Warp, con su tempo original: si cambias el tempo en Live, activa Warp en esos clips.',
      'Los archivos quedan en la carpeta de la importación: guarda el set con «Archivo › Reunir todo y guardar» para copiarlos al proyecto.',
    );
  }
  notes.push(
    'Nada existente se borra ni se sobrescribe: las pistas nuevas van al final y cada clip entra donde su pista está vacía.',
  );

  return {
    goal: `Importar «${inspection.project.name}» desde SynthMate`,
    steps,
    facts: {
      kind: 'synthmate-import',
      project: inspection.project.name,
      mode: choices.mode,
      layers: rows,
      tracksNeeded,
      tracksAvailable,
      overLimit,
      strategies,
      manualSteps,
      notes,
    },
  };
}

/** Session scenes named after the sections, with each MIDI part cut to its section. */
function addSectionScenes(
  inspection: SmxInspection,
  live: ImportLiveFacts,
  midiTracks: { layer: SmxLayer; stepId: string }[],
  steps: PlanStepInput[],
  notes: string[],
) {
  const barBeats = beatsPerBarOf(inspection);
  const room =
    live.sceneLimit === null
      ? inspection.sections.length
      : Math.max(0, live.sceneLimit - live.sceneCount);
  const sections = inspection.sections.slice(0, room);
  if (sections.length < inspection.sections.length) {
    notes.push(
      `Live admite ${String(live.sceneLimit)} escenas: solo entran ${String(sections.length)} secciones como escenas.`,
    );
  }
  for (const [index, section] of sections.entries()) {
    const sceneId = `s${String(index + 1)}`;
    steps.push({ id: sceneId, operation: 'create_scene', args: { name: section.name } });
    const from = (section.startBar - 1) * barBeats;
    const to = from + section.bars * barBeats;
    for (const { layer, stepId } of midiTracks) {
      const part = (layer.midi?.notes ?? [])
        .filter((note) => note.start >= from - 1e-6 && note.start < to - 1e-6)
        .map((note) => ({
          pitch: note.pitch,
          start: round(note.start - from),
          duration: round(Math.min(note.duration, to - note.start)),
          velocity: note.velocity,
        }));
      if (part.length === 0) continue;
      if (part.length > 256) {
        notes.push(
          `«${layer.label}» en «${section.name}» tiene más de 256 notas: esa escena queda sin ese clip.`,
        );
        continue;
      }
      const clipId = `${sceneId}-${stepId}`;
      steps.push({
        id: clipId,
        operation: 'create_empty_midi_clip',
        args: {
          trackId: { $ref: `${stepId}.trackId` },
          slotIndex: { $ref: `${sceneId}.sceneIndex` },
          lengthBars: Math.min(64, section.bars),
          name: section.name,
        },
      });
      steps.push({
        id: `${clipId}-n`,
        operation: 'add_notes_to_clip',
        args: {
          trackId: { $ref: `${stepId}.trackId` },
          slotIndex: { $ref: `${sceneId}.sceneIndex` },
          notes: part,
        },
      });
    }
  }
}

/** Concrete ways to fit a project in fewer tracks (Live Lite: 8), largest saving first. */
function strategiesFor(
  rows: ImportLayerRow[],
  needed: number,
  available: number,
  live: ImportLiveFacts,
): string[] {
  const over = needed - available;
  const out: string[] = [];
  const doubles = rows.filter((row) => row.representation === 'both').length;
  if (doubles > 0)
    out.push(`Usa una sola representación por capa: ${String(doubles)} pista(s) menos.`);
  out.push(
    `Deja fuera ${String(over)} capa(s): sus archivos quedan en la carpeta de la importación.`,
  );
  out.push(
    'Importa la «Mezcla SynthMate» como una sola pista y solo las capas que vayas a editar.',
  );
  out.push('Importa por partes: ahora unas capas y el resto en otro set.');
  if (live.trackCount > 0)
    out.push(`El set ya tiene ${String(live.trackCount)} pista(s): un set vacío deja más sitio.`);
  return out;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;
