import * as z from 'zod/v4';
import {
  BROWSER_CATEGORIES,
  LAUNCH_QUANTIZATIONS,
  MONITORING_STATES,
  RECORD_QUANTIZATIONS,
} from './live.js';

/** What an operation does to the user's work; permission modes are defined over these. */
export type Effect = 'read' | 'create' | 'modify' | 'destructive' | 'administrative';

export const PERMISSION_MODES = ['read-only', 'assisted', 'creative', 'administration'] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export const LIMITS = {
  nameLength: 64,
  clipLengthBeats: 1024,
  clipLengthBars: 64,
  notesPerChange: 256,
  /** An imported clip carries its whole part at once: it is created with its notes. */
  notesPerImport: 8192,
  importLengthBars: 1024,
  trackPageSize: 50,
  /** Tempo range documented by the Live Object Model. */
  tempo: { min: 20, max: 999 },
} as const;

// Control and bidirectional-override characters are rejected in names we write.
const UNSAFE_CHARS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const name = z
  .string()
  .trim()
  .min(1)
  .max(LIMITS.nameLength)
  .refine((value) => !UNSAFE_CHARS.test(value), 'Control characters are not allowed');

const trackId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, 'Use the id from list_tracks, not the track name')
  .describe('Track id from list_tracks (not its name)');

const slotIndex = z.int().min(0).describe('Clip slot, 0-based: scene 1 in Live is slotIndex 0');

const sceneIndex = z.int().min(0).describe('Scene, 0-based: scene 1 in Live is 0');

