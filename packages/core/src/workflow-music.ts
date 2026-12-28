import {
  LIMITS,
  StudioMateError,
  type HumanizeWorkflow,
  type InstrumentTrackWorkflow,
  type OrganizeWorkflow,
  type ProgressionWorkflow,
  type RhythmWorkflow,
  type SceneVariationWorkflow,
  type TrackDetails,
  type VariationsWorkflow,
} from '@studiomate/contracts';
import {
  closeVoicing,
  createBeat,
  humanize,
  numeralsToChords,
  openVoicing,
  parseChord,
  parseKey,
  progressionFor,
  removeOverlaps,
  roundTime,
  swing,
  thin,
  variations,
  voiceLead,
  type Chord,
  type Note,
} from '@studiomate/music';
import type { StepRef, PlanStepInput } from './plans.js';
import type { WorkflowContext } from './workflow-reader.js';

/** What a plan workflow hands back: the plan, and facts the model may repeat. */
export interface WorkflowPlan {
  goal: string;
  steps: PlanStepInput[];
  /** Plain facts for the reply and the card (chords used, pattern, kept instrument…). */
  facts: Record<string, unknown>;
}

type TrackTarget = { trackId: string | StepRef; slotIndex: number | StepRef };

interface Destination extends TrackTarget {
  steps: PlanStepInput[];
  trackName: string;
  keptInstrument: string | null;
}

/**
 * The clip's home: a free scene of an existing MIDI track, or scene 1 of a new one. A native
 * instrument is loaded only on a track without one; an existing instrument is never replaced.
 */
async function destination(
  context: WorkflowContext,
  wanted: {
    track?: string | undefined;
    newTrack?: string | undefined;
    instrument?: string | undefined;
  },
  fallbackInstrument?: string,
): Promise<Destination> {
  const steps: PlanStepInput[] = [];
  if (wanted.newTrack !== undefined) {
    steps.push({ id: 'track', operation: 'create_midi_track', args: { name: wanted.newTrack } });
    const trackId = { $ref: 'track.trackId' };
    const query = wanted.instrument ?? fallbackInstrument;
    if (query !== undefined) {
      const found = await context.findInstrument(query).catch((error: unknown) => {
        if (wanted.instrument === undefined && error instanceof StudioMateError) return null; // optional default
        throw error;
      });
      if (found) steps.push(loadStep(trackId, found));
    }
    return { steps, trackId, slotIndex: 0, trackName: wanted.newTrack, keptInstrument: null };
  }
  const track = await context.findTrack(wanted.track ?? '');
  requireMidi(track);
  const [slotIndex = 0] = await context.freeSlots(track, 1);
  const hasInstrument = track.instruments.length > 0;
  if (wanted.instrument !== undefined && !hasInstrument) {
    steps.push(loadStep(track.id, await context.findInstrument(wanted.instrument)));
  }
  return {
    steps,
    trackId: track.id,
    slotIndex,
    trackName: track.name,
    keptInstrument:
      wanted.instrument !== undefined && hasInstrument ? (track.instruments[0] ?? null) : null,
  };
}

function loadStep(
  trackId: string | StepRef,
  item: { category: string; path: number[]; name: string },
): PlanStepInput {
  return {
    id: 'instrument',
    operation: 'load_instrument',
    args: { trackId, category: item.category, path: item.path, itemName: item.name },
  };
}

function requireMidi(track: TrackDetails): void {
  if (track.type !== 'midi')
    throw new StudioMateError('INVALID_ARGUMENTS', `"${track.name}" is not a MIDI track`);
}

/** Notes as add_notes_to_clip takes them, checked against the per-change limit. */
function noteArgs(
  notes: Note[],
): { pitch: number; start: number; duration: number; velocity: number }[] {
  if (notes.length === 0) throw new StudioMateError('INVALID_ARGUMENTS', 'The result has no notes');
  if (notes.length > LIMITS.notesPerChange) {
    throw new StudioMateError(
      'LIMIT_EXCEEDED',
      `${String(notes.length)} notes; one clip takes up to ${String(LIMITS.notesPerChange)} at a time. Use fewer bars or less density.`,
    );
  }
  return notes.map(({ pitch, start, duration, velocity }) => ({
    pitch,
    start,
    duration,
    velocity,
  }));
}

