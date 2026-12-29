/**
 * Importing into the Arrangement (Remote Script 0.5). Each clip is created together with its
 * content where its track has no clip yet: existing material is never edited or covered.
 */
import { StudioMateError, type ArrangementClip, type MidiNote } from '@studiomate/contracts';
import { barsToBeats } from './music.js';
import type { Specs, WriteContext } from './write-specs.js';

type ImportOperation = 'import_midi_clip' | 'import_audio_clip';

export const NEEDS_SCRIPT_05 =
  'This needs StudioMate Remote Script 0.5 in Live; the installed one is older. Update it from StudioMate Desktop.';

const conflict = (message: string) => new StudioMateError('CONFLICT', message);

export function arrangementClips(
  trackId: string,
  { adapter, signal }: WriteContext,
): Promise<ArrangementClip[]> {
  if (!adapter.getArrangementClips) throw new StudioMateError('UNSUPPORTED', NEEDS_SCRIPT_05);
  return adapter.getArrangementClips(trackId, signal);
}

/** Where a clip would go, in beats of the current time signature. */
async function placeOf(startBar: number, lengthBeats: number, { adapter, signal }: WriteContext) {
  const { timeSignature } = await adapter.getTransport(signal);
  const start = barsToBeats(startBar - 1, timeSignature);
  return { start, end: start + lengthBeats, timeSignature };
}

async function assertFreeRange(trackId: string, start: number, end: number, context: WriteContext) {
  const taken = (await arrangementClips(trackId, context)).find(
    (clip) => clip.startBeats < end - 1e-6 && clip.endBeats > start + 1e-6,
  );
  if (taken) {
    throw conflict(
      `That track already has a clip there in the Arrangement ("${taken.name}"): nothing was changed`,
    );
  }
}

async function assertTrackType(trackId: string, type: 'midi' | 'audio', context: WriteContext) {
  const details = await context.adapter.getTrack(trackId, context.signal);
  if (details.type !== type) {
    throw conflict(
      type === 'midi' ? 'MIDI parts go on a MIDI track' : 'Audio files go on an audio track',
    );
  }
  return details;
}

async function createdAt(trackId: string, start: number, context: WriteContext) {
  const clip = (await arrangementClips(trackId, context)).find(
    (candidate) => Math.abs(candidate.startBeats - start) < 1e-3,
  );
  if (!clip)
    throw new StudioMateError(
      'OUTCOME_UNKNOWN',
      'The clip was not found in the Arrangement after creating it',
    );
  return clip;
}

const range = (startBar: number, lengthBars: number) =>
  lengthBars > 1
    ? `bars ${String(startBar)}–${String(startBar + lengthBars - 1)}`
    : `bar ${String(startBar)}`;

export const IMPORT_WRITE_SPECS: Pick<Specs, ImportOperation> = {
  import_midi_clip: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, startBar, lengthBars, notes }, context) => {
      await assertTrackType(trackId, 'midi', context);
      const { timeSignature } = await context.adapter.getTransport(context.signal);
      const length = barsToBeats(lengthBars, timeSignature);
      if (notes.some((note) => note.start >= length))
        throw conflict('A note starts after the end of the clip');
      const { start, end } = await placeOf(startBar, length, context);
      await assertFreeRange(trackId, start, end, context);
    },
    preview: async ({ trackId, startBar, lengthBars, notes }, context) => [
      {
        field: 'track',
        before: (await context.adapter.getTrack(trackId, context.signal)).name,
        after: null,
      },
      { field: 'arrangement', before: 'empty', after: range(startBar, lengthBars) },
      { field: 'notes', before: 0, after: notes.length },
    ],
    change: async ({ trackId, startBar, lengthBars, notes, name }, context) => {
      const { timeSignature } = await context.adapter.getTransport(context.signal);
      const lengthBeats = barsToBeats(lengthBars, timeSignature);
      const { start } = await placeOf(startBar, lengthBeats, context);
      const resolved: MidiNote[] = notes.map((note) => ({ ...note, muted: false }));
      return {
        kind: 'import_midi_clip',
        trackId,
        startBeats: start,
        lengthBeats,
        notes: resolved,
        name,
      };
    },
    result: async ({ trackId, startBar, lengthBars, notes }, _applied, context) => {
      const { start } = await placeOf(startBar, 0, context);
      const clip = await createdAt(trackId, start, context);
      if (clip.noteCount !== null && clip.noteCount !== notes.length) {
        throw new StudioMateError(
          'OUTCOME_UNKNOWN',
          `The clip has ${String(clip.noteCount)} notes, not ${String(notes.length)}`,
        );
      }
      return { trackId, startBar, lengthBars, name: clip.name, noteCount: clip.noteCount };
    },
  },

  import_audio_clip: {
    tracks: ({ trackId }) => [trackId],
    check: async ({ trackId, startBar, lengthBeats }, context) => {
      await assertTrackType(trackId, 'audio', context);
      const { start, end } = await placeOf(startBar, lengthBeats, context);
      await assertFreeRange(trackId, start, end, context);
    },
    preview: async ({ trackId, startBar, file }, context) => [
      {
        field: 'track',
        before: (await context.adapter.getTrack(trackId, context.signal)).name,
        after: null,
      },
      { field: 'arrangement', before: 'empty', after: `from bar ${String(startBar)}` },
      { field: 'file', before: null, after: file },
    ],
    change: async ({ trackId, importId, file, startBar, lengthBeats, name }, context) => {
      const { start } = await placeOf(startBar, lengthBeats, context);
      return {
        kind: 'import_audio_clip',
        trackId,
        importId,
        file,
        startBeats: start,
        lengthBeats,
        name,
      };
    },
    result: async ({ trackId, startBar, file }, _applied, context) => {
      const { start } = await placeOf(startBar, 0, context);
      const clip = await createdAt(trackId, start, context);
      if (clip.warping === true) {
        throw new StudioMateError(
          'OUTCOME_UNKNOWN',
          'The audio clip was created with Warp on: check its timing in Live',
        );
      }
      return { trackId, startBar, file, name: clip.name, warping: clip.warping };
    },
  },
};