const note = z.strictObject({
  pitch: z
    .union([z.int().min(0).max(127), z.string().regex(/^[A-Ga-g][#b]?-?\d$/)])
    .describe('MIDI number or note name in Ableton octaves (C3 = 60)'),
  start: z
    .number()
    .min(0)
    .describe('Beats from the clip start (1 beat = quarter note; 4/4 bar = 4)'),
  duration: z.number().positive().max(1024).describe('Beats'),
  velocity: z.int().min(1).max(127).default(100),
});

/** An imported note: the same as `note`, as numbers only (the importer converts them). */
const importedNote = z.strictObject({
  pitch: z.int().min(0).max(127),
  start: z.number().min(0),
  duration: z.number().positive().max(4096),
  velocity: z.int().min(1).max(127),
});

/** One import's folder name and a file in it: never a path. */
export const IMPORT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const IMPORT_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _.()-]{0,119}\.(wav|aif|aiff|flac)$/;

const browserPath = z
  .array(z.int().min(0))
  .min(1)
  .max(8)
  .describe('path of the item, as search_library returns it');

const requestId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,128}$/)
  .describe('Unique id for this change. Reuse it only to retry the exact same change.');

/** How operations are grouped for permissions and in the app. */
export const CATEGORIES = [
  'session',
  'transport',
  'tracks',
  'clips',
  'instruments',
  'effects',
  'mixer',
  'destructive',
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface OperationDefinition {
  effect: Effect;
  category: Category;
  title: string;
  description: string;
  input: z.ZodObject;
}

const read = <I extends z.ZodObject>(
  title: string,
  description: string,
  input: I,
  category: Category = 'session',
) => ({ effect: 'read' as const, category, title, description, input });

export const OPERATIONS = {
  get_studio_state: read(
    'Get studio state',
    'Compact overview: connection, edition, permission mode, set size, transport and selected track.',
    z.strictObject({}),
  ),
  get_capabilities: read(
    'Get capabilities',
    'Edition limits and which operations the current permissions allow.',
    z.strictObject({}),
  ),
  get_live_set: read('Get Live Set', 'Track, scene and return track counts.', z.strictObject({})),
  list_tracks: read(
    'List tracks',
    'Paginated list of tracks (id, index, name, type, instruments, color, mute, solo, arm). Effects are not listed here: use get_track_details.',
    z.strictObject({
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(20),
    }),
  ),
  get_track_details: read(
    'Get track details',
    'One track with its devices (instruments and effects, with rack contents), mixer and its Session View clips (lengthBars already computed). Every clip listed has content even without a name: use get_clip_notes to read its notes.',
    z.strictObject({ trackId }),
  ),
  get_device_parameters: read(
    'Get device parameters',
    'Paginated parameters of one device (see get_track_details for deviceIndex), with the value as Live shows it.',
    z.strictObject({
      trackId,
      deviceIndex: z.int().min(0),
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(20),
    }),
  ),
  get_clip_notes: read(
    'Get MIDI clip notes',
    'Paginated notes of a Session View MIDI clip, with note names already computed (C3 = 60). Times in beats.',
    z.strictObject({
      trackId,
      slotIndex,
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(256).default(64),
    }),
  ),
  browse_library: read(
    'Browse instrument and preset library',
    'Lists one folder of the Live browser. Open a subfolder by appending its index to path. Never loads anything.',
    z.strictObject({
      category: z.enum(BROWSER_CATEGORIES),
      path: z.array(z.int().min(0)).max(8).default([]),
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(30),
    }),
    'instruments',
  ),
  search_library: read(
    'Search the library',
    'Finds loadable instruments, presets and effects by name (e.g. "Piano", "Reverb"). Returns the path that load_instrument and insert_effect take. Never loads anything.',
    z.strictObject({
      category: z.enum(BROWSER_CATEGORIES),
      query: z.string().trim().min(2).max(40),
      limit: z.int().min(1).max(30).default(15),
    }),
    'instruments',
  ),
  get_transport_state: read(
    'Get transport state',
    'Playing state, tempo and time signature.',
    z.strictObject({}),
    'transport',
  ),
  get_song_position: read(
    'Get song position',
    'Song position as bar.beat.sixteenth and in beats, playing state and arrangement loop (in bars).',
    z.strictObject({}),
    'transport',
  ),

  // --- Transport ---
  start_playback: {
    effect: 'modify',
    category: 'transport',
    title: 'Start playback',
    description: 'Starts the Live transport.',
    input: z.strictObject({ requestId }),
  },
  stop_playback: {
    effect: 'modify',
    category: 'transport',
    title: 'Stop playback',
    description: 'Stops the Live transport.',
    input: z.strictObject({ requestId }),
  },
  fire_clip: {
    effect: 'modify',
    category: 'transport',
    title: 'Launch clip',
    description: 'Launches the clip in one Session View slot (starts the transport if stopped).',
    input: z.strictObject({ requestId, trackId, slotIndex }),
  },
  fire_scene: {
    effect: 'modify',
    category: 'transport',
    title: 'Launch scene',
    description: 'Launches every clip of one scene.',
    input: z.strictObject({ requestId, sceneIndex }),
  },
  set_song_loop: {
    effect: 'modify',
    category: 'transport',
    title: 'Set arrangement loop',
    description: 'Turns the arrangement loop on or off and sets it in bars (startBar is 1-based).',
    input: z.strictObject({
      requestId,
      enabled: z.boolean(),
      startBar: z.int().min(1).max(9999).default(1),
      lengthBars: z.int().min(1).max(256).default(4),
    }),
  },
  set_tempo: {
    effect: 'modify',
    category: 'transport',
    title: 'Set tempo',
    description: 'Sets the Live Set tempo in BPM. Requires transport and recording stopped.',
    input: z.strictObject({
      requestId,
      tempo: z.number().min(LIMITS.tempo.min).max(LIMITS.tempo.max),
    }),
  },

  // --- Tracks and scenes ---
  create_midi_track: {
    effect: 'create',
    category: 'tracks',
    title: 'Create MIDI track',
    description: 'Appends an empty MIDI track after the existing ones. Requires transport stopped.',
    input: z.strictObject({ requestId, name: name.optional() }),
  },
  create_audio_track: {
    effect: 'create',
    category: 'tracks',
    title: 'Create audio track',
    description:
      'Appends an empty audio track after the existing ones. Requires transport stopped.',
    input: z.strictObject({ requestId, name: name.optional() }),
  },
  rename_track: {
    effect: 'modify',
    category: 'tracks',
    title: 'Rename track',
    description: 'Gives a track a new name.',
    input: z.strictObject({ requestId, trackId, name }),
  },
  set_track_color: {
    effect: 'modify',
    category: 'tracks',
    title: 'Set track color',
    description: 'Colors a track; Live picks the nearest color of its palette.',
    input: z.strictObject({
      requestId,
      trackId,
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .describe('#rrggbb'),
    }),
  },
  select_track: {
    effect: 'modify',
    category: 'tracks',
    title: 'Select track',
    description: 'Selects a track in Live, so a MIDI controller plays it when armed.',
    input: z.strictObject({ requestId, trackId }),
  },
  set_track_arm: {
    effect: 'modify',
    category: 'tracks',
    title: 'Arm track',
    description: 'Arms or disarms a track for recording and live input.',
    input: z.strictObject({ requestId, trackId, armed: z.boolean() }),
  },
  create_scene: {
    effect: 'create',
    category: 'tracks',
    title: 'Create scene',
    description: 'Appends an empty scene after the existing ones. Requires transport stopped.',
    input: z.strictObject({ requestId, name: name.optional() }),
  },
  duplicate_scene: {
    effect: 'create',
    category: 'tracks',
    title: 'Duplicate scene',
    description: 'Inserts a copy of a scene right below it. Requires transport stopped.',
    input: z.strictObject({ requestId, sceneIndex }),
  },

  // --- Clips and MIDI ---
  create_empty_midi_clip: {
    effect: 'create',
    category: 'clips',
    title: 'Create empty MIDI clip',
    description:
      'Creates an empty clip in a free Session View slot of a MIDI track. Length in bars of the current time signature.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex,
      lengthBars: z.int().min(1).max(LIMITS.clipLengthBars),
      name: name.optional(),
    }),
  },
  duplicate_clip: {
    effect: 'create',
    category: 'clips',
    title: 'Duplicate clip',
    description:
      'Copies a clip into an empty slot (same track unless targetTrackId is given). The original is not changed.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex,
      targetSlotIndex: slotIndex,
      targetTrackId: trackId.optional(),
    }),
  },
  add_notes_to_clip: {
    effect: 'create',
    category: 'clips',
    title: 'Write notes into an empty clip',
    description:
      'Writes notes into a MIDI clip that has no notes yet (for example one just created). Clips with notes are never edited: use transform_clip_copy.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex,
      notes: z.array(note).min(1).max(LIMITS.notesPerChange),
    }),
  },
  transform_clip_copy: {
    effect: 'create',
    category: 'clips',
    title: 'Transformed copy of a clip',
    description:
      'Writes a transformed copy of a MIDI clip into an empty slot: transpose, velocity, quantize and humanize. The original is never changed.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex,
      targetSlotIndex: slotIndex,
      targetTrackId: trackId.optional(),
      transpose: z.int().min(-48).max(48).default(0).describe('Semitones'),
      velocityFactor: z.number().min(0.1).max(4).default(1),
      velocityOffset: z.int().min(-64).max(64).default(0),
      quantizeGrid: z.enum(['1/4', '1/8', '1/16', '1/32']).optional(),
      quantizeAmount: z.number().min(0).max(1).default(1),
      humanizeTiming: z.number().min(0).max(0.25).default(0).describe('Max shift in beats'),
      humanizeVelocity: z.int().min(0).max(40).default(0),
      seed: z
        .int()
        .min(0)
        .max(2 ** 31)
        .default(1),
      name: name.optional(),
    }),
  },
  set_clip_loop: {
    effect: 'modify',
    category: 'clips',
    title: 'Set clip loop',
    description: 'Sets the loop start and end of a clip, in beats. Notes are not changed.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex,
      startBeats: z.number().min(0).max(LIMITS.clipLengthBeats),
      endBeats: z.number().positive().max(LIMITS.clipLengthBeats),
    }),
  },

  // --- Instruments and effects ---
  load_instrument: {
    effect: 'create',
    category: 'instruments',
    title: 'Load instrument',
    description:
      'Loads a native Live instrument or preset (path from search_library) onto a MIDI track that has no instrument yet. Never replaces one; never loads external plugins. Requires transport stopped.',
    input: z.strictObject({
      requestId,
      trackId,
      // Native Live content only: external plugins (VST/AU) are never loaded.
      category: z.enum(['instruments', 'sounds', 'drums']),
      path: browserPath,
      itemName: name.describe('Item name as search_library returned it'),
    }),
  },
  set_device_parameter: {
    effect: 'modify',
    category: 'instruments',
    title: 'Set device parameter',
    description:
      'Sets one device parameter within its min and max (for quantized parameters, the step index). Read it first with get_device_parameters.',
    input: z.strictObject({
      requestId,
      trackId,
      deviceIndex: z.int().min(0),
      parameterIndex: z.int().min(0),
      parameterName: name.describe('As get_device_parameters returned it'),
      value: z.number(),
    }),
  },
  insert_effect: {
    effect: 'create',
    category: 'effects',
    title: 'Insert effect',
    description:
      'Adds a native Live effect (path from search_library) at the end of a track device chain. Never loads external plugins. Requires transport stopped.',
    input: z.strictObject({
      requestId,
      trackId,
      category: z.enum(['audio_effects', 'midi_effects']),
      path: browserPath,
      itemName: name.describe('Item name as search_library returned it'),
    }),
  },

  // --- Mixer ---
  set_track_volume: {
    effect: 'modify',
    category: 'mixer',
    title: 'Set track volume',
    description: 'Sets the track fader in dB (-70 to +6; 0 dB is unity).',
    input: z.strictObject({ requestId, trackId, db: z.number().min(-70).max(6) }),
  },
  set_track_pan: {
    effect: 'modify',
    category: 'mixer',
    title: 'Set track pan',
    description: 'Sets pan from -50 (left) to 50 (right); 0 is center.',
    input: z.strictObject({ requestId, trackId, pan: z.int().min(-50).max(50) }),
  },
  set_track_mute: {
    effect: 'modify',
    category: 'mixer',
    title: 'Mute track',
    description: 'Mutes or unmutes a track (Track Activator off = muted).',
    input: z.strictObject({ requestId, trackId, muted: z.boolean() }),
  },
  set_track_solo: {
    effect: 'modify',
    category: 'mixer',
    title: 'Solo track',
    description: 'Solos or unsolos a track.',
    input: z.strictObject({ requestId, trackId, soloed: z.boolean() }),
  },
  set_send_level: {
    effect: 'modify',
    category: 'mixer',
    title: 'Set send level',
    description: 'Sets one send of a track in dB (-70 to 0). sendIndex 0 is send A.',
    input: z.strictObject({
      requestId,
      trackId,
      sendIndex: z.int().min(0).max(11),
      db: z.number().min(-70).max(0),
    }),
  },

  // --- Playing live (Remote Script 0.4) ---
  get_session_settings: read(
    'Get session settings',
    'Time signature, launch and record quantization, metronome, recording state, whether Capture MIDI has notes, and the locators (in bars). Needs Remote Script 0.4.',
    z.strictObject({}),
    'transport',
  ),
  get_performance_meters: read(
    'Get Live CPU and meters',
    "Live's own CPU meter (as its toolbar shows it), output meters per track and master, and which clip plays on each track. Needs Remote Script 0.4.",
    z.strictObject({}),
    'transport',
  ),
  get_track_routing: read(
    'Get track routing',
    'Input, input channel, output and monitoring (in / auto / off) of one track. Needs Remote Script 0.4.',
    z.strictObject({ trackId }),
    'tracks',
  ),
  get_arrangement_clips: read(
    'Get arrangement clips',
    'The clips of one track in the Arrangement: name, start and end in bars. Needs Remote Script 0.5.',
    z.strictObject({ trackId }),
    'tracks',
  ),
  set_time_signature: {
    effect: 'modify',
    category: 'transport',
    title: 'Set time signature',
    description:
      'Sets the time signature of the set (e.g. 3/4, 6/8). Requires transport stopped. Needs Remote Script 0.4.',
    input: z.strictObject({
      requestId,
      numerator: z.int().min(1).max(99),
      denominator: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8), z.literal(16)]),
    }),
  },
  set_launch_quantization: {
    effect: 'modify',
    category: 'transport',
    title: 'Set launch quantization',
    description:
      'When launched clips start: "1 bar" waits for the next bar, "none" starts at once. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, value: z.enum(LAUNCH_QUANTIZATIONS) }),
  },
  set_record_quantization: {
    effect: 'modify',
    category: 'transport',
    title: 'Set record quantization',
    description:
      'Quantization Live applies to MIDI while recording ("none" keeps the timing played). Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, value: z.enum(RECORD_QUANTIZATIONS) }),
  },
  set_metronome: {
    effect: 'modify',
    category: 'transport',
    title: 'Metronome',
    description: 'Turns the metronome on or off. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, enabled: z.boolean() }),
  },
  add_locator: {
    effect: 'create',
    category: 'session',
    title: 'Add locator',
    description:
      'Adds a named Arrangement locator at the start of a bar (1-based). Never moves or deletes existing locators. Requires transport stopped. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, bar: z.int().min(1).max(9999), name: name.optional() }),
  },
  rename_scene: {
    effect: 'modify',
    category: 'tracks',
    title: 'Rename scene',
    description: 'Renames one scene. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, sceneIndex, name }),
  },
  stop_track_clips: {
    effect: 'modify',
    category: 'transport',
    title: 'Stop track clips',
    description:
      'Stops the clip playing on one track (with launch quantization). Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, trackId }),
  },
  stop_all_clips: {
    effect: 'modify',
    category: 'transport',
    title: 'Stop everything',
    description:
      'Emergency stop: stops every clip at once and the transport. Allowed while recording. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId }),
  },
  set_track_monitoring: {
    effect: 'modify',
    category: 'tracks',
    title: 'Set track monitoring',
    description:
      'Monitoring of one track: "in" always hears the input, "auto" when armed, "off" never. Needs Remote Script 0.4.',
    input: z.strictObject({ requestId, trackId, monitoring: z.enum(MONITORING_STATES) }),
  },
  capture_midi: {
    effect: 'create',
    category: 'clips',
    title: 'Capture MIDI',
    description:
      "Turns what was just played on armed MIDI tracks into a new Session clip (Live's Capture MIDI). Refused while an armed track plays a clip. Needs Remote Script 0.4.",
    input: z.strictObject({ requestId }),
  },

  // --- Importing (Remote Script 0.5; only StudioMate Desktop's importer proposes these) ---
  import_midi_clip: {
    effect: 'create',
    category: 'clips',
    title: 'Import a MIDI part into the Arrangement',
    description:
      'Creates a MIDI clip with its notes on a MIDI track in the Arrangement, where that track has no clip yet. Used by «Importar desde SynthMate».',
    input: z.strictObject({
      requestId,
      trackId,
      startBar: z.int().min(1).max(9999),
      lengthBars: z.int().min(1).max(LIMITS.importLengthBars),
      notes: z.array(importedNote).max(LIMITS.notesPerImport),
      name: name.optional(),
    }),
  },
  import_audio_clip: {
    effect: 'create',
    category: 'clips',
    title: 'Import an audio file into the Arrangement',
    description:
      'Places an audio file of a StudioMate import folder on an audio track in the Arrangement, unwarped (it keeps its own timing), where that track has no clip yet.',
    input: z.strictObject({
      requestId,
      trackId,
      importId: z.string().regex(IMPORT_ID_PATTERN),
      file: z.string().regex(IMPORT_FILE_PATTERN),
      startBar: z.int().min(1).max(9999),
      lengthBeats: z
        .number()
        .positive()
        .max(LIMITS.importLengthBars * 16),
      name: name.optional(),
    }),
  },
} as const satisfies Record<string, OperationDefinition>;

