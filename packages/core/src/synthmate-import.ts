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
import type { LayerMidi, SmxInspection, SmxLayer } from '@studiomate/synthmate';
import type { PlanStepInput } from './plans.js';

/** Fidelidad sonora, edición musical o híbrida (Prompt 07 §6). */
export type ImportMode = 'sound' | 'editing' | 'hybrid';
export type LayerRepresentation = 'audio' | 'midi' | 'both' | 'skip';
/** Which MIDI goes to Live: as it sounds (arpeggiator and Fantasma applied) or as written. */
export type MidiSource = 'performed' | 'written';

export interface ImportChoices {
  mode: ImportMode;
  /** Per layer id; layers left out take the mode's default. */
  layers?: Record<string, LayerRepresentation> | undefined;
  /** Per layer id; by default the performed MIDI when the package has it. */
  midiSources?: Record<string, MidiSource> | undefined;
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
  midiSource: MidiSource | null;
  midiSources: MidiSource[];
  /** What arrives as it is, what arrives approximated and what does not transfer. */
  kept: string[];
  approximate: string[];
  lost: string[];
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

const hasNotes = (midi: LayerMidi | null): midi is LayerMidi =>
  midi !== null && midi.notes.length > 0;

/** The MIDI versions a layer has: performed first (it is what the stem sounds like). */
export function midiSourceOptions(layer: SmxLayer): MidiSource[] {
  const options: MidiSource[] = [];
  if (hasNotes(layer.performedMidi)) options.push('performed');
  if (hasNotes(layer.midi)) options.push('written');
  return options;
}

export function chosenMidi(layer: SmxLayer, source: MidiSource | null): LayerMidi | null {
  if (source === 'performed') return layer.performedMidi;
  if (source === 'written') return layer.midi;
  return null;
}

export function representationOptions(layer: SmxLayer): LayerRepresentation[] {
  const options: LayerRepresentation[] = [];
  if (layer.stem) options.push('audio');
  if (midiSourceOptions(layer).length > 0) options.push('midi');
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

interface LayerContext {
  layer: SmxLayer;
  representation: LayerRepresentation;
  midiSource: MidiSource | null;
  instrument: LibraryMatch | null;
  inspection: SmxInspection;
}

const LIVE_MODE_NAMES: Record<string, string> = { arpeggiator: 'arpegiador', ghost: 'Fantasma' };
const modeNames = (layer: SmxLayer) =>
  layer.liveModes.map((mode) => LIVE_MODE_NAMES[mode] ?? mode).join(' y ');

/** How faithful the layer arrives, what to know, and what is kept, approximated or lost. */
function describeLayer(
  context: LayerContext,
): Pick<ImportLayerRow, 'fidelity' | 'notes' | 'kept' | 'approximate' | 'lost'> {
  const { layer, representation } = context;
  const notes: string[] = [];
  const kept: string[] = [];
  const approximate: string[] = [];
  const lost: string[] = [];
  if (!layer.declared)
    notes.push('SynthMate no declara esta capa en el paquete: solo llega su audio.');
  if (representation === 'skip') {
    lost.push('Toda la capa (queda en la carpeta de la importación)');
    return { fidelity: 'none', notes, kept, approximate, lost };
  }
  const audio = describeAudio(context, notes, kept, approximate, lost);
  const midi = describeMidi(context, notes, kept, approximate, lost);
  if (layer.mix?.color) kept.push('Color');
  if (representation === 'audio') {
    lost.push('Notas editables (llega solo el audio)');
    return { fidelity: audio, notes, kept, approximate, lost };
  }
  if (representation === 'midi') return { fidelity: midi, notes, kept, approximate, lost };
  notes.push('La pista MIDI queda silenciada: suena el audio. Cambia cuál suena desde Live.');
  return { fidelity: audio, notes, kept, approximate, lost };
}

function describeAudio(
  { layer, representation, inspection }: LayerContext,
  notes: string[],
  kept: string[],
  approximate: string[],
  lost: string[],
): Fidelity {
  if (representation !== 'audio' && representation !== 'both') return 'none';
  kept.push('Alineación: todas las capas desde el compás 1');
  let fidelity: Fidelity = 'exact';
  if (layer.sound.stemSound === 'frozen-stale') {
    fidelity = 'reference';
    notes.push('Su audio es un congelado de antes de los últimos cambios.');
    approximate.push('Sonido: congelado anterior a los últimos cambios');
  } else if (layer.sound.stemSound === 'synthmate-instead') {
    fidelity = 'approximate';
    notes.push('Su audio suena con el sintetizador de SynthMate, no con Surge XT.');
    approximate.push('Sonido: el sinte de SynthMate en lugar de Surge XT');
  } else {
    kept.push('Sonido tal como suena en SynthMate (audio)');
  }
  if (inspection.stemsIncludeMix) {
    kept.push('Volumen, curvas y panorama de SynthMate (ya están en el audio)');
  }
  if (layer.liveModes.length > 0) kept.push(`${modeNames(layer)} (ya suenan en el audio)`);
  lost.push('Tempo flexible: el audio entra sin Warp');
  return fidelity;
}

function describeMidi(
  { layer, representation, midiSource, instrument, inspection }: LayerContext,
  notes: string[],
  kept: string[],
  approximate: string[],
  lost: string[],
): Fidelity {
  if (representation !== 'midi' && representation !== 'both') return 'none';
  let fidelity: Fidelity = 'approximate';
  if (representation === 'midi') kept.push('Alineación: todas las capas desde el compás 1');
  if (midiSource === 'performed') {
    kept.push('Notas tal como suenan (MIDI interpretado)');
    if (layer.liveModes.length > 0) {
      notes.push(
        `Este MIDI ya incluye el ${modeNames(layer)}: no añadas otro en Live ni lo vuelvas a pasar por SynthMate, o se aplicaría dos veces.`,
      );
    }
  } else {
    kept.push('Notas tal como se escribieron');
    if (layer.liveModes.length > 0) {
      notes.push(`El MIDI es lo escrito: el ${modeNames(layer)} solo existe en SynthMate.`);
      lost.push(`${modeNames(layer)}: no están en el MIDI escrito`);
    }
  }
  if (layer.engine === 'surge-xt' && layer.surge?.state) {
    fidelity = 'exact-after-step';
    notes.push(
      'Para el sonido exacto: carga Surge XT en la pista y abre su estado .fxp (paso manual).',
    );
    approximate.push('Efectos de SynthMate después de Surge XT, si los usa: no viajan en el .fxp');
  } else if (layer.engine === 'drums') {
    const name = instrument?.name;
    notes.push(
      name
        ? `Suena con ${name}, no con la batería de SynthMate.`
        : 'Necesita una batería de Live: no se encontró ninguna.',
    );
    approximate.push(
      name ? `Sonido: ${name} (notas General MIDI)` : 'Sonido: falta una batería de Live',
    );
  } else {
    notes.push(
      layer.sfz
        ? 'El sinte de SynthMate no existe en Live: elige un instrumento (su SFZ queda en la carpeta, para sfizz).'
        : 'El sinte de SynthMate no existe en Live: elige un instrumento de Live.',
    );
    approximate.push(
      instrument ? `Sonido: ${instrument.name} de Live` : 'Sonido: falta un instrumento de Live',
    );
  }
  if (midiSource === 'written' && layer.liveModes.length > 0) fidelity = 'approximate';
  if (layer.mix && (layer.mix.gainDb !== null || layer.mix.pan !== null)) {
    kept.push('Volumen inicial y panorama del fader');
  } else {
    lost.push('Volumen y panorama: el paquete no los trae en dB');
  }
  if (inspection.hasAutomation) lost.push('Curvas de volumen y automatización de SynthMate');
  return fidelity;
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

  const midiTracks: { layer: SmxLayer; stepId: string; midi: LayerMidi | null }[] = [];
  let tracksNeeded = 0;
  for (const [index, layer] of inspection.layers.entries()) {
    const options = representationOptions(layer);
    const wanted = choices.layers?.[layer.id];
    const representation =
      wanted && options.includes(wanted) ? wanted : defaultRepresentation(layer, choices.mode);
    const usesMidi = representation === 'midi' || representation === 'both';
    const midiSources = midiSourceOptions(layer);
    const wantedSource = choices.midiSources?.[layer.id];
    const midiSource = usesMidi
      ? wantedSource && midiSources.includes(wantedSource)
        ? wantedSource
        : (midiSources[0] ?? null)
      : null;
    const instrument = usesMidi ? (instruments[layer.id] ?? null) : null;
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
      midiSource,
      midiSources,
      ...describeLayer({ layer, representation, midiSource, instrument, inspection }),
    });
    const n = String(index + 1);
    const color = layer.mix?.color ?? COLORS[layer.engine] ?? '#c8c8c8';
    if (usesMidi) {
      const id = `m${n}`;
      const midi = chosenMidi(layer, midiSource);
      midiTracks.push({ layer, stepId: id, midi });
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
      // MIDI carries no mix: the fader's gain and pan go on the track.
      steps.push(...faderSteps(id, layer));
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
      // A stem already carries its gain and pan: applying them again would count them twice.
      if (!inspection.stemsIncludeMix) steps.push(...faderSteps(id, layer));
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
  if (inspection.meterKind === 'compound') {
    notes.push(
      `Compás compuesto ${String(inspection.beatsPerBar)}/${String(inspection.denominator)}: Live cuenta ${String(barBeats)} negras por compás y el tempo sigue en negras (${String(inspection.tempo)} BPM).`,
    );
  }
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
  midiTracks: { layer: SmxLayer; stepId: string; midi: LayerMidi | null }[],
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
    for (const { layer, stepId, midi } of midiTracks) {
      const part = (midi?.notes ?? [])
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

/** The layer's gain (dB, Live's −70…+6) and pan (−1…1 → −50…50) as track steps. */
function faderSteps(id: string, layer: SmxLayer): PlanStepInput[] {
  const steps: PlanStepInput[] = [];
  if (!layer.mix) return steps;
  const trackId = { $ref: `${id}.trackId` };
  const { gainDb, pan } = layer.mix;
  if (gainDb !== null) {
    const db = round(Math.min(6, Math.max(-70, gainDb)));
    steps.push({ id: `${id}-gain`, operation: 'set_track_volume', args: { trackId, db } });
  }
  const livePan = pan === null ? 0 : Math.round(Math.min(1, Math.max(-1, pan)) * 50);
  if (livePan !== 0) {
    steps.push({ id: `${id}-pan`, operation: 'set_track_pan', args: { trackId, pan: livePan } });
  }
  return steps;
}
