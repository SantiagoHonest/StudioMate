/**
 * One entry per change StudioMate can make. Each says, in one place: which tracks it touches
 * (for protection), what must be true before it runs, what the person sees before approving,
 * the exact change sent to the adapter, and how the result is read back from the set.
 */
import {
  OPERATIONS,
  StudioMateError,
  type AbletonAdapter,
  type ChangeRequest,
  type ChangeResult,
  type MidiNote,
  type TrackDetails,
} from '@studiomate/contracts';
import type * as z from 'zod/v4';
import type { ChangePreview } from './approvals.js';
import {
  barsToBeats,
  beatsToBars,
  humanize,
  noteName,
  quantize,
  scaleVelocity,
  toPitch,
  transpose,
  validateNotes,
} from './music.js';
import type { WriteOperation } from './policy.js';
import { IMPORT_WRITE_SPECS } from './write-specs-import.js';
import { LIVE_WRITE_SPECS } from './write-specs-live.js';

export interface WriteContext {
  adapter: AbletonAdapter;
  signal: AbortSignal;
}

export type Input<N extends WriteOperation> = z.output<(typeof OPERATIONS)[N]['input']>;

export interface WriteSpec<N extends WriteOperation> {
  /** Tracks this change modifies: a protected one blocks it. */
  tracks?: (input: Input<N>) => string[];
  /** Throws, with a clear reason, if Live would refuse the change now. */
  check?: (input: Input<N>, context: WriteContext) => Promise<void>;
  preview: (input: Input<N>, context: WriteContext) => Promise<ChangePreview[]>;
  change: (input: Input<N>, context: WriteContext) => Promise<ChangeRequest>;
  /** What the set holds after the change, read back from the adapter. */
  result: (input: Input<N>, applied: ChangeResult, context: WriteContext) => Promise<unknown>;
}

export type Specs = { [N in WriteOperation]: WriteSpec<N> };

const conflict = (message: string) => new StudioMateError('CONFLICT', message);

/** Changes that restructure the set or load devices wait until Live is stopped. */
export const NEEDS_STOPPED: readonly WriteOperation[] = [
  'set_tempo',
  'create_midi_track',
  'create_audio_track',
  'create_scene',
  'duplicate_scene',
  'load_instrument',
  'insert_effect',
  'set_time_signature',
  'add_locator',
  'import_midi_clip',
  'import_audio_clip',
];
const QUANTIZE_GRIDS = { '1/4': 1, '1/8': 0.5, '1/16': 0.25, '1/32': 0.125 } as const;
const NOTE_PAGE = 256;

// --- Reading helpers ---

const transport = ({ adapter, signal }: WriteContext) => adapter.getTransport(signal);
const track = (trackId: string, { adapter, signal }: WriteContext) =>
  adapter.getTrack(trackId, signal);

async function sceneCount({ adapter, signal }: WriteContext): Promise<number> {
  return (await adapter.getLiveSet(signal)).sceneCount;
}

function clipAt(details: TrackDetails, slotIndex: number) {
  const clip = details.clips.find((candidate) => candidate.slotIndex === slotIndex);
  if (!clip) throw new StudioMateError('NOT_FOUND', `There is no clip in scene ${slotIndex + 1}`);
  return clip;
}

async function assertEmptySlot(details: TrackDetails, slotIndex: number, context: WriteContext) {
  const scenes = await sceneCount(context);
  const used = new Set(details.clips.map((clip) => clip.slotIndex));
  if (slotIndex < scenes && !used.has(slotIndex)) return;
  const free = Array.from({ length: scenes }, (_, index) => index).filter((i) => !used.has(i));
  const listed = free.slice(0, 8).join(', ') || 'none';
  const hint = `Empty slotIndex values on this track: ${listed} (slotIndex 0 is scene 1 in Live).`;
  if (slotIndex >= scenes) {
    throw new StudioMateError('NOT_FOUND', `slotIndex ${slotIndex} is out of range. ${hint}`);
  }
  throw conflict(`slotIndex ${slotIndex} is not empty. ${hint}`);
}

function assertMidi(details: TrackDetails, what = 'This') {
  if (details.type !== 'midi') throw conflict(`${what} needs a MIDI track`);
}

