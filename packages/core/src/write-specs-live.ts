/**
 * Changes for playing live (Remote Script 0.4): session settings, locators, scenes, stopping
 * clips, monitoring and Capture MIDI. Same shape as the rest of WRITE_SPECS.
 */
import { StudioMateError, type SessionSettings, type TrackRouting } from '@studiomate/contracts';
import { barsToBeats, beatsToBars } from './music.js';
import type { Specs, WriteContext } from './write-specs.js';

type LiveOperation =
  | 'set_time_signature'
  | 'set_launch_quantization'
  | 'set_record_quantization'
  | 'set_metronome'
  | 'add_locator'
  | 'rename_scene'
  | 'stop_track_clips'
  | 'stop_all_clips'
  | 'set_track_monitoring'
  | 'capture_midi';

export const NEEDS_SCRIPT_04 =
  'This needs StudioMate Remote Script 0.4 in Live; the installed one is older. Update it from StudioMate Desktop.';

const conflict = (message: string) => new StudioMateError('CONFLICT', message);
const onOff = (value: boolean | null) => (value === null ? null : value ? 'on' : 'off');

export function sessionSettings({ adapter, signal }: WriteContext): Promise<SessionSettings> {
  if (!adapter.getSessionSettings) throw new StudioMateError('UNSUPPORTED', NEEDS_SCRIPT_04);
  return adapter.getSessionSettings(signal);
}

export function trackRouting(
  trackId: string,
  { adapter, signal }: WriteContext,
): Promise<TrackRouting> {
  if (!adapter.getTrackRouting) throw new StudioMateError('UNSUPPORTED', NEEDS_SCRIPT_04);
  return adapter.getTrackRouting(trackId, signal);
}

const transport = ({ adapter, signal }: WriteContext) => adapter.getTransport(signal);

async function locatorBar(bar: number, context: WriteContext) {
  const { timeSignature } = await transport(context);
  return barsToBeats(bar - 1, timeSignature);
}

export const LIVE_WRITE_SPECS: Pick<Specs, LiveOperation> = {
  set_time_signature: {
    preview: async ({ numerator, denominator }, context) => {
      const { timeSignature } = await transport(context);
      return [
        {
          field: 'timeSignature',
          before: `${timeSignature.numerator}/${timeSignature.denominator}`,
          after: `${numerator}/${denominator}`,
        },
      ];
    },
    change: ({ numerator, denominator }) =>
      Promise.resolve({ kind: 'set_time_signature', numerator, denominator }),
    result: (_input, _applied, context) => transport(context),
  },

  set_launch_quantization: {
    preview: async ({ value }, context) => [
      {
        field: 'launchQuantization',
        before: (await sessionSettings(context)).launchQuantization,
        after: value,
      },
    ],
    change: ({ value }) => Promise.resolve({ kind: 'set_quantization', target: 'launch', value }),
    result: (_input, _applied, context) => sessionSettings(context),
  },

  set_record_quantization: {
    preview: async ({ value }, context) => [
      {
        field: 'recordQuantization',
        before: (await sessionSettings(context)).recordQuantization,
        after: value,
      },
    ],
    change: ({ value }) => Promise.resolve({ kind: 'set_quantization', target: 'record', value }),
    result: (_input, _applied, context) => sessionSettings(context),
  },

  set_metronome: {
    preview: async ({ enabled }, context) => [
      {
        field: 'metronome',
        before: onOff((await sessionSettings(context)).metronome),
        after: onOff(enabled),
      },
    ],
    change: ({ enabled }) => Promise.resolve({ kind: 'set_metronome', enabled }),
    result: (_input, _applied, context) => sessionSettings(context),
  },

  add_locator: {
    check: async ({ bar }, context) => {
      const timeBeats = await locatorBar(bar, context);
      const { locators } = await sessionSettings(context);
      if (locators.some((locator) => locator.timeBeats === timeBeats)) {
        throw conflict(`There is already a locator at bar ${bar}`);
      }
    },
    preview: async ({ bar, name }, context) => {
      const { locators } = await sessionSettings(context);
      return [
        { field: 'locators', before: locators.length, after: locators.length + 1 },
        { field: 'locator', before: null, after: `bar ${bar}${name ? `: ${name}` : ''}` },
      ];
    },
    change: async ({ bar, name }, context) => ({
      kind: 'add_locator',
      timeBeats: await locatorBar(bar, context),
      name,
    }),
    result: async (_input, _applied, context) => {
      const [{ locators }, { timeSignature }] = await Promise.all([
        sessionSettings(context),
        transport(context),
      ]);
      return {
        locators: locators.map((locator) => ({
          ...locator,
          bar:
            locator.timeBeats === null ? null : beatsToBars(locator.timeBeats, timeSignature) + 1,
        })),
      };
    },
  },

  rename_scene: {
    check: async ({ sceneIndex }, { adapter, signal }) => {
      if (sceneIndex >= (await adapter.getLiveSet(signal)).sceneCount) {
        throw new StudioMateError('NOT_FOUND', `There is no scene ${sceneIndex + 1}`);
      }
    },
    preview: async ({ sceneIndex, name }, { adapter, signal }) => [
      {
        field: `scene ${sceneIndex + 1}`,
        before: (await adapter.getLiveSet(signal)).sceneNames[sceneIndex] ?? null,
        after: name,
      },
    ],
    change: ({ sceneIndex, name }) => Promise.resolve({ kind: 'rename_scene', sceneIndex, name }),
    result: (_input, _applied, { adapter, signal }) => adapter.getLiveSet(signal),
  },

  stop_track_clips: {
    tracks: ({ trackId }) => [trackId],
    preview: async ({ trackId }, { adapter, signal }) => [
      { field: 'clips', before: (await adapter.getTrack(trackId, signal)).name, after: 'stopped' },
    ],
    change: ({ trackId }) => Promise.resolve({ kind: 'stop_track_clips', trackId }),
    result: (_input, _applied, context) => transport(context),
  },

  stop_all_clips: {
    preview: async (_input, context) => [
      {
        field: 'everything',
        before: (await transport(context)).isPlaying ? 'playing' : 'stopped',
        after: 'stopped',
      },
    ],
    change: () => Promise.resolve({ kind: 'stop_all' }),
    result: (_input, _applied, context) => transport(context),
  },

  set_track_monitoring: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId }, context) => {
      if (!(await trackRouting(trackId, context)).canBeArmed) {
        throw conflict('This track has no monitoring (only audio and MIDI tracks do)');
      }
    },
    preview: async ({ trackId, monitoring }, context) => [
      {
        field: 'monitoring',
        before: (await trackRouting(trackId, context)).monitoring,
        after: monitoring,
      },
    ],
    change: ({ trackId, monitoring }) =>
      Promise.resolve({ kind: 'set_track_monitoring', trackId, monitoring }),
    result: ({ trackId }, _applied, context) => trackRouting(trackId, context),
  },

  capture_midi: {
    check: async (_input, context) => {
      if ((await sessionSettings(context)).canCaptureMidi === false) {
        throw conflict('Live has nothing to capture: play something on an armed MIDI track first');
      }
    },
    preview: () =>
      Promise.resolve([{ field: 'capture', before: null, after: 'new clip from what was played' }]),
    change: () => Promise.resolve({ kind: 'capture_midi' }),
    result: (_input, _applied, { adapter, signal }) => adapter.getLiveSet(signal),
  },
};
