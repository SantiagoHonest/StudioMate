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

const requestId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,128}$/)
  .describe('Unique id for this change. Reuse it only to retry the exact same change.');

export interface OperationDefinition {
  effect: Effect;
  title: string;
  description: string;
  input: z.ZodObject;
}

export const OPERATIONS = {
  get_studio_state: {
    effect: 'read',
    title: 'Get studio state',
    description: 'Compact overview: connection, edition, permission mode, set size and transport.',
    input: z.strictObject({}),
  },
  get_capabilities: {
    effect: 'read',
    title: 'Get capabilities',
    description: 'Edition limits and which operations the current permission mode allows.',
    input: z.strictObject({}),
  },
  get_live_set: {
    effect: 'read',
    title: 'Get Live Set',
    description: 'Track, scene and return track counts.',
    input: z.strictObject({}),
  },
  list_tracks: {
    effect: 'read',
    title: 'List tracks',
    description:
      'Paginated list of tracks (id, index, name, type, instruments). Effects are not listed here: use get_track_details.',
    input: z.strictObject({
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(20),
    }),
  },
  get_track_details: {
    effect: 'read',
    title: 'Get track details',
    description:
      'One track with its devices (instruments and effects, with rack contents) and its Session View clips. Every clip listed has content even without a name: use get_clip_notes to read its notes.',
    input: z.strictObject({ trackId }),
  },
  get_device_parameters: {
    effect: 'read',
    title: 'Get device parameters',
    description: 'Paginated parameters of one device (see get_track_details for deviceIndex).',
    input: z.strictObject({
      trackId,
      deviceIndex: z.int().min(0),
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(20),
    }),
  },
  get_clip_notes: {
    effect: 'read',
    title: 'Get MIDI clip notes',
    description: 'Paginated notes of a Session View MIDI clip (pitch 0-127, times in beats).',
    input: z.strictObject({
      trackId,
      slotIndex: z.int().min(0),
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(256).default(64),
    }),
  },
  browse_library: {
    effect: 'read',
    title: 'Browse instrument and preset library',
    description:
      'Lists one folder of the Live browser. Open a subfolder by appending its index to path. Never loads anything.',
    input: z.strictObject({
      category: z.enum(BROWSER_CATEGORIES),
      path: z.array(z.int().min(0)).max(8).default([]),
      offset: z.int().min(0).default(0),
      limit: z.int().min(1).max(LIMITS.trackPageSize).default(30),
    }),
  },
  get_transport_state: {
    effect: 'read',
    title: 'Get transport state',
    description: 'Playing state, tempo and time signature.',
    input: z.strictObject({}),
  },
  create_midi_track: {
    effect: 'create',
    title: 'Create MIDI track',
    description: 'Appends an empty MIDI track after the existing ones.',
    input: z.strictObject({ requestId, name: name.optional() }),
  },
  create_empty_midi_clip: {
    effect: 'create',
    title: 'Create empty MIDI clip',
    description:
      'Creates an empty clip in a free Session View slot of a MIDI track. Length in bars of the current time signature.',
    input: z.strictObject({
      requestId,
      trackId,
      slotIndex: z.int().min(0),
      lengthBars: z.int().min(1).max(LIMITS.clipLengthBars),
      name: name.optional(),
    }),
  },
  set_tempo: {
    effect: 'modify',
    title: 'Set tempo',
    description: 'Sets the Live Set tempo in BPM. Requires transport and recording stopped.',
    input: z.strictObject({
      requestId,
      tempo: z.number().min(LIMITS.tempo.min).max(LIMITS.tempo.max),
    }),
  },
} as const satisfies Record<string, OperationDefinition>;

export type OperationName = keyof typeof OPERATIONS;