async function allNotes(trackId: string, slotIndex: number, { adapter, signal }: WriteContext) {
  const notes: MidiNote[] = [];
  for (let total = Infinity; notes.length < total;) {
    const page = await adapter.getClipNotes(trackId, slotIndex, notes.length, NOTE_PAGE, signal);
    total = page.total;
    if (page.notes.length === 0) break;
    notes.push(...page.notes);
  }
  return notes;
}

async function trackLimit(context: WriteContext) {
  const { adapter, signal } = context;
  const [{ limits }, { trackCount }] = await Promise.all([
    adapter.getCapabilities(signal),
    adapter.getLiveSet(signal),
  ]);
  if (limits.maxTracks !== null && trackCount >= limits.maxTracks) {
    throw new StudioMateError(
      'LIMIT_EXCEEDED',
      `This Live edition allows ${limits.maxTracks} audio and MIDI tracks and the set has ${trackCount}`,
    );
  }
  return trackCount;
}

async function sceneLimit(context: WriteContext) {
  const { adapter, signal } = context;
  const [{ limits }, scenes] = await Promise.all([
    adapter.getCapabilities(signal),
    sceneCount(context),
  ]);
  if (limits.maxScenes !== null && scenes >= limits.maxScenes) {
    throw new StudioMateError(
      'LIMIT_EXCEEDED',
      `This Live edition allows ${limits.maxScenes} scenes`,
    );
  }
  return scenes;
}

/** The browser item at path, checked against the name the model saw. */
async function browserItem(
  category: string,
  path: number[],
  itemName: string,
  { adapter, signal }: WriteContext,
) {
  const parent = path.slice(0, -1);
  const index = path.at(-1) ?? 0;
  const page = await adapter.browseLibrary(
    { category: category as never, path: parent, offset: index, limit: 1 },
    signal,
  );
  const item = page.items[0];
  if (!item || item.name !== itemName) {
    throw conflict(`The library item at that path is not "${itemName}": search again`);
  }
  if (!item.isLoadable) throw conflict(`"${itemName}" cannot be loaded (it is a folder)`);
  return item;
}

const yesNo = (value: boolean | null | undefined) =>
  value === null || value === undefined ? null : value ? 'yes' : 'no';

function noteRange(notes: MidiNote[]): string | null {
  if (notes.length === 0) return null;
  const pitches = notes.map((note) => note.pitch);
  return `${noteName(Math.min(...pitches))}–${noteName(Math.max(...pitches))}`;
}

const playing = async (context: WriteContext) => (await transport(context)).isPlaying;

/** The transformed copy a transform_clip_copy input describes, computed deterministically. */
async function transformedNotes(input: Input<'transform_clip_copy'>, context: WriteContext) {
  const source = await allNotes(input.trackId, input.slotIndex, context);
  let notes = transpose(source, input.transpose);
  notes = scaleVelocity(notes, input.velocityFactor, input.velocityOffset);
  if (input.quantizeGrid) {
    notes = quantize(notes, QUANTIZE_GRIDS[input.quantizeGrid], input.quantizeAmount);
  }
  if (input.humanizeTiming > 0 || input.humanizeVelocity > 0) {
    notes = humanize(notes, {
      timing: input.humanizeTiming,
      velocity: input.humanizeVelocity,
      seed: input.seed,
    });
  }
  return { source, notes };
}

/** Notes as the model wrote them (names or numbers), resolved and sorted. */
const resolvedNotes = (input: Input<'add_notes_to_clip'>): MidiNote[] =>
  input.notes
    .map((note) => ({
      pitch: toPitch(note.pitch),
      start: note.start,
      duration: note.duration,
      velocity: note.velocity,
      muted: false,
    }))
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);

const targetOf = (input: { trackId: string; targetTrackId?: string | undefined }) =>
  input.targetTrackId ?? input.trackId;

// --- The specs ---

