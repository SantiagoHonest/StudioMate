import * as z from 'zod/v4';
import { LAUNCH_QUANTIZATIONS } from './live.js';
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

// --- Musical workflows (M2). Flat values a model can fill; the core computes every note. ---

const trackRef = z
  .string()
  .trim()
  .min(1)
  .max(LIMITS.nameLength)
  .describe('Name (or trackId) of an existing track');
const newTrackName = z
  .string()
  .trim()
  .min(1)
  .max(LIMITS.nameLength)
  .describe('Name of a new MIDI track to create for this');
const instrumentQuery = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .describe('Native Live instrument or sound to load if the track has none, e.g. "piano"');
const keyText = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('Key, e.g. "D minor", "Re menor", "A dorian"');
const seed = z
  .int()
  .min(0)
  .max(2 ** 31)
  .default(1)
  .describe('Same seed, same result; change it for another take');

/** Where the result goes: an existing MIDI track, or a new one. Exactly one of the two. */
const destination = {
  track: trackRef.optional(),
  newTrack: newTrackName.optional(),
  instrument: instrumentQuery.optional(),
};

const oneDestination = (value: { track?: string | undefined; newTrack?: string | undefined }) =>
  (value.track === undefined) !== (value.newTrack === undefined);
const destinationMessage = 'Give either track (existing) or newTrack (to create), not both';

export const MOODS = ['calm', 'dark', 'bright', 'tension', 'circular'] as const;

export const progressionWorkflowSchema = z
  .strictObject({
    ...destination,
    key: keyText,
    chords: z
      .array(z.string().trim().min(1).max(12))
      .min(1)
      .max(16)
      .optional()
      .describe('Chord names in order; omit to use numerals or a mood'),
    numerals: z
      .array(z.string().trim().min(1).max(10))
      .min(1)
      .max(16)
      .optional()
      .describe('Roman numerals in the key, e.g. ["i7","iv7","V7","i7"]'),
    mood: z.enum(MOODS).optional().describe('Used when neither chords nor numerals are given'),
    sevenths: z.boolean().default(true).describe('Seventh chords from numerals or mood'),
    barsPerChord: z.int().min(1).max(4).default(1),
    voicing: z.enum(['voice-led', 'close', 'open']).default('voice-led'),
    rhythm: z
      .enum(['block', 'pulse', 'arpeggio'])
      .default('block')
      .describe('block: held chords; pulse: repeated eighths; arpeggio: broken upwards'),
    bass: z.boolean().default(true).describe('Add the root (or slash bass) an octave below'),
    play: z.boolean().default(false).describe('Launch the clip after writing it'),
  })
  .refine(oneDestination, destinationMessage);
export type ProgressionWorkflow = z.output<typeof progressionWorkflowSchema>;

export const BEAT_STYLES = ['four-on-floor', 'broken', 'half-time', 'sparse'] as const;

export const rhythmWorkflowSchema = z
  .strictObject({
    ...destination,
    style: z.enum(BEAT_STYLES).default('four-on-floor'),
    bars: z.int().min(1).max(16).default(8),
    phraseBars: z
      .int()
      .min(2)
      .max(16)
      .default(8)
      .describe('A variation in the last bar of each phrase of this many bars'),
    density: z.number().min(0).max(1).default(0.5).describe('Busy-ness of hats and percussion'),
    swing: z.number().min(0).max(1).default(0).describe('0 straight, 1 triplet feel (16ths)'),
    seed,
    play: z.boolean().default(false),
  })
  .refine(oneDestination, destinationMessage);
export type RhythmWorkflow = z.output<typeof rhythmWorkflowSchema>;

/** A clip as a model names it: the track and the scene number people see in Live (1-based). */
const clipRef = {
  track: trackRef,
  scene: z.int().min(1).max(999).describe('Scene number as shown in Live (1 = first)'),
};

export const humanizeWorkflowSchema = z.strictObject({
  ...clipRef,
  amount: z
    .enum(['subtle', 'natural', 'loose'])
    .default('natural')
    .describe('subtle ≈ 5 ms, natural ≈ 12 ms, loose ≈ 25 ms of timing at 120 BPM'),
  seed,
});
export type HumanizeWorkflow = z.output<typeof humanizeWorkflowSchema>;

export const VARIATION_KINDS = ['rhythmic', 'melodic', 'density', 'register'] as const;

