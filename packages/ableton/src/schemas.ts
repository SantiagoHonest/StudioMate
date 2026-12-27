import * as z from 'zod/v4';

/** Everything coming from Live is untrusted input and is validated here. */
const count = z.int().min(0);

export const helloSchema = z.object({
  protocol: z.int(),
  scriptVersion: z.string(),
  sessionId: z.string(),
  liveVersion: z.string().nullable(),
  variant: z.string().nullable(),
});

export const overviewSchema = z.object({
  tempo: z.number(),
  numerator: z.int(),
  denominator: z.int(),
  isPlaying: z.boolean(),
  trackCount: count,
  sceneCount: count,
  returnTrackCount: count,
  sceneNames: z.array(z.string()),
  returnTracks: z.array(z.object({ id: z.string(), name: z.string() })),
});

const summary = z.object({
  id: z.string(),
  index: count,
  name: z.string(),
  type: z.enum(['midi', 'audio', 'group', 'return', 'master']),
  instruments: z.array(z.string()),
});

export const trackPageSchema = z.object({ total: count, tracks: z.array(summary) });

export const trackSchema = summary.extend({
  clips: z.array(z.object({ slotIndex: count, name: z.string(), lengthBeats: z.number() })),
  devices: z.array(
    z.object({
      index: count,
      name: z.string(),
      className: z.string(),
      type: z.enum(['instrument', 'audio_effect', 'midi_effect', 'unknown']),
      chains: z.array(z.object({ name: z.string(), devices: z.array(z.string()) })),
    }),
  ),
});

export const parameterPageSchema = z.object({
  total: count,
  parameters: z.array(
    z.object({
      index: count,
      name: z.string(),
      value: z.number().nullable(),
      min: z.number().nullable(),
      max: z.number().nullable(),
    }),
  ),
});

export const probeSchema = z.object({
  python: z.string(),
  platform: z.string(),
  hasUnixSockets: z.boolean(),
  live: helloSchema,
  browserCategories: z.array(z.string()).optional(),
});

export const notePageSchema = z.object({
  total: count,
  notes: z.array(
    z.object({
      pitch: z.int().min(0).max(127),
      start: z.number(),
      duration: z.number(),
      velocity: z.number(),
      muted: z.boolean(),
    }),
  ),
});

export const browserPageSchema = z.object({
  total: count,
  items: z.array(
    z.object({
      index: count,
      name: z.string(),
      isFolder: z.boolean(),
      isLoadable: z.boolean(),
      isDevice: z.boolean(),
    }),
  ),
});