function clipSteps(
  prefix: string,
  { trackId, slotIndex }: TrackTarget,
  lengthBars: number,
  name: string,
  notes: Note[],
): PlanStepInput[] {
  const target = { trackId, slotIndex };
  return [
    {
      id: `${prefix}clip`,
      operation: 'create_empty_midi_clip',
      args: { ...target, lengthBars, name: name.slice(0, LIMITS.nameLength) },
    },
    {
      id: `${prefix}notes`,
      operation: 'add_notes_to_clip',
      args: { ...target, notes: noteArgs(notes) },
    },
  ];
}

const wholeBars = (lengthBeats: number, beatsPerBar: number): number => {
  const bars = lengthBeats / beatsPerBar;
  if (Math.abs(bars - Math.round(bars)) > 1e-6 || bars < 1) {
    throw new StudioMateError(
      'INVALID_ARGUMENTS',
      'The clip is not a whole number of bars: use transform_clip_copy',
    );
  }
  return Math.round(bars);
};

// --- prepare_chord_progression (E3) ---

export function progressionChords(workflow: ProgressionWorkflow): Chord[] {
  const key = parseKey(workflow.key);
  if (workflow.chords) return workflow.chords.map((symbol) => parseChord(symbol));
  if (workflow.numerals) return numeralsToChords(workflow.numerals, key);
  return progressionFor(key, workflow.mood ?? 'calm', workflow.sevenths);
}

/** The notes of a progression: voicings by the library, then a simple accompaniment rhythm. */
export function progressionNotes(
  workflow: ProgressionWorkflow,
  chords: Chord[],
  beatsPerChord: number,
): { notes: Note[]; voicings: number[][] } {
  const bassRange = { low: 38, high: 49 }; // D1–C#2
  const voices = chords.some((chord) => chord.intervals.length >= 4) ? 4 : 3;
  const voiced =
    workflow.voicing === 'voice-led'
      ? voiceLead(chords, { voices, bass: workflow.bass ? bassRange : null }).map((step) => ({
          upper: step.voices,
          bass: step.bass,
        }))
      : chords.map((chord) => {
          const upper = workflow.voicing === 'open' ? openVoicing(chord) : closeVoicing(chord);
          return {
            upper,
            bass: workflow.bass
              ? bassRange.low + (((((chord.bass ?? chord.root) - bassRange.low) % 12) + 12) % 12)
              : null,
          };
        });
  const notes: Note[] = [];
  voiced.forEach(({ upper, bass }, index) => {
    const start = index * beatsPerChord;
    if (bass !== null) notes.push({ pitch: bass, start, duration: beatsPerChord, velocity: 92 });
    notes.push(...accompaniment(upper, start, beatsPerChord, workflow.rhythm));
  });
  return { notes: removeOverlaps(notes), voicings: voiced.map(({ upper }) => upper) };
}

function accompaniment(
  upper: number[],
  start: number,
  length: number,
  rhythm: ProgressionWorkflow['rhythm'],
): Note[] {
  if (rhythm === 'block')
    return upper.map((pitch) => ({ pitch, start, duration: length, velocity: 84 }));
  const notes: Note[] = [];
  const eighths = Math.round(length / 0.5);
  for (let index = 0; index < eighths; index++) {
    const at = roundTime(start + index * 0.5);
    const strong = index % 2 === 0;
    if (rhythm === 'pulse') {
      for (const pitch of upper)
        notes.push({ pitch, start: at, duration: 0.4, velocity: strong ? 86 : 72 });
    } else {
      const pitch = upper[index % upper.length] ?? upper[0] ?? 60;
      notes.push({ pitch, start: at, duration: 0.45, velocity: strong ? 84 : 74 });
    }
  }
  return notes;
}

