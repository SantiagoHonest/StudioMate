import { StudioMateError, type SessionWorkflow } from '@studiomate/contracts';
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
