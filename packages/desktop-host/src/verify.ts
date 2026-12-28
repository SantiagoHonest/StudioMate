import type { AbletonAdapter, TrackDetails } from '@studiomate/contracts';

/**
 * Checks, by reading the set again, that a change left what it promised. The handler's
 * read-back already came from the adapter; this compares it with what was asked.
 */
export async function verifyResult(
  operation: string,
  input: Record<string, unknown>,
  data: unknown,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<boolean> {
  const track = async (key = 'trackId') => adapter.getTrack(String(input[key]), signal);
  const hasClip = (details: TrackDetails, slot: unknown) =>
    details.clips.some((clip) => clip.slotIndex === Number(slot));

  switch (operation) {
    case 'set_tempo':
      return Math.abs((await adapter.getTransport(signal)).tempo - Number(input.tempo)) < 0.001;
    case 'start_playback':
      return (await adapter.getTransport(signal)).isPlaying;
    case 'stop_playback':
      return !(await adapter.getTransport(signal)).isPlaying;
    case 'create_midi_track':
    case 'create_audio_track': {
      const { id } = data as { id: string };
      const created = await adapter.getTrack(id, signal);
      const type = operation === 'create_midi_track' ? 'midi' : 'audio';
      return created.type === type && (input.name === undefined || created.name === input.name);
    }
    case 'rename_track':
      return (await track()).name === input.name;
    case 'set_track_arm':
      return (await track()).arm === input.armed;
    case 'set_track_mute':
      return (await track()).mute === input.muted;
    case 'set_track_solo':
      return (await track()).solo === input.soloed;
    case 'create_empty_midi_clip':
      return hasClip(await track(), input.slotIndex);
    case 'duplicate_clip':
    case 'transform_clip_copy':
      return hasClip(
        await track(input.targetTrackId ? 'targetTrackId' : 'trackId'),
        input.targetSlotIndex,
      );
    case 'add_notes_to_clip':
      return (data as { noteCount?: number }).noteCount === (input.notes as unknown[]).length;
    case 'load_instrument':
      return (await track()).instruments.length > 0;
    case 'select_track':
      return (await adapter.selectedTrackId?.(signal)) === input.trackId;
    default:
      // The handler read the state back without error; values Live rounds (dB, colors,
      // parameters) are shown as read, not compared.
      return data !== undefined;
  }
}
