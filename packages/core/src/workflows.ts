import {
  StudioMateError,
  type ClipWorkflow,
  type LibraryMatch,
  type SessionWorkflow,
  type TrackDetails,
} from '@studiomate/contracts';
import { progressionNotes } from './music.js';
import type { PlanStepInput } from './plans.js';

/**
 * A new composition session as plan steps: tempo, then each new MIDI track with its empty clip,
 * then the track to play. New tracks are empty, so their scene 1 is always free; existing
 * material is never touched. The plan is validated like any other before anyone approves it.
 */
export function sessionPlanSteps(workflow: SessionWorkflow): PlanStepInput[] {
  const steps: PlanStepInput[] = [];
  if (workflow.tempo !== undefined) {
    steps.push({ id: 'tempo', operation: 'set_tempo', args: { tempo: workflow.tempo } });
  }
  workflow.tracks.forEach((name, index) => {
    const track = `track-${String(index + 1)}`;
    steps.push({ id: track, operation: 'create_midi_track', args: { name } });
    if (workflow.clipBars !== undefined) {
      steps.push({
        id: `${track}-clip`,
        operation: 'create_empty_midi_clip',
        args: {
          trackId: { $ref: `${track}.trackId` },
          slotIndex: 0,
          lengthBars: workflow.clipBars,
        },
      });
    }
  });
  if (workflow.armTrack !== undefined) {
    const index = indexOfName(workflow.tracks, workflow.armTrack);
    steps.push({
      id: 'arm',
      operation: 'set_track_arm',
      args: { trackId: { $ref: `track-${String(index + 1)}.trackId` }, armed: true },
    });
  }
  return steps;
}

function indexOfName(tracks: string[], name: string): number {
  const wanted = name.trim().toLocaleLowerCase('es');
  const index = tracks.findIndex((track) => track.trim().toLocaleLowerCase('es') === wanted);
  if (index < 0) {
    throw new StudioMateError(
      'INVALID_ARGUMENTS',
      `armTrack must be one of the new tracks: ${tracks.join(', ')}`,
    );
  }
  return index;
}

/** What Live holds now, read by the caller, for a chord clip. */
export interface ClipContext {
  track: TrackDetails;
  sceneCount: number;
  beatsPerBar: number;
  /** The native item to load, when one was asked for and the track has no instrument. */
  instrument: LibraryMatch | null;
}

/**
 * A chord progression in the first empty scene of a MIDI track: optionally a native instrument
 * (only on a track without one), a new clip, its notes and, if asked, launching it. Nothing
 * existing is overwritten: if every scene of the track is used, it says so.
 */
export function clipPlanSteps(workflow: ClipWorkflow, context: ClipContext): PlanStepInput[] {
  const { track, sceneCount, beatsPerBar, instrument } = context;
  if (track.type !== 'midi') {
    throw new StudioMateError('INVALID_ARGUMENTS', `"${track.name}" is not a MIDI track`);
  }
  const used = new Set(track.clips.map((clip) => clip.slotIndex));
  const slotIndex = Array.from({ length: sceneCount }, (_, index) => index).find(
    (index) => !used.has(index),
  );
  if (slotIndex === undefined) {
    throw new StudioMateError('CONFLICT', `Every scene of "${track.name}" has a clip`);
  }
  const target = { trackId: track.id, slotIndex };
  const steps: PlanStepInput[] = [];
  if (instrument) {
    steps.push({
      id: 'instrument',
      operation: 'load_instrument',
      args: {
        trackId: track.id,
        category: instrument.category,
        path: instrument.path,
        itemName: instrument.name,
      },
    });
  }
  steps.push(
    {
      id: 'clip',
      operation: 'create_empty_midi_clip',
      args: { ...target, lengthBars: workflow.bars, name: workflow.chords.join(' ').slice(0, 64) },
    },
    {
      id: 'notes',
      operation: 'add_notes_to_clip',
      args: { ...target, notes: progressionNotes(workflow.chords, workflow.bars * beatsPerBar) },
    },
  );
  if (workflow.play) steps.push({ id: 'play', operation: 'fire_clip', args: target });
  return steps;
}
