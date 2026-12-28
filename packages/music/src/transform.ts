import { musicError } from './errors.js';
import {
  clampVelocity,
  fitToLength,
  isMidiPitch,
  notesEnd,
  roundTime,
  sortNotes,
  type Note,
} from './notes.js';
import { metricWeight } from './rhythm.js';
import { seededRandom } from './random.js';
import { diatonicShift, type Key } from './scales.js';

/** Every function returns new notes: the originals are never changed. */

export function transpose(notes: readonly Note[], semitones: number): Note[] {
  return notes.map((note) => {
    const pitch = note.pitch + semitones;
    if (!isMidiPitch(pitch))
      throw musicError(`Transposing by ${String(semitones)} leaves the MIDI range`);
    return { ...note, pitch };
  });
}

/** In the key: each note moves by scale steps (a third up is 2 steps). */
export function transposeDiatonic(notes: readonly Note[], key: Key, steps: number): Note[] {
  return notes.map((note) => {
    const pitch = diatonicShift(key, note.pitch, steps);
    if (!isMidiPitch(pitch)) throw musicError('The diatonic shift leaves the MIDI range');
    return { ...note, pitch };
  });
}

/** Whole octaves toward a register, keeping the shape: the centre lands nearest `target`. */
export function moveToRegister(notes: readonly Note[], target: number): Note[] {
  if (notes.length === 0) return [];
  const centre = notes.reduce((sum, note) => sum + note.pitch, 0) / notes.length;
  const octaves = Math.round((target - centre) / 12);
  return transpose(notes, octaves * 12);
}

/** Mirror the melody around an axis pitch (default: its first note). Chromatic, or in a key. */
export function invert(notes: readonly Note[], axis?: number, key?: Key): Note[] {
  const sorted = sortNotes(notes);
  const pivot = axis ?? sorted[0]?.pitch ?? 60;
  return sorted.map((note) => {
    const mirrored = key ? diatonicMirror(key, pivot, note.pitch) : 2 * pivot - note.pitch;
    if (!isMidiPitch(mirrored)) throw musicError('The inversion leaves the MIDI range');
    return { ...note, pitch: mirrored };
  });
}

function diatonicMirror(key: Key, pivot: number, pitch: number): number {
  // Count scale steps from the pivot, then take as many the other way.
  let steps = 0;
  const direction = pitch >= pivot ? 1 : -1;
  let current = pivot;
  while ((direction > 0 && current < pitch) || (direction < 0 && current > pitch)) {
    current = diatonicShift(key, current, direction);
    steps += direction;
    if (Math.abs(steps) > 60) break;
  }
  return diatonicShift(key, pivot, -steps);
}

/** Backwards in time within the length: the last note becomes the first. */
export function retrograde(notes: readonly Note[], lengthBeats: number): Note[] {
  return sortNotes(
    notes.map((note) => ({
      ...note,
      start: roundTime(Math.max(0, lengthBeats - note.start - note.duration)),
    })),
  );
}

/** Augmentation (factor > 1) or diminution (< 1) of starts and lengths. */
export function scaleTime(notes: readonly Note[], factor: number): Note[] {
  if (!(factor > 0) || factor > 8) throw musicError('Time factor must be in (0, 8]');
  return notes.map((note) => ({
    ...note,
    start: roundTime(note.start * factor),
    duration: roundTime(note.duration * factor),
  }));
}

/** Rotate in time inside a loop: what passes the end comes back at the start. */
export function displace(notes: readonly Note[], beats: number, lengthBeats: number): Note[] {
  return sortNotes(
    notes.map((note) => ({
      ...note,
      start: roundTime((((note.start + beats) % lengthBeats) + lengthBeats) % lengthBeats),
      duration: Math.min(note.duration, lengthBeats),
    })),
  ).map((note) => ({
    ...note,
    duration: roundTime(Math.min(note.duration, lengthBeats - note.start)),
  }));
}

/**
 * Fewer notes, keeping the strong ones: notes on weak positions go first, chosen with the seed.
 * `keep` is the fraction of note onsets kept (0–1); chords stay whole.
 */
export function thin(
  notes: readonly Note[],
  keep: number,
  beatsInBar: number,
  seed: number,
): Note[] {
  if (keep < 0 || keep > 1) throw musicError('keep must be 0-1');
  const random = seededRandom(seed);
  const onsets = [...new Set(notes.map((note) => roundTime(note.start)))];
  const ranked = onsets
    .map((start) => ({
      start,
      score: metricWeight(start % beatsInBar, beatsInBar) + random() * 0.9,
    }))
    .sort((a, b) => b.score - a.score);
  const kept = new Set(
    ranked.slice(0, Math.max(1, Math.round(onsets.length * keep))).map((entry) => entry.start),
  );
  return sortNotes(notes.filter((note) => kept.has(roundTime(note.start))));
}

/** Silences: some onsets (never the first) become rests, by seed. */
export function addRests(notes: readonly Note[], probability: number, seed: number): Note[] {
  const random = seededRandom(seed);
  const onsets = [...new Set(notes.map((note) => roundTime(note.start)))].sort((a, b) => a - b);
  const silenced = new Set(onsets.slice(1).filter(() => random() < probability));
  return notes.filter((note) => !silenced.has(roundTime(note.start)));
}

