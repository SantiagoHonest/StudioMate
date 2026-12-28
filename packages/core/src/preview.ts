import { StudioMateError, type AbletonAdapter, type OperationName } from '@studiomate/contracts';
import type { ChangePreview } from './approvals.js';

/** Beats per bar in Live's unit (quarter notes): 6/8 is 3 beats, 7/4 is 7. */
export const beatsPerBar = (numerator: number, denominator: number): number =>
  (numerator * 4) / denominator;

/** How many empty slots to name in an error, so the model can pick one. */
const LISTED_FREE_SLOTS = 8;

/**
 * Rejects, before a proposal exists, a change Live would refuse anyway: the person should never
 * approve something that cannot work. Live checks again when the change is applied.
 */
export async function checkPreconditions(
  operation: OperationName,
  input: Record<string, unknown>,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<void> {
  if (operation === 'set_tempo') {
    const { isPlaying, isRecording } = await adapter.getTransport(signal);
    if (isPlaying || isRecording) {
      throw new StudioMateError(
        'CONFLICT',
        'Live is playing: ask the user to stop the transport first',
      );
    }
  }
  if (operation === 'create_empty_midi_clip') {
    const slotIndex = Number(input.slotIndex);
    const track = await adapter.getTrack(String(input.trackId), signal);
    if (track.type !== 'midi') {
      throw new StudioMateError('CONFLICT', 'MIDI clips can only go on a MIDI track');
    }
    const { sceneCount } = await adapter.getLiveSet(signal);
    const used = new Set(track.clips.map((clip) => clip.slotIndex));
    const free = Array.from({ length: sceneCount }, (_, index) => index).filter(
      (index) => !used.has(index),
    );
    if (slotIndex >= sceneCount || used.has(slotIndex)) {
      const listed = free.slice(0, LISTED_FREE_SLOTS).join(', ') || 'none';
      throw new StudioMateError(
        'CONFLICT',
        `slotIndex ${slotIndex} is ${used.has(slotIndex) ? 'not empty' : 'out of range'}. ` +
          `Empty slotIndex values on this track: ${listed} (slotIndex 0 is scene 1 in Live).`,
      );
    }
  }
}

/** Before and after, as the person will review them. Reads only. */
export async function previewChange(
  operation: OperationName,
  input: Record<string, unknown>,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<ChangePreview[]> {
  if (operation === 'set_tempo') {
    const { tempo } = await adapter.getTransport(signal);
    return [{ field: 'tempo', before: tempo, after: Number(input.tempo) }];
  }
  if (operation === 'create_midi_track') {
    const { trackCount } = await adapter.getLiveSet(signal);
    return [
      { field: 'trackCount', before: trackCount, after: trackCount + 1 },
      {
        field: 'trackName',
        before: null,
        after: typeof input.name === 'string' ? input.name : null,
      },
    ];
  }
  if (operation === 'create_empty_midi_clip') {
    const track = await adapter.getTrack(String(input.trackId), signal);
    const { timeSignature } = await adapter.getTransport(signal);
    const bars = Number(input.lengthBars);
    return [
      { field: 'track', before: track.name, after: track.name },
      { field: 'slot', before: 'empty', after: Number(input.slotIndex) },
      { field: 'lengthBars', before: null, after: bars },
      {
        field: 'lengthBeats',
        before: null,
        after: bars * beatsPerBar(timeSignature.numerator, timeSignature.denominator),
      },
    ];
  }
  return [];
}