export async function prepareChordProgression(
  context: WorkflowContext,
  workflow: ProgressionWorkflow,
): Promise<WorkflowPlan> {
  const chords = progressionChords(workflow);
  const beatsPerBar = await context.beatsPerBar();
  const lengthBars = chords.length * workflow.barsPerChord;
  if (lengthBars > LIMITS.clipLengthBars)
    throw new StudioMateError('LIMIT_EXCEEDED', 'The progression is longer than 64 bars');
  const { notes, voicings } = progressionNotes(
    workflow,
    chords,
    workflow.barsPerChord * beatsPerBar,
  );
  const place = await destination(context, workflow);
  const names = chords.map((chord) => chord.symbol);
  const steps = [...place.steps, ...clipSteps('', place, lengthBars, names.join(' '), notes)];
  if (workflow.play)
    steps.push({
      id: 'play',
      operation: 'fire_clip',
      args: { trackId: place.trackId, slotIndex: place.slotIndex },
    });
  return {
    goal: `Progresión en ${workflow.key}: ${names.join(' ')} en ${place.trackName}`.slice(0, 200),
    steps,
    facts: {
      chords: names,
      voicings,
      key: workflow.key,
      bars: lengthBars,
      keptInstrument: place.keptInstrument,
    },
  };
}

// --- create_rhythm_pattern (E6) ---

export async function createRhythmPattern(
  context: WorkflowContext,
  workflow: RhythmWorkflow,
): Promise<WorkflowPlan> {
  if ((await context.beatsPerBar()) !== 4) {
    throw new StudioMateError('UNSUPPORTED', 'Beats are written for 4/4 for now');
  }
  const beat = createBeat({
    style: workflow.style,
    bars: workflow.bars,
    phraseBars: workflow.phraseBars,
    density: workflow.density,
    seed: workflow.seed,
  });
  const notes = workflow.swing > 0 ? swing(beat.notes, 0.25, workflow.swing) : beat.notes;
  const place = await destination(
    context,
    workflow,
    workflow.newTrack !== undefined ? 'kit' : undefined,
  );
  const name = `Beat ${workflow.style}`;
  const steps = [...place.steps, ...clipSteps('', place, workflow.bars, name, notes)];
  if (workflow.play)
    steps.push({
      id: 'play',
      operation: 'fire_clip',
      args: { trackId: place.trackId, slotIndex: place.slotIndex },
    });
  return {
    goal: `Ritmo ${workflow.style} de ${String(workflow.bars)} compases en ${place.trackName}`,
    steps,
    facts: {
      patterns: beat.patterns,
      variationBars: beat.variationBars.map((bar) => bar + 1),
      notes: notes.length,
      seed: workflow.seed,
      drumRackPads:
        'C1 kick, D1 snare, D#1 clap, F#1 closed hat, A#1 open hat, G#1 percussion, C#2 crash',
      keptInstrument: place.keptInstrument,
    },
  };
}

// --- humanize_clip (E5) ---

const HUMANIZE = {
  subtle: { timing: 0.01, velocity: 6, length: 0.05 },
  natural: { timing: 0.025, velocity: 10, length: 0.1 },
  loose: { timing: 0.05, velocity: 16, length: 0.15 },
} as const;

export async function humanizeClip(
  context: WorkflowContext,
  workflow: HumanizeWorkflow,
): Promise<WorkflowPlan> {
  const track = await context.findTrack(workflow.track);
  requireMidi(track);
  const slotIndex = workflow.scene - 1;
  const source = await context.clipNotes(track, slotIndex);
  const [target = 0] = await context.freeSlots(track, 1);
  const settings = HUMANIZE[workflow.amount];
  const beatsPerBar = await context.beatsPerBar();
  const goal = `Copia humanizada (${workflow.amount}) de la escena ${String(workflow.scene)} en ${track.name}`;
  const wholeBarsClip =
    Math.abs(source.lengthBeats / beatsPerBar - Math.round(source.lengthBeats / beatsPerBar)) <
    1e-6;
  if (source.notes.length > LIMITS.notesPerChange || !wholeBarsClip) {
    // Long or odd-length clips: Live copies the clip and the core applies the same deviations.
    return {
      goal,
      steps: [
        {
          id: 'copy',
          operation: 'transform_clip_copy',
          args: {
            trackId: track.id,
            slotIndex,
            targetSlotIndex: target,
            humanizeTiming: settings.timing,
            humanizeVelocity: settings.velocity,
            seed: workflow.seed,
          },
        },
      ],
      facts: { notes: source.notes.length, targetScene: target + 1, method: 'transform_clip_copy' },
    };
  }
  const notes = humanize(source.notes, {
    ...settings,
    seed: workflow.seed,
    keepChords: true,
    lengthBeats: source.lengthBeats,
  });
  return {
    goal,
    steps: clipSteps(
      '',
      { trackId: track.id, slotIndex: target },
      wholeBars(source.lengthBeats, beatsPerBar),
      `${clipName(track, slotIndex)} humanizado`,
      notes,
    ),
    facts: {
      notes: notes.length,
      targetScene: target + 1,
      original: `scene ${String(workflow.scene)}, unchanged`,
    },
  };
}

