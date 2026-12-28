/**
 * Notes as Ableton Live stores them in a clip. Times are in beats (a beat is a quarter note);
 * pitch 60 is C3 in Live's naming.
 */
export interface Note {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
  /** Live 11+: chance the note plays, 0–1. Omitted means always. */
  probability?: number;
  /** Live 11+: random velocity range added on playback, -127–127. */
  velocityDeviation?: number;
}

export const PITCH_MIN = 0;
export const PITCH_MAX = 127;
export const VELOCITY_MIN = 1;
export const VELOCITY_MAX = 127;

/** Rounds times so repeated arithmetic never leaves 0.30000000000000004 in a clip. */
export const roundTime = (value: number): number => Math.round(value * 1e6) / 1e6;

export const clampVelocity = (velocity: number): number =>
  Math.min(VELOCITY_MAX, Math.max(VELOCITY_MIN, Math.round(velocity)));

export const isMidiPitch = (pitch: number): boolean =>
  Number.isInteger(pitch) && pitch >= PITCH_MIN && pitch <= PITCH_MAX;

/** By start, then pitch: the order Live shows and the order tests compare. */
export const sortNotes = (notes: readonly Note[]): Note[] =>
  [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);

/** Last moment any note sounds, in beats. */
export const notesEnd = (notes: readonly Note[]): number =>
  notes.reduce((end, note) => Math.max(end, note.start + note.duration), 0);

/**
 * Keeps notes inside [0, length): later ones are dropped, long ones shortened so the loop
 * closes cleanly and nothing rings into the next repetition.
 */
export function fitToLength(notes: readonly Note[], length: number): Note[] {
  return notes
    .filter((note) => note.start >= 0 && note.start < length - 1e-9)
    .map((note) => ({
      ...note,
      duration: roundTime(Math.min(note.duration, length - note.start)),
    }));
}

/**
 * Same pitch sounding twice at once is something Live merges unpredictably: an earlier note
 * is cut where the next one of the same pitch starts.
 */
export function removeOverlaps(notes: readonly Note[]): Note[] {
  const sorted = sortNotes(notes);
  const lastByPitch = new Map<number, Note>();
  const result: Note[] = [];
  for (const note of sorted) {
    const previous = lastByPitch.get(note.pitch);
    if (previous && previous.start + previous.duration > note.start) {
      if (note.start - previous.start < 1e-6) continue; // the same note twice: keep one
      previous.duration = roundTime(note.start - previous.start);
    }
    const copy = { ...note };
    result.push(copy);
    lastByPitch.set(note.pitch, copy);
  }
  return result;
}