export const WRITE_SPECS: Specs = {
  ...LIVE_WRITE_SPECS,
  ...IMPORT_WRITE_SPECS,
  set_tempo: {
    preview: async ({ tempo }, context) => [
      { field: 'tempo', before: (await transport(context)).tempo, after: tempo },
    ],
    change: ({ tempo }) => Promise.resolve({ kind: 'set_tempo', tempo }),
    result: (_input, _applied, context) => transport(context),
  },

  start_playback: {
    preview: async (_input, context) => [
      { field: 'playing', before: yesNo(await playing(context)), after: 'yes' },
    ],
    change: () => Promise.resolve({ kind: 'transport', action: 'play' }),
    result: (_input, _applied, context) => transport(context),
  },

  stop_playback: {
    preview: async (_input, context) => [
      { field: 'playing', before: yesNo(await playing(context)), after: 'no' },
    ],
    change: () => Promise.resolve({ kind: 'transport', action: 'stop' }),
    result: (_input, _applied, context) => transport(context),
  },

  fire_clip: {
    check: async ({ trackId, slotIndex }, context) => {
      clipAt(await track(trackId, context), slotIndex);
    },
    preview: async ({ trackId, slotIndex }, context) => {
      const details = await track(trackId, context);
      const clip = clipAt(details, slotIndex);
      return [
        { field: 'track', before: details.name, after: details.name },
        { field: 'scene', before: slotIndex + 1, after: slotIndex + 1 },
        { field: 'clip', before: clip.name || null, after: 'launched' },
      ];
    },
    change: ({ trackId, slotIndex }) => Promise.resolve({ kind: 'fire_clip', trackId, slotIndex }),
    result: (_input, _applied, context) => transport(context),
  },

  fire_scene: {
    check: async ({ sceneIndex }, context) => {
      if (sceneIndex >= (await sceneCount(context))) {
        throw new StudioMateError('NOT_FOUND', `There is no scene ${sceneIndex + 1}`);
      }
    },
    preview: ({ sceneIndex }) =>
      Promise.resolve([{ field: 'scene', before: sceneIndex + 1, after: 'launched' }]),
    change: ({ sceneIndex }) => Promise.resolve({ kind: 'fire_scene', sceneIndex }),
    result: (_input, _applied, context) => transport(context),
  },

  set_song_loop: {
    preview: async ({ enabled, startBar, lengthBars }, context) => {
      const { loop, timeSignature } = await transport(context);
      const before = loop
        ? `${loop.enabled ? 'on' : 'off'}, bar ${beatsToBars(loop.startBeats, timeSignature) + 1}, ` +
          `${beatsToBars(loop.lengthBeats, timeSignature)} bars`
        : null;
      return [
        {
          field: 'loop',
          before,
          after: `${enabled ? 'on' : 'off'}, bar ${startBar}, ${lengthBars} bars`,
        },
      ];
    },
    change: async ({ enabled, startBar, lengthBars }, context) => {
      const { timeSignature } = await transport(context);
      return {
        kind: 'set_song_loop',
        enabled,
        startBeats: barsToBeats(startBar - 1, timeSignature),
        lengthBeats: barsToBeats(lengthBars, timeSignature),
      };
    },
    result: (_input, _applied, context) => transport(context),
  },

  create_midi_track: createTrackSpec('midi'),
  create_audio_track: createTrackSpec('audio'),

  rename_track: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, name }, context) => [
      { field: 'trackName', before: (await track(trackId, context)).name, after: name },
    ],
    change: ({ trackId, name }) => Promise.resolve({ kind: 'rename_track', trackId, name }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_track_color: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, color }, context) => [
      { field: 'color', before: (await track(trackId, context)).color ?? null, after: color },
    ],
    change: ({ trackId, color }) =>
      Promise.resolve({ kind: 'set_track_color', trackId, color: color.toLowerCase() }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  select_track: {
    preview: async ({ trackId }, context) => {
      const { adapter, signal } = context;
      const selected = (await adapter.selectedTrackId?.(signal)) ?? null;
      const before = selected ? (await track(selected, context).catch(() => null))?.name : null;
      return [
        {
          field: 'selectedTrack',
          before: before ?? null,
          after: (await track(trackId, context)).name,
        },
      ];
    },
    change: ({ trackId }) => Promise.resolve({ kind: 'select_track', trackId }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_track_arm: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId }, context) => {
      if ((await track(trackId, context)).arm === null)
        throw conflict('This track cannot be armed');
    },
    preview: async ({ trackId, armed }, context) => [
      { field: 'armed', before: yesNo((await track(trackId, context)).arm), after: yesNo(armed) },
    ],
    change: ({ trackId, armed }) =>
      Promise.resolve({ kind: 'set_track_switch', trackId, property: 'arm', value: armed }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  create_scene: {
    check: async (_input, context) => {
      await sceneLimit(context);
    },
    preview: async ({ name }, context) => {
      const scenes = await sceneCount(context);
      return [
        { field: 'sceneCount', before: scenes, after: scenes + 1 },
        { field: 'sceneName', before: null, after: name ?? null },
      ];
    },
    change: ({ name }) => Promise.resolve({ kind: 'create_scene', name }),
    result: async (_input, applied, { adapter, signal }) => ({
      ...(await adapter.getLiveSet(signal)),
      sceneIndex: applied.sceneIndex,
    }),
  },

  duplicate_scene: {
    check: async ({ sceneIndex }, context) => {
      const scenes = await sceneLimit(context);
      if (sceneIndex >= scenes)
        throw new StudioMateError('NOT_FOUND', `There is no scene ${sceneIndex + 1}`);
    },
    preview: async ({ sceneIndex }, context) => {
      const scenes = await sceneCount(context);
      return [
        { field: 'scene', before: sceneIndex + 1, after: `copy as scene ${sceneIndex + 2}` },
        { field: 'sceneCount', before: scenes, after: scenes + 1 },
      ];
    },
    change: ({ sceneIndex }) => Promise.resolve({ kind: 'duplicate_scene', sceneIndex }),
    result: async (_input, _applied, { adapter, signal }) => adapter.getLiveSet(signal),
  },

  create_empty_midi_clip: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, slotIndex }, context) => {
      const details = await track(trackId, context);
      assertMidi(details, 'A MIDI clip');
      await assertEmptySlot(details, slotIndex, context);
    },
    preview: async ({ trackId, slotIndex, lengthBars }, context) => {
      const [details, { timeSignature }] = await Promise.all([
        track(trackId, context),
        transport(context),
      ]);
      return [
        { field: 'track', before: details.name, after: details.name },
        { field: 'scene', before: 'empty', after: slotIndex + 1 },
        { field: 'lengthBars', before: null, after: lengthBars },
        { field: 'lengthBeats', before: null, after: barsToBeats(lengthBars, timeSignature) },
      ];
    },
    change: async ({ trackId, slotIndex, lengthBars, name }, context) => ({
      kind: 'create_midi_clip',
      trackId,
      slotIndex,
      lengthBeats: barsToBeats(lengthBars, (await transport(context)).timeSignature),
      name,
    }),
    result: async ({ trackId, slotIndex, lengthBars }, _applied, context) => ({
      ...clipAt(await track(trackId, context), slotIndex),
      lengthBars,
    }),
  },

  duplicate_clip: {
    tracks: (input) => [targetOf(input)],
    check: async (input, context) => {
      const source = await track(input.trackId, context);
      clipAt(source, input.slotIndex);
      const target = await track(targetOf(input), context);
      if (target.type !== source.type) throw conflict('The copy needs a track of the same type');
      await assertEmptySlot(target, input.targetSlotIndex, context);
    },
    preview: async (input, context) => {
      const source = await track(input.trackId, context);
      const target = await track(targetOf(input), context);
      return [
        { field: 'clip', before: clipAt(source, input.slotIndex).name || null, after: 'copied' },
        { field: 'from', before: `${source.name}, scene ${input.slotIndex + 1}`, after: null },
        {
          field: 'to',
          before: 'empty',
          after: `${target.name}, scene ${input.targetSlotIndex + 1}`,
        },
      ];
    },
    change: (input) =>
      Promise.resolve({
        kind: 'duplicate_clip',
        trackId: input.trackId,
        slotIndex: input.slotIndex,
        targetTrackId: targetOf(input),
        targetSlotIndex: input.targetSlotIndex,
      }),
    result: async (input, _applied, context) =>
      clipAt(await track(targetOf(input), context), input.targetSlotIndex),
  },

  add_notes_to_clip: {
    tracks: ({ trackId }) => [trackId],
    check: async (input, context) => {
      const details = await track(input.trackId, context);
      assertMidi(details, 'Writing notes');
      const clip = clipAt(details, input.slotIndex);
      const existing = await context.adapter.getClipNotes(
        input.trackId,
        input.slotIndex,
        0,
        1,
        context.signal,
      );
      if (existing.total > 0) {
        throw conflict(
          'That clip already has notes; existing material is never edited. Use transform_clip_copy',
        );
      }
      validateNotes(resolvedNotes(input), clip.lengthBeats);
    },
    preview: async (input, context) => {
      const details = await track(input.trackId, context);
      const notes = resolvedNotes(input);
      return [
        { field: 'track', before: details.name, after: details.name },
        { field: 'scene', before: input.slotIndex + 1, after: input.slotIndex + 1 },
        { field: 'noteCount', before: 0, after: notes.length },
        { field: 'noteRange', before: null, after: noteRange(notes) },
      ];
    },
    change: (input) =>
      Promise.resolve({
        kind: 'add_notes',
        trackId: input.trackId,
        slotIndex: input.slotIndex,
        notes: resolvedNotes(input),
      }),
    result: async ({ trackId, slotIndex }, _applied, context) => {
      const notes = await allNotes(trackId, slotIndex, context);
      return { noteCount: notes.length, noteRange: noteRange(notes) };
    },
  },

  transform_clip_copy: {
    tracks: (input) => [targetOf(input)],
    check: async (input, context) => {
      const source = await track(input.trackId, context);
      assertMidi(source, 'Transforming notes');
      clipAt(source, input.slotIndex);
      const target = await track(targetOf(input), context);
      assertMidi(target, 'The copy');
      await assertEmptySlot(target, input.targetSlotIndex, context);
      await transformedNotes(input, context); // fails here if a note would leave the range
    },
    preview: async (input, context) => {
      const target = await track(targetOf(input), context);
      const { source, notes } = await transformedNotes(input, context);
      const changes = [
        input.transpose ? `transpose ${input.transpose > 0 ? '+' : ''}${input.transpose}` : null,
        input.velocityFactor !== 1 || input.velocityOffset ? 'velocity' : null,
        input.quantizeGrid ? `quantize ${input.quantizeGrid}` : null,
        input.humanizeTiming || input.humanizeVelocity ? 'humanize' : null,
      ].filter(Boolean);
      return [
        { field: 'transform', before: null, after: changes.join(', ') || 'plain copy' },
        { field: 'noteRange', before: noteRange(source), after: noteRange(notes) },
        { field: 'noteCount', before: source.length, after: notes.length },
        {
          field: 'to',
          before: 'empty',
          after: `${target.name}, scene ${input.targetSlotIndex + 1}`,
        },
        { field: 'original', before: 'unchanged', after: 'unchanged' },
      ];
    },
    change: async (input, context) => {
      const { source, notes } = await transformedNotes(input, context);
      const details = await track(input.trackId, context);
      const clip = clipAt(details, input.slotIndex);
      return {
        kind: 'write_clip_copy',
        trackId: input.trackId,
        slotIndex: input.slotIndex,
        targetTrackId: targetOf(input),
        targetSlotIndex: input.targetSlotIndex,
        notes,
        sourceNoteCount: source.length,
        name: input.name ?? (clip.name ? `${clip.name} (copia)`.slice(0, 64) : undefined),
      };
    },
    result: async (input, _applied, context) => {
      const notes = await allNotes(targetOf(input), input.targetSlotIndex, context);
      return { noteCount: notes.length, noteRange: noteRange(notes) };
    },
  },

  set_clip_loop: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, slotIndex, startBeats, endBeats }, context) => {
      clipAt(await track(trackId, context), slotIndex);
      if (endBeats <= startBeats) {
        throw new StudioMateError('INVALID_ARGUMENTS', 'The loop end must be after its start');
      }
    },
    preview: async ({ trackId, slotIndex, startBeats, endBeats }, context) => {
      const clip = clipAt(await track(trackId, context), slotIndex);
      return [
        { field: 'clip', before: clip.name || null, after: clip.name || null },
        { field: 'loop', before: `0–${clip.lengthBeats}`, after: `${startBeats}–${endBeats}` },
      ];
    },
    change: ({ trackId, slotIndex, startBeats, endBeats }) =>
      Promise.resolve({ kind: 'set_clip_loop', trackId, slotIndex, startBeats, endBeats }),
    result: async ({ trackId, slotIndex }, _applied, context) =>
      clipAt(await track(trackId, context), slotIndex),
  },

  load_instrument: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, category, path, itemName }, context) => {
      const details = await track(trackId, context);
      assertMidi(details, 'An instrument');
      if (details.instruments.length > 0) {
        throw conflict(
          `The track already has an instrument (${details.instruments.join(', ')}); it is never replaced`,
        );
      }
      await browserItem(category, path, itemName, context);
    },
    preview: async ({ trackId, itemName }, context) => {
      const details = await track(trackId, context);
      return [
        { field: 'track', before: details.name, after: details.name },
        { field: 'instrument', before: null, after: itemName },
      ];
    },
    change: ({ trackId, category, path, itemName }) =>
      Promise.resolve({
        kind: 'load_device',
        trackId,
        role: 'instrument',
        category,
        path,
        itemName,
      }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  insert_effect: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ category, path, itemName }, context) => {
      await browserItem(category, path, itemName, context);
    },
    preview: async ({ trackId, itemName }, context) => {
      const details = await track(trackId, context);
      return [
        { field: 'track', before: details.name, after: details.name },
        { field: 'deviceCount', before: details.devices.length, after: details.devices.length + 1 },
        { field: 'effect', before: null, after: itemName },
      ];
    },
    change: ({ trackId, category, path, itemName }) =>
      Promise.resolve({ kind: 'load_device', trackId, role: 'effect', category, path, itemName }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_device_parameter: {
    tracks: ({ trackId }) => [trackId],
    check: async (input, context) => {
      const parameter = await deviceParameter(input, context);
      const { min, max } = parameter;
      if (min !== null && max !== null && (input.value < min || input.value > max)) {
        throw new StudioMateError(
          'INVALID_ARGUMENTS',
          `${parameter.name} goes from ${min} to ${max}`,
        );
      }
      if (parameter.isQuantized && !Number.isInteger(input.value)) {
        throw new StudioMateError('INVALID_ARGUMENTS', `${parameter.name} takes a step index`);
      }
    },
    preview: async (input, context) => {
      const parameter = await deviceParameter(input, context);
      const after = parameter.items?.[input.value] ?? input.value;
      return [
        { field: 'parameter', before: parameter.name, after: parameter.name },
        { field: 'value', before: parameter.display ?? parameter.value, after },
      ];
    },
    change: (input) =>
      Promise.resolve({
        kind: 'set_device_parameter',
        trackId: input.trackId,
        deviceIndex: input.deviceIndex,
        parameterIndex: input.parameterIndex,
        value: input.value,
        parameterName: input.parameterName,
      }),
    result: (input, _applied, context) => deviceParameter(input, context),
  },

  set_track_volume: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, db }, context) => [
      {
        field: 'volume',
        before: (await track(trackId, context)).mixer?.volume ?? null,
        after: `${db} dB`,
      },
    ],
    change: ({ trackId, db }) =>
      Promise.resolve({ kind: 'set_track_level', trackId, property: 'volume', db }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_track_pan: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, pan }, context) => [
      {
        field: 'pan',
        before: (await track(trackId, context)).mixer?.pan ?? null,
        after: pan === 0 ? 'C' : `${Math.abs(pan)}${pan < 0 ? 'L' : 'R'}`,
      },
    ],
    change: ({ trackId, pan }) =>
      Promise.resolve({ kind: 'set_track_pan', trackId, pan: pan / 50 }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_track_mute: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, muted }, context) => [
      { field: 'muted', before: yesNo((await track(trackId, context)).mute), after: yesNo(muted) },
    ],
    change: ({ trackId, muted }) =>
      Promise.resolve({ kind: 'set_track_switch', trackId, property: 'mute', value: muted }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_track_solo: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId, soloed }, context) => [
      {
        field: 'soloed',
        before: yesNo((await track(trackId, context)).solo),
        after: yesNo(soloed),
      },
    ],
    change: ({ trackId, soloed }) =>
      Promise.resolve({ kind: 'set_track_switch', trackId, property: 'solo', value: soloed }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },

  set_send_level: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, sendIndex }, context) => {
      const sends = (await track(trackId, context)).mixer?.sends ?? [];
      if (sendIndex >= sends.length)
        throw new StudioMateError('NOT_FOUND', 'That send does not exist');
    },
    preview: async ({ trackId, sendIndex, db }, context) => {
      const send = (await track(trackId, context)).mixer?.sends[sendIndex];
      return [
        {
          field: `send ${send?.name ?? sendIndex + 1}`,
          before: send?.display ?? null,
          after: `${db} dB`,
        },
      ];
    },
    change: ({ trackId, sendIndex, db }) =>
      Promise.resolve({ kind: 'set_track_level', trackId, property: 'send', sendIndex, db }),
    result: ({ trackId }, _applied, context) => track(trackId, context),
  },
};