const clipName = (track: TrackDetails, slotIndex: number): string =>
  track.clips.find((clip) => clip.slotIndex === slotIndex)?.name.trim() || 'Clip';

// --- create_clip_variations (E4) ---

export async function createClipVariations(
  context: WorkflowContext,
  workflow: VariationsWorkflow,
): Promise<WorkflowPlan> {
  const track = await context.findTrack(workflow.track);
  requireMidi(track);
  const slotIndex = workflow.scene - 1;
  const source = await context.clipNotes(track, slotIndex);
  const beatsPerBar = await context.beatsPerBar();
  const bars = wholeBars(source.lengthBeats, beatsPerBar);
  const made = variations(source.notes, {
    kind: workflow.kind,
    count: workflow.count,
    lengthBeats: source.lengthBeats,
    beatsInBar: beatsPerBar,
    seed: workflow.seed,
    ...(workflow.key ? { key: parseKey(workflow.key) } : {}),
  });
  const base = clipName(track, slotIndex);
  const steps: PlanStepInput[] = [];
  const free =
    workflow.placement === 'same-track' ? await context.freeSlots(track, made.length) : [];
  made.forEach((variation, index) => {
    const number = String(index + 1);
    const prefix = `v${number}-`;
    let slot: number | StepRef;
    if (workflow.placement === 'new-scenes') {
      steps.push({
        id: `${prefix}scene`,
        operation: 'create_scene',
        args: { name: `${base} · ${workflow.kind} ${number}`.slice(0, 64) },
      });
      slot = { $ref: `${prefix}scene.sceneIndex` };
    } else {
      slot = free[index] ?? 0;
    }
    steps.push(
      ...clipSteps(
        prefix,
        { trackId: track.id, slotIndex: slot },
        bars,
        `${base} ${workflow.kind} ${number}`,
        variation.notes,
      ),
    );
  });
  return {
    goal: `${String(made.length)} variaciones (${workflow.kind}) de ${base} en ${track.name}`.slice(
      0,
      200,
    ),
    steps,
    facts: {
      variations: made.map((variation, index) => ({
        number: index + 1,
        description: variation.description,
        notes: variation.notes.length,
      })),
      original: `scene ${String(workflow.scene)}, unchanged`,
    },
  };
}

// --- create_scene_variation (E7) ---