export type OperationName = keyof typeof OPERATIONS;

/**
 * Operations only StudioMate Desktop's own features propose (the SynthMate importer): they are
 * not MCP tools, the assistant never gets them and an external plan with them is refused.
 */
export const APP_ONLY_OPERATIONS: readonly OperationName[] = [
  'import_midi_clip',
  'import_audio_clip',
];

/**
 * How long Live may take, by kind of work. A query answers at once; loading an instrument or a
 * preset keeps Live's main thread busy for seconds. A real disconnection is reported at once by
 * the socket, whatever the class.
 */
export const TIMINGS = {
  query: 5_000,
  musical: 8_000,
  structure: 12_000,
  'device-create': 20_000,
  'instrument-load': 30_000,
  'preset-load': 45_000,
  long: 60_000,
} as const;
export type Timing = keyof typeof TIMINGS;

const TIMING_OF: Partial<Record<OperationName, Timing>> = {
  create_midi_track: 'structure',
  create_audio_track: 'structure',
  create_scene: 'structure',
  duplicate_scene: 'structure',
  duplicate_clip: 'structure',
  transform_clip_copy: 'structure',
  insert_effect: 'device-create',
  load_instrument: 'instrument-load',
  set_time_signature: 'structure',
  add_locator: 'structure',
  capture_midi: 'structure',
  import_midi_clip: 'structure',
  import_audio_clip: 'device-create',
};

