import {
  LAUNCH_QUANTIZATIONS,
  MONITORING_STATES,
  RECORD_QUANTIZATIONS,
} from '@studiomate/contracts';
import * as z from 'zod/v4';

/** Everything coming from Live is untrusted input and is validated here. */
const count = z.int().min(0);

export const helloSchema = z.object({
  protocol: z.int(),
  scriptVersion: z.string(),
  sessionId: z.string(),
  liveVersion: z.string().nullable(),
  variant: z.string().nullable(),
  /** Absent in script 0.1.0, which cannot write. */
  writes: z.boolean().optional(),
  keyId: z.string().nullable().optional(),
  /** 0.4: change kinds and read methods this script knows. */
  changes: z.array(z.string()).optional(),
  reads: z.array(z.string()).optional(),
});

const level = z.number().nullable();

export const sessionSettingsSchema = z.object({
  timeSignature: z.object({ numerator: z.int().nullable(), denominator: z.int().nullable() }),
  launchQuantization: z.enum(LAUNCH_QUANTIZATIONS).nullable(),
  recordQuantization: z.enum(RECORD_QUANTIZATIONS).nullable(),
  metronome: z.boolean().nullable(),
  sessionRecord: z.boolean().nullable(),
  arrangementRecord: z.boolean().nullable(),
  arrangementOverdub: z.boolean().nullable().optional(),
  canCaptureMidi: z.boolean().nullable(),
  isPlaying: z.boolean().nullable(),
});

export const locatorsSchema = z.object({
  locators: z.array(z.object({ index: count, name: z.string(), timeBeats: level })),
});

export const performanceSchema = z.object({ averageCpu: level, peakCpu: level });

export const metersSchema = z.object({
  tracks: z.array(
    z.object({
      id: z.string(),
      left: level,
      right: level,
      playingSlot: z.int().nullable(),
      firedSlot: z.int().nullable(),
    }),
  ),
  master: z.object({ left: level, right: level }),
});

export const routingSchema = z.object({
  input: z.string().nullable(),
  inputChannel: z.string().nullable(),
  output: z.string().nullable(),
  monitoring: z.enum(MONITORING_STATES).nullable(),
  canBeArmed: z.boolean(),
  arm: z.boolean().nullable(),
});

export const arrangementClipsSchema = z.object({
  clips: z
    .array(
      z.object({
        name: z.string(),
        startBeats: z.number(),
        endBeats: z.number(),
        isAudio: z.boolean(),
        noteCount: z.int().min(0).nullable(),
        warping: z.boolean().nullable(),
      }),
    )
    .max(512),
});

export const pairBeginSchema = z.object({ word: z.string(), expiresIn: count });
export const pairFinishSchema = z.object({ keyId: z.string(), sessionId: z.string() });
export const lockSchema = z.object({ locked: z.literal(true) });
export const appliedSchema = z.object({ applied: z.boolean() });
/** Every change answers with a small object; the core reads the set again to verify it. */
export const changeSchema = z.record(z.string(), z.unknown());

export const overviewSchema = z.object({
  tempo: z.number(),
  numerator: z.int(),
  denominator: z.int(),
  isPlaying: z.boolean(),
  isRecording: z.boolean().optional(),
  setId: z.string().optional(),
  songTime: z.number().nullable().optional(),
  loop: z
    .object({ enabled: z.boolean(), start: z.number(), length: z.number() })
    .nullable()
    .optional(),
  selectedTrackId: z.string().nullable().optional(),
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
  color: z.string().nullable().optional(),
  mute: z.boolean().nullable().optional(),
  solo: z.boolean().nullable().optional(),
  arm: z.boolean().nullable().optional(),
});

export const trackPageSchema = z.object({ total: count, tracks: z.array(summary) });

export const trackSchema = summary.extend({
  clips: z.array(
    z.object({
      slotIndex: count,
      name: z.string(),
      lengthBeats: z.number(),
      isMidi: z.boolean().optional(),
      isPlaying: z.boolean().optional(),
    }),
  ),
  mixer: z
    .object({
      volume: z.string().nullable(),
      pan: z.string().nullable(),
      sends: z.array(z.object({ index: count, name: z.string(), display: z.string().nullable() })),
    })
    .nullable()
    .optional(),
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
      display: z.string().nullable().optional(),
      isQuantized: z.boolean().optional(),
      items: z.array(z.string()).optional(),
    }),
  ),
});

export const searchSchema = z.object({
  truncated: z.boolean(),
  matches: z.array(
    z.object({
      path: z.array(count),
      name: z.string(),
      isLoadable: z.boolean(),
      isDevice: z.boolean(),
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
