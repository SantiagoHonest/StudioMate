/**
 * The parts of SynthMate's exchange format StudioMate reads, as schemas. Unknown fields are
 * ignored (newer minor additions keep working); a newer major version is refused.
 */
import * as z from 'zod/v4';

export const SMX_FORMAT = 'synthmate-exchange';
/** Highest version this reader knows (SynthMate's SMX_VERSION, 28 Dec 2026). */
export const SMX_MAX_VERSION = 2;

const text = (max = 400) => z.string().max(max);
const path = z.string().max(240);

export const sourceSchema = z.looseObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  label: text(80),
  engine: z.string().max(40),
  /** The MIDI as written or played (no arpeggiator, no Fantasma). */
  midi: path.optional(),
  /** Contract 2.1: the MIDI as it sounds, after SynthMate's arpeggiator and Fantasma. */
  performedMidi: path.optional(),
  stem: path.optional(),
  sound: path.optional(),
  surge: z.looseObject({ patch: text().optional(), state: path.optional() }).optional(),
  identity: text().optional(),
  frozen: path.optional(),
  stemSound: z.string().max(40).optional(),
  sfz: path.optional(),
});
export type SmxSource = z.infer<typeof sourceSchema>;

export const manifestSchema = z.looseObject({
  format: z.literal(SMX_FORMAT),
  version: z.int().min(1),
  createdAt: text(64).optional(),
  app: z.looseObject({ name: text(80), version: text(40) }).optional(),
  project: z.looseObject({ id: text(120), name: text(200) }),
  mode: z.string().max(40).optional(),
  /** bpm counts quarter notes, as MIDI and Live do; beatUnit (2.1) is the meter's denominator. */
  tempo: z.looseObject({
    bpm: z.number().min(1).max(999),
    beatsPerBar: z.int().min(1).max(32),
    beatUnit: z
      .union([z.literal(1), z.literal(2), z.literal(4), z.literal(8), z.literal(16)])
      .optional(),
  }),
  audio: z
    .looseObject({ sampleRate: z.number(), format: z.string().max(20) })
    .nullable()
    .optional(),
  sources: z.array(sourceSchema).max(64),
  files: z
    .array(z.looseObject({ path, bytes: z.int().min(0), crc32: z.string().regex(/^[0-9a-f]{8}$/) }))
    .max(4096),
  dependencies: z
    .array(
      z.looseObject({
        name: text(80),
        version: text(80).optional(),
        required: z.boolean().optional(),
        why: text().optional(),
        license: text().optional(),
        url: text().optional(),
      }),
    )
    .max(32)
    .default([]),
  caveats: z.array(text(600)).max(64).default([]),
});
export type SmxManifest = z.infer<typeof manifestSchema>;

export const soundFileSchema = z.looseObject({
  format: z.literal(2),
  identity: text(),
  chosen: z.string().max(40),
  implementations: z
    .array(
      z.looseObject({
        engine: z.string().max(40),
        role: z.string().max(40),
        label: text(120),
        equivalence: z.string().max(40),
      }),
    )
    .max(16),
  // Real packages write null for layers without a frozen take or post effects.
  frozen: z.looseObject({ audio: path, upToDate: z.boolean().optional() }).nullable().optional(),
  /** 2.1, Surge layers: SynthMate's effects applied after Surge, only those that sound. */
  postFx: z
    .array(z.looseObject({ type: z.string().max(40) }))
    .max(16)
    .nullable()
    .optional(),
});

export const scenesFileSchema = z.looseObject({
  sections: z
    .array(
      z.looseObject({
        id: text(80),
        name: text(80),
        bars: z.number().min(0),
        repeats: z.number().min(0).default(1),
      }),
    )
    .max(256),
  regions: z
    .array(
      z.looseObject({
        name: text(80),
        start: z.number().min(0),
        length: z.number().min(0),
        sectionId: text(80).optional(),
      }),
    )
    .max(1024)
    .default([]),
  /** 2.1: one MIDI file per scene cell, section id → source id. */
  sectionClips: z
    .record(
      z.string(),
      z.record(
        z.string(),
        z.looseObject({
          midi: path,
          /** At 480 ticks per quarter note. */
          lengthTicks: z.number().positive(),
          generative: z.boolean().default(false),
          off: z.boolean().default(false),
        }),
      ),
    )
    .default({}),
});

export type SmxScenes = z.infer<typeof scenesFileSchema>;

/** Contract 2.1: one layer's fader in Live's units. */
export const layerMixSchema = z.looseObject({
  gainDb: z.number().min(-200).max(24).nullable().optional(),
  pan: z.number().min(-1).max(1).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});
export type SmxLayerMix = z.infer<typeof layerMixSchema>;

export const mixFileSchema = z.looseObject({
  /** v2: SynthMate's faders, 0–1 on its own curve; shown, never applied. */
  volumes: z.record(z.string(), z.number()).default({}),
  muted: z.record(z.string(), z.boolean()).default({}),
  solo: z.array(z.string()).default([]),
  /** 2.1: per source id. */
  layers: z.record(z.string(), layerMixSchema).default({}),
  /**
   * 2.1: whether the stems were rendered with those gains and pans (SynthMate renders each stem
   * from its fader, so the default is yes). When they are, Live must not apply them again.
   */
  stemsIncludeMix: z.boolean().default(true),
});
