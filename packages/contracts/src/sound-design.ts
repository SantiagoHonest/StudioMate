import * as z from 'zod/v4';
import { LIMITS } from './operations.js';

/**
 * Sound design (M2.5): a musical intent ("más brillante") becomes a few bounded parameter
 * changes the person approves as one plan. Only what Live exposes as device parameters is
 * touched or captured: nothing here promises to restore a device's whole internal state.
 */

/** What a parameter does, guessed from its name; `other` is never touched by an intent. */
export const PARAMETER_ROLES = [
  'switch',
  'filter-cutoff',
  'filter-resonance',
  'attack',
  'decay',
  'release',
  'mix',
  'level',
  'drive',
  'macro',
  'other',
] as const;
export type ParameterRole = (typeof PARAMETER_ROLES)[number];

export const SOUND_INTENTS = [
  'brighter',
  'darker',
  'softer-attack',
  'sharper-attack',
  'more-space',
  'less-space',
  'longer-tail',
  'shorter-tail',
  'more-drive',
  'cleaner',
] as const;
export type SoundIntent = (typeof SOUND_INTENTS)[number];

/** How far one intent may move a parameter, as a fraction of its range. */
export const SOUND_AMOUNTS = { subtle: 0.05, medium: 0.1, clear: 0.2 } as const;
export type SoundAmount = keyof typeof SOUND_AMOUNTS;

export const soundWorkflowSchema = z.strictObject({
  track: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.nameLength)
    .describe('Name (or trackId) of the track whose sound changes'),
  intent: z.enum(SOUND_INTENTS),
  amount: z.enum(['subtle', 'medium', 'clear']).default('subtle'),
  device: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.nameLength)
    .optional()
    .describe('Only this device of the track (name as Live shows it)'),
});
export type SoundWorkflow = z.output<typeof soundWorkflowSchema>;

/** Values of one device's exposed parameters at a moment: what an A/B or a restore can use. */
export interface DeviceSnapshot {
  trackId: string;
  deviceIndex: number;
  deviceName: string;
  takenAt: string;
  parameters: { index: number; name: string; value: number; display: string | null }[];
  /**
   * Always false for now: samples, wavetables, modulation routings, plugin state and anything
   * Live does not expose as a parameter are not in a snapshot.
   */
  complete: false;
}