function createTrackSpec(
  trackType: 'midi' | 'audio',
): WriteSpec<'create_midi_track' | 'create_audio_track'> {
  return {
    check: async (_input, context) => {
      await trackLimit(context);
    },
    preview: async ({ name }, { adapter, signal }) => {
      const { trackCount } = await adapter.getLiveSet(signal);
      return [
        { field: 'trackCount', before: trackCount, after: trackCount + 1 },
        { field: 'trackName', before: null, after: name ?? null },
      ];
    },
    change: ({ name }) => Promise.resolve({ kind: 'create_track', trackType, name }),
    result: async (_input, applied, context) => {
      if (typeof applied.trackId !== 'string') {
        throw new StudioMateError('OUTCOME_UNKNOWN', 'Live did not report the new track');
      }
      return track(applied.trackId, context);
    },
  };
}

async function deviceParameter(
  input: { trackId: string; deviceIndex: number; parameterIndex: number; parameterName: string },
  { adapter, signal }: WriteContext,
) {
  const page = await adapter.getDeviceParameters(
    input.trackId,
    input.deviceIndex,
    input.parameterIndex,
    1,
    signal,
  );
  const parameter = page.parameters[0];
  if (!parameter || parameter.name !== input.parameterName) {
    throw conflict(
      `Parameter ${input.parameterIndex} is not "${input.parameterName}": read the parameters again`,
    );
  }
  return parameter;
}

