import * as z from 'zod/v4';
import { LIMITS } from './operations.js';

/**
 * Deterministic workflows: a model fills a few flat values and the core builds the plan, with
 * the references between steps. Made for requests small models cannot plan reliably.
 */
export const sessionWorkflowSchema = z.strictObject({
  tempo: z.number().min(LIMITS.tempo.min).max(LIMITS.tempo.max).optional(),
  tracks: z
    .array(z.string().trim().min(1).max(LIMITS.nameLength))
    .min(1)
    .max(8)
    .describe('Names of the new MIDI tracks, in order'),
  clipBars: z
    .int()
    .min(1)
    .max(LIMITS.clipLengthBars)
    .optional()
    .describe('Length of an empty clip in scene 1 of each new track; omit for no clips'),
  armTrack: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.nameLength)
    .optional()
    .describe('Name of one of the new tracks to arm for playing'),
});

export type SessionWorkflow = z.output<typeof sessionWorkflowSchema>;

/** A chord progression in a new clip of an existing MIDI track, optionally with an instrument. */
export const clipWorkflowSchema = z.strictObject({
  track: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.nameLength)
    .describe('Name (or trackId) of an existing MIDI track'),
  instrument: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.nameLength)
    .optional()
    .describe('Native Live instrument or sound to load if the track has none, e.g. "piano"'),
  chords: z
    .array(z.string().trim().min(1).max(12))
    .min(1)
    .max(16)
    .describe('Chord names in order, e.g. ["C","Am","F","G"] or ["Do","Lam","Fa","Sol"]'),
  bars: z.int().min(1).max(16).default(4).describe('Clip length in bars, shared by the chords'),
  play: z.boolean().default(false).describe('Launch the clip after writing it'),
});

export type ClipWorkflow = z.output<typeof clipWorkflowSchema>;