export const variationsWorkflowSchema = z.strictObject({
  ...clipRef,
  kind: z.enum(VARIATION_KINDS).default('rhythmic'),
  count: z.int().min(1).max(4).default(3),
  placement: z
    .enum(['new-scenes', 'same-track'])
    .default('new-scenes')
    .describe('new-scenes: one new scene per variation; same-track: free slots of the track'),
  key: keyText.optional().describe('For melodic variations that stay in the key'),
  seed,
});
export type VariationsWorkflow = z.output<typeof variationsWorkflowSchema>;

export const sceneVariationWorkflowSchema = z.strictObject({
  scene: z.int().min(1).max(999).describe('Scene number to vary (1 = first)'),
  density: z
    .number()
    .min(0.2)
    .max(0.9)
    .default(0.6)
    .describe('Share of note onsets kept in MIDI clips'),
  name: z.string().trim().min(1).max(LIMITS.nameLength).optional(),
  seed,
});
export type SceneVariationWorkflow = z.output<typeof sceneVariationWorkflowSchema>;

export const instrumentTrackWorkflowSchema = z.strictObject({
  newTrack: newTrackName,
  instrument: instrumentQuery,
  arm: z.boolean().default(true),
  clipBars: z.int().min(1).max(LIMITS.clipLengthBars).optional(),
});
export type InstrumentTrackWorkflow = z.output<typeof instrumentTrackWorkflowSchema>;

export const organizeWorkflowSchema = z.strictObject({
  colors: z.boolean().default(true).describe('Colour tracks by role (drums, bass, keys, …)'),
});
export type OrganizeWorkflow = z.output<typeof organizeWorkflowSchema>;

// --- Playing live (Remote Script 0.4) ---

const looperName = z.string().trim().min(1).max(LIMITS.nameLength);

/** Session View looping with native Live only: tracks ready to record loops into empty slots. */
export const loopingWorkflowSchema = z.strictObject({
  tempo: z.number().min(LIMITS.tempo.min).max(LIMITS.tempo.max).optional(),
  audioLoopers: z
    .array(looperName)
    .max(4)
    .default([])
    .describe('Names of new audio tracks to record loops into (voice, guitar…), e.g. ["Loop Voz"]'),
  midiLoopers: z
    .array(looperName)
    .max(4)
    .default([])
    .describe('Names of new MIDI tracks to record loops into, e.g. ["Loop Keys"]'),
  instrument: instrumentQuery.optional().describe('Native instrument for the MIDI loopers'),
  launchQuantization: z.enum(LAUNCH_QUANTIZATIONS).default('1 bar'),
  metronome: z.boolean().default(true).describe('Click while recording the first loop'),
});
export type LoopingWorkflow = z.output<typeof loopingWorkflowSchema>;

/** Get an existing set ready to play live: quantization, scene names, markers, one armed track. */
export const performanceWorkflowSchema = z.strictObject({
  launchQuantization: z.enum(LAUNCH_QUANTIZATIONS).default('1 bar'),
  metronome: z.boolean().default(false),
  sceneNames: z
    .array(looperName)
    .max(16)
    .default([])
    .describe('New names for scenes 1, 2, 3… in order, e.g. ["Intro","Verso","Estribillo"]'),
  markers: z
    .array(z.strictObject({ bar: z.int().min(1).max(9999), name: looperName }))
    .max(16)
    .default([])
    .describe('Arrangement locators, e.g. [{"bar":1,"name":"Intro"}]'),
  armTrack: trackRef.optional().describe('One track to arm for playing'),
});
export type PerformanceWorkflow = z.output<typeof performanceWorkflowSchema>;

// Read-only workflows: they answer, they never change the set.

export const analyzeClipWorkflowSchema = z.strictObject({
  ...clipRef,
  windowBeats: z.number().min(0.5).max(16).default(4).describe('Beats per chord reading'),
});
export type AnalyzeClipWorkflow = z.output<typeof analyzeClipWorkflowSchema>;

export const compareClipsWorkflowSchema = z.strictObject({
  track: trackRef,
  scene: z.int().min(1).max(999),
  otherTrack: trackRef.optional().describe('Defaults to the same track'),
  otherScene: z.int().min(1).max(999),
});
export type CompareClipsWorkflow = z.output<typeof compareClipsWorkflowSchema>;

export const signalChainWorkflowSchema = z.strictObject({ track: trackRef });
export type SignalChainWorkflow = z.output<typeof signalChainWorkflowSchema>;
