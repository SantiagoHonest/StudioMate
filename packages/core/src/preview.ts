import type { AbletonAdapter, OperationName } from '@studiomate/contracts';
import type { ChangePreview } from './approvals.js';

/** Beats per bar in Live's unit (quarter notes): 6/8 is 3 beats, 7/4 is 7. */
export const beatsPerBar = (numerator: number, denominator: number): number =>
  (numerator * 4) / denominator;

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