/** The timing class of one request; presets and kits load samples, so they wait longest. */
export function timingOf(operation: OperationName, input: Record<string, unknown> = {}): Timing {
  if (OPERATIONS[operation].effect === 'read') return 'query';
  if (operation === 'load_instrument' && input.category !== 'instruments') return 'preset-load';
  return TIMING_OF[operation] ?? 'musical';
}

/** Changes that keep Live's main thread busy long enough to hold other requests back. */
export const isBlockingTiming = (timing: Timing): boolean =>
  timing === 'device-create' ||
  timing === 'instrument-load' ||
  timing === 'preset-load' ||
  timing === 'long';

/** Operations that need Remote Script 0.4 (an older script does not know them). */
export const SCRIPT_04_OPERATIONS: readonly OperationName[] = [
  'get_session_settings',
  'get_performance_meters',
  'get_track_routing',
  'set_time_signature',
  'set_launch_quantization',
  'set_record_quantization',
  'set_metronome',
  'add_locator',
  'rename_scene',
  'stop_track_clips',
  'stop_all_clips',
  'set_track_monitoring',
  'capture_midi',
];

/** Operations that need Remote Script 0.5, by the change each one sends. */
export const SCRIPT_05_OPERATIONS: Partial<Record<OperationName, string>> = {
  // Script 0.5 reports its reads with its changes: the import marks both.
  get_arrangement_clips: 'import_midi_clip',
  import_midi_clip: 'import_midi_clip',
  import_audio_clip: 'import_audio_clip',
};

/**
 * Whether an operation can run with the connected adapter: `changes` is what it reported in
 * its capabilities (`null` means a Remote Script older than 0.4).
 */
export function isOperationAvailable(
  operation: OperationName,
  changes: readonly string[] | null | undefined,
): boolean {
  const needs05 = SCRIPT_05_OPERATIONS[operation];
  if (needs05 !== undefined) return changes?.includes(needs05) ?? false;
  return !SCRIPT_04_OPERATIONS.includes(operation) || (changes !== null && changes !== undefined);
}