/** More notes: each long note is split in repeated hits of `gridBeats`, softer after the first. */
export function thicken(notes: readonly Note[], gridBeats: number): Note[] {
  return sortNotes(
    notes.flatMap((note) => {
      const count = Math.max(1, Math.floor(note.duration / gridBeats + 1e-6));
      return Array.from({ length: count }, (_, index) => ({
        ...note,
        start: roundTime(note.start + index * gridBeats),
        duration: roundTime(count === 1 ? note.duration : gridBeats * 0.9),
        velocity: clampVelocity(index === 0 ? note.velocity : note.velocity * 0.8),
      }));
    }),
  );
}

/** A copy repeated `times` back to back: a 2-bar clip becomes 4 or 8 bars. */
export function repeat(notes: readonly Note[], lengthBeats: number, times: number): Note[] {
  return Array.from({ length: times }, (_, index) =>
    notes.map((note) => ({ ...note, start: roundTime(note.start + index * lengthBeats) })),
  ).flat();
}

export type VariationKind = 'rhythmic' | 'melodic' | 'density' | 'register';

export interface Variation {
  kind: VariationKind;
  /** What changed, in plain words for the plan card. */
  description: string;
  notes: Note[];
}

/**
 * Comparable alternatives of a clip, each a copy: the seed picks among safe transformations,
 * so asking again with the same seed gives the same set.
 */
export function variations(
  notes: readonly Note[],
  options: {
    kind: VariationKind;
    count: number;
    lengthBeats: number;
    beatsInBar: number;
    seed: number;
    key?: Key;
  },
): Variation[] {
  const { kind, count, lengthBeats, beatsInBar, seed, key } = options;
  if (count < 1 || count > 8) throw musicError('Count must be 1-8');
  const result: Variation[] = [];
  for (let index = 0; index < count; index++) {
    const variant = seed + index * 7919;
    const random = seededRandom(variant);
    let changed: Note[];
    let description: string;
    switch (kind) {
      case 'rhythmic': {
        const shift = [0.25, 0.5, -0.25, 0.75][index % 4] ?? 0.25;
        changed = displace(
          thin(notes, 0.75 + random() * 0.2, beatsInBar, variant),
          shift,
          lengthBeats,
        );
        description = `rhythm displaced by ${String(shift)} beat, about ${String(Math.round((1 - changed.length / Math.max(1, notes.length)) * 100))}% fewer notes`;
        break;
      }
      case 'melodic': {
        const shapes = key
          ? [
              () => invert(notes, undefined, key),
              () => transposeDiatonic(notes, key, 2),
              () => transposeDiatonic(notes, key, -2),
            ]
          : [() => invert(notes), () => transpose(notes, 5), () => transpose(notes, -5)];
        const names = [
          'inverted around its first note',
          'a third higher in the key',
          'a third lower in the key',
        ];
        changed = (shapes[index % shapes.length] ?? shapes[0])?.() ?? [...notes];
        description = names[index % names.length] ?? 'melodic variation';
        break;
      }
      case 'density': {
        const keep = [0.5, 0.65, 0.8, 0.35][index % 4] ?? 0.5;
        changed = thin(notes, keep, beatsInBar, variant);
        description = `${String(Math.round(keep * 100))}% of the onsets, strong beats kept`;
        break;
      }
      case 'register': {
        const octaves = [-1, 1, -2, 2][index % 4] ?? -1;
        changed = transpose(notes, octaves * 12);
        description = `${String(Math.abs(octaves))} octave(s) ${octaves < 0 ? 'lower' : 'higher'}`;
        break;
      }
    }
    result.push({ kind, description, notes: fitToLength(changed, lengthBeats) });
  }
  return result;
}

/** Numbers to compare two versions of a clip side by side. */
export function compareNotes(a: readonly Note[], b: readonly Note[], lengthBeats: number) {
  const onsets = (notes: readonly Note[]) => new Set(notes.map((note) => roundTime(note.start)));
  const keyOf = (note: Note) => `${String(note.pitch)}@${String(roundTime(note.start))}`;
  const aKeys = new Set(a.map(keyOf));
  const shared = b.filter((note) => aKeys.has(keyOf(note))).length;
  const aOnsets = onsets(a);
  const bOnsets = onsets(b);
  const sharedOnsets = [...bOnsets].filter((start) => aOnsets.has(start)).length;
  const union = new Set([...aOnsets, ...bOnsets]).size || 1;
  return {
    notes: [a.length, b.length] as const,
    notesPerBeat: [roundTime(a.length / lengthBeats), roundTime(b.length / lengthBeats)] as const,
    sharedNotes: shared,
    /** Jaccard similarity of onsets, 0–1. */
    rhythmSimilarity: roundTime(sharedOnsets / union),
    range: [rangeOf(a), rangeOf(b)] as const,
    end: [roundTime(notesEnd(a)), roundTime(notesEnd(b))] as const,
  };
}

const rangeOf = (notes: readonly Note[]) =>
  notes.length === 0
    ? null
    : { low: Math.min(...notes.map((n) => n.pitch)), high: Math.max(...notes.map((n) => n.pitch)) };