/** Runs before a proposal is stored and again just before applying. */
export async function checkWrite(
  operation: WriteOperation,
  input: Record<string, unknown>,
  context: WriteContext,
): Promise<void> {
  const spec = WRITE_SPECS[operation] as WriteSpec<WriteOperation>;
  const { isPlaying, isRecording } = await transport(context);
  // Stopping is always possible: it is how a recording is ended.
  if (isRecording && operation !== 'stop_playback' && operation !== 'stop_all_clips') {
    throw conflict('Live is recording: ask the user to stop recording first');
  }
  if (isPlaying && NEEDS_STOPPED.includes(operation)) {
    throw conflict('Live is playing: ask the user to stop the transport first');
  }
  await spec.check?.(input as never, context);
}

export function tracksOf(operation: WriteOperation, input: Record<string, unknown>): string[] {
  const spec = WRITE_SPECS[operation] as WriteSpec<WriteOperation>;
  return spec.tracks?.(input as never) ?? [];
}

export function previewWrite(
  operation: WriteOperation,
  input: Record<string, unknown>,
  context: WriteContext,
): Promise<ChangePreview[]> {
  return (WRITE_SPECS[operation] as WriteSpec<WriteOperation>).preview(input as never, context);
}

/** Applies a checked change and returns what the set holds afterwards. */
export async function applyWrite(
  operation: WriteOperation,
  input: Record<string, unknown>,
  context: WriteContext,
): Promise<unknown> {
  const spec = WRITE_SPECS[operation] as WriteSpec<WriteOperation>;
  const change = await spec.change(input as never, context);
  const applied = await context.adapter.applyChange(
    change,
    context.signal,
    String(input.requestId),
  );
  return spec.result(input as never, applied, context);
}
