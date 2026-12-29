import {
  StudioMateError,
  type AbletonAdapter,
  type LibraryMatch,
  type TrackDetails,
  type TrackSummary,
} from '@studiomate/contracts';
import type { Note } from '@studiomate/music';
import { beatsPerBar } from './music.js';

/** The reads a workflow may do: never a change. */
export type LiveReader = Pick<
  AbletonAdapter,
  | 'getLiveSet'
  | 'getTransport'
  | 'listTracks'
  | 'getTrack'
  | 'getClipNotes'
  | 'searchLibrary'
  | 'getDeviceParameters'
  | 'getCapabilities'
>;

/** What a workflow sees of Live, with the reads it needs and nothing else. */
export class WorkflowContext {
  private tracks: TrackSummary[] | null = null;

  constructor(
    readonly live: LiveReader,
    readonly signal: AbortSignal,
  ) {}

  async allTracks(): Promise<TrackSummary[]> {
    if (this.tracks) return this.tracks;
    const tracks: TrackSummary[] = [];
    let total = Infinity;
    while (tracks.length < total) {
      const page = await this.live.listTracks(tracks.length, 50, this.signal);
      total = page.total;
      if (page.tracks.length === 0) break;
      tracks.push(...page.tracks);
    }
    this.tracks = tracks;
    return tracks;
  }

  /** By id, or by name ignoring case. Names are data: only compared, never followed. */
  async findTrack(wanted: string): Promise<TrackDetails> {
    const tracks = await this.allTracks();
    const key = wanted.trim().toLocaleLowerCase('es');
    const found =
      tracks.find((track) => track.id === wanted) ??
      tracks.find((track) => track.name.trim().toLocaleLowerCase('es') === key);
    if (!found) {
      const names = tracks.map((track) => track.name).join(', ');
      throw new StudioMateError('NOT_FOUND', `No track named "${wanted}". Tracks: ${names}`);
    }
    return this.live.getTrack(found.id, this.signal);
  }

  async beatsPerBar(): Promise<number> {
    const { numerator, denominator } = (await this.live.getTransport(this.signal)).timeSignature;
    return beatsPerBar(numerator, denominator);
  }

  async sceneCount(): Promise<number> {
    return (await this.live.getLiveSet(this.signal)).sceneCount;
  }

  /** Free scenes of a track, in order, up to `count`. */
  async freeSlots(track: TrackDetails, count: number): Promise<number[]> {
    const used = new Set(track.clips.map((clip) => clip.slotIndex));
    const scenes = await this.sceneCount();
    const free = Array.from({ length: scenes }, (_, index) => index).filter(
      (index) => !used.has(index),
    );
    if (free.length < count) {
      throw new StudioMateError(
        'CONFLICT',
        `"${track.name}" has ${String(free.length)} free scene(s); ${String(count)} needed. Nothing is overwritten.`,
      );
    }
    return free.slice(0, count);
  }

  /** Every note of a Session clip (pages of 256). */
  async clipNotes(
    track: TrackDetails,
    slotIndex: number,
  ): Promise<{ notes: Note[]; lengthBeats: number }> {
    const clip = track.clips.find((entry) => entry.slotIndex === slotIndex);
    if (!clip)
      throw new StudioMateError(
        'NOT_FOUND',
        `"${track.name}" has no clip in scene ${String(slotIndex + 1)}`,
      );
    if (clip.isMidi === false)
      throw new StudioMateError('INVALID_ARGUMENTS', 'That clip is audio, not MIDI');
    const notes: Note[] = [];
    let total = Infinity;
    while (notes.length < total) {
      const page = await this.live.getClipNotes(
        track.id,
        slotIndex,
        notes.length,
        256,
        this.signal,
      );
      total = page.total;
      if (page.notes.length === 0) break;
      for (const note of page.notes) {
        if (note.muted) continue; // a muted note is the person's choice: not copied as sound
        notes.push({
          pitch: note.pitch,
          start: note.start,
          duration: note.duration,
          velocity: note.velocity,
        });
      }
      if (page.notes.length < 256) break;
    }
    return { notes, lengthBeats: clip.lengthBeats };
  }

  /** The first loadable native item for a query: sounds (presets) first, then instruments. */
  async findInstrument(query: string): Promise<LibraryMatch> {
    for (const category of ['sounds', 'instruments', 'drums'] as const) {
      const { matches } = await this.live.searchLibrary(category, query, 10, this.signal);
      const found = matches.find((match) => match.isLoadable);
      if (found) return found;
    }
    throw new StudioMateError('NOT_FOUND', `No native instrument or sound matches "${query}"`);
  }
}
