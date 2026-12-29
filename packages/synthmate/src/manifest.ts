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
  midi: path.optional(),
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
  tempo: z.looseObject({ bpm: z.number().min(1).max(999), beatsPerBar: z.int().min(1).max(32) }),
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
  frozen: z.looseObject({ audio: path, upToDate: z.boolean().optional() }).optional(),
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
});

export const mixFileSchema = z.looseObject({
  volumes: z.record(z.string(), z.number()).default({}),
  muted: z.record(z.string(), z.boolean()).default({}),
  solo: z.array(z.string()).default([]),
});