export async function createSceneVariation(
  context: WorkflowContext,
  workflow: SceneVariationWorkflow,
): Promise<WorkflowPlan> {
  const slotIndex = workflow.scene - 1;
  if (slotIndex >= (await context.sceneCount()))
    throw new StudioMateError('NOT_FOUND', `There is no scene ${String(workflow.scene)}`);
  const beatsPerBar = await context.beatsPerBar();
  const tracks = await Promise.all(
    (await context.allTracks()).map((summary) => context.live.getTrack(summary.id, context.signal)),
  );
  const withClip = tracks.filter((track) =>
    track.clips.some((clip) => clip.slotIndex === slotIndex),
  );
  if (withClip.length === 0)
    throw new StudioMateError('NOT_FOUND', `Scene ${String(workflow.scene)} has no clips`);
  const steps: PlanStepInput[] = [
    {
      id: 'scene',
      operation: 'create_scene',
      args: { name: workflow.name ?? `Escena ${String(workflow.scene)} ligera` },
    },
  ];
  const target = { $ref: 'scene.sceneIndex' };
  const summary: { track: string; change: string }[] = [];
  for (const [index, track] of withClip.entries()) {
    const clip = track.clips.find((entry) => entry.slotIndex === slotIndex);
    const prefix = `t${String(index + 1)}-`;
    const midi = track.type === 'midi' && clip?.isMidi !== false;
    const bars = clip ? clip.lengthBeats / beatsPerBar : 0;
    if (midi && clip && Math.abs(bars - Math.round(bars)) < 1e-6) {
      const source = await context.clipNotes(track, slotIndex);
      const lighter = thin(source.notes, workflow.density, beatsPerBar, workflow.seed + index);
      steps.push(
        ...clipSteps(
          prefix,
          { trackId: track.id, slotIndex: target },
          Math.round(bars),
          `${clipName(track, slotIndex)} ligero`,
          lighter,
        ),
      );
      summary.push({
        track: track.name,
        change: `${String(lighter.length)} of ${String(source.notes.length)} notes`,
      });
    } else {
      steps.push({
        id: `${prefix}copy`,
        operation: 'duplicate_clip',
        args: { trackId: track.id, slotIndex, targetSlotIndex: target },
      });
      summary.push({ track: track.name, change: 'copied as is' });
    }
  }
  return {
    goal: `Variante con menos densidad de la escena ${String(workflow.scene)}`,
    steps,
    facts: { tracks: summary, original: `scene ${String(workflow.scene)}, unchanged` },
  };
}

// --- prepare_instrument_track ---

export async function prepareInstrumentTrack(
  context: WorkflowContext,
  workflow: InstrumentTrackWorkflow,
): Promise<WorkflowPlan> {
  const place = await destination(context, {
    newTrack: workflow.newTrack,
    instrument: workflow.instrument,
  });
  const steps = [...place.steps];
  if (workflow.clipBars !== undefined) {
    steps.push({
      id: 'clip',
      operation: 'create_empty_midi_clip',
      args: { trackId: place.trackId, slotIndex: 0, lengthBars: workflow.clipBars },
    });
  }
  if (workflow.arm)
    steps.push({
      id: 'arm',
      operation: 'set_track_arm',
      args: { trackId: place.trackId, armed: true },
    });
  return { goal: `Pista ${workflow.newTrack} con ${workflow.instrument}`, steps, facts: {} };
}

// --- organize_session ---

/** Roles by words in the track name or its instrument (data, compared only). */
const ROLES: [RegExp, string, string][] = [
  [/drum|kit|beat|bater|perc|kick|bombo|caja|snare|hat/i, 'drums', '#e04b4b'],
  [/bass|bajo/i, 'bass', '#3d6fe0'],
  [/pad|string|cuerda|ambient/i, 'pads', '#9b59d0'],
  [/piano|keys|tecla|rhodes|organ|órgano|organo/i, 'keys', '#e0a03d'],
  [/lead|synth|sinte|arp/i, 'synths', '#3dbfe0'],
  [/vox|voz|vocal|voice/i, 'vocals', '#e0d23d'],
  [/fx|efecto|riser|sweep/i, 'fx', '#7f8c8d'],
];

export async function organizeSession(
  context: WorkflowContext,
  workflow: OrganizeWorkflow,
): Promise<WorkflowPlan> {
  const tracks = await context.allTracks();
  const steps: PlanStepInput[] = [];
  const roles: { track: string; role: string }[] = [];
  for (const track of tracks) {
    const text = `${track.name} ${track.instruments.join(' ')}`;
    const role = ROLES.find(([pattern]) => pattern.test(text));
    if (!role) continue;
    roles.push({ track: track.name, role: role[1] });
    if (workflow.colors && track.color?.toLowerCase() !== role[2]) {
      steps.push({
        id: `color-${String(steps.length + 1)}`,
        operation: 'set_track_color',
        args: { trackId: track.id, color: role[2] },
      });
    }
  }
  if (steps.length === 0)
    throw new StudioMateError(
      'CONFLICT',
      'Nothing to organize: no track has a recognisable role or every colour is already set',
    );
  return { goal: 'Colores por función en las pistas', steps: steps.slice(0, 24), facts: { roles } };
}
