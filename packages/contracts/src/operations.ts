import * as z from 'zod/v4';
import { BROWSER_CATEGORIES } from './live.js';

/** What an operation does to the user's work; permission modes are defined over these. */
export type Effect = 'read' | 'create' | 'modify' | 'destructive' | 'administrative';

export const PERMISSION_MODES = ['read-only', 'assisted', 'creative', 'administration'] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export const LIMITS = {
  nameLength: 64,
  clipLengthBeats: 1024,
  clipLengthBars: 64,
  notesPerChange: 256,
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
} as const satisfies Record<string, OperationDefinition>;

export type OperationName = keyof typeof OPERATIONS;
