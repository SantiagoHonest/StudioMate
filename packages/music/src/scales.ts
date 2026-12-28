import { musicError } from './errors.js';
import { mod12, pitchClassName, pitchReadings, type Spelling } from './pitch.js';

/** Semitones from the tonic. Names in English; Spanish names are accepted by parseKey. */
export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  'harmonic-minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic-minor': [0, 2, 3, 5, 7, 9, 11],
  'major-pentatonic': [0, 2, 4, 7, 9],
  'minor-pentatonic': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
} as const satisfies Record<string, readonly number[]>;

export type Mode = keyof typeof MODES;

const MODE_WORDS: [RegExp, Mode][] = [
  [/^(major|maj|mayor|ionian|j[oó]nico|M)$/u, 'major'],
  [/^(minor|min|menor|m|aeolian|e[oó]lico)$/u, 'minor'],
  [/^(harmonic minor|menor arm[oó]nica|harm[oó]nica)$/u, 'harmonic-minor'],
  [/^(melodic minor|menor mel[oó]dica|mel[oó]dica)$/u, 'melodic-minor'],
  [/^(dorian|d[oó]rico)$/u, 'dorian'],
  [/^(phrygian|frigio)$/u, 'phrygian'],
  [/^(lydian|lidio)$/u, 'lydian'],
  [/^(mixolydian|mixolidio)$/u, 'mixolydian'],
  [/^(locrian|locrio)$/u, 'locrian'],
  [/^(major pentatonic|pentat[oó]nica mayor|pentatonic)$/u, 'major-pentatonic'],
  [/^(minor pentatonic|pentat[oó]nica menor)$/u, 'minor-pentatonic'],
  [/^(blues)$/u, 'blues'],
];

export interface Key {
  tonic: number;
  mode: Mode;
}

/** Flats for keys whose signature has flats, so "D minor" spells Bb, not A#. */
export function keySpelling({ tonic, mode }: Key): Spelling {
  const brightness: Partial<Record<Mode, number>> = {
    major: 0,
    lydian: 7,
    mixolydian: 5,
    dorian: 10,
    minor: 3,
    phrygian: 8,
    locrian: 1,
    'harmonic-minor': 3,
    'melodic-minor': 3,
    'minor-pentatonic': 3,
    'major-pentatonic': 0,
    blues: 3,
  };
  // The major key with the same signature: flats if it is F, Bb, Eb, Ab, Db or Gb.
  const relativeMajor = mod12(tonic + (brightness[mode] ?? 0));
  return [5, 10, 3, 8, 1, 6].includes(relativeMajor) ? 'flats' : 'sharps';
}

export function keyName(key: Key): string {
  return `${pitchClassName(key.tonic, keySpelling(key))} ${key.mode}`;
}

/**
 * "D minor", "Dm", "Re menor", "re m", "D dorian", "La menor armónica", "C", "Do mayor".
 * A bare tonic is major.
 */
export function parseKey(text: string): Key {
  const trimmed = text.trim();
  for (const reading of pitchReadings(trimmed)) {
    const rest = trimmed.slice(reading.length).trim();
    const words = rest === '' ? 'major' : rest;
    const lower = words === 'M' ? 'M' : words.toLowerCase();
    const found = MODE_WORDS.find(([pattern]) => pattern.test(lower));
    if (found) return { tonic: reading.pitchClass, mode: found[1] };
  }
  throw musicError(`Unknown key "${text}". Try "D minor" or "Re menor".`);
}

/** Pitch classes of the key, from the tonic. */
export const scalePitchClasses = ({ tonic, mode }: Key): number[] =>
  MODES[mode].map((step) => mod12(tonic + step));

export const inScale = (key: Key, pitch: number): boolean =>
  scalePitchClasses(key).includes(mod12(pitch));

/** The scale note at a degree (1-based, may exceed the octave): degree 9 is a ninth up. */
export function degreePitch(key: Key, degree: number, octaveBase: number): number {
  const steps = MODES[key.mode];
  const index = degree - 1;
  const size = steps.length;
  const octave = Math.floor(index / size);
  const step = steps[((index % size) + size) % size] ?? 0;
  return octaveBase + key.tonic + step + octave * 12;
}

/** Moves a pitch by scale steps, snapping first to the scale if it is chromatic. */
export function diatonicShift(key: Key, pitch: number, steps: number): number {
  const classes = scalePitchClasses(key);
  let base = pitch;
  while (!classes.includes(mod12(base))) base -= 1; // chromatic notes lean on the step below
  const offset = pitch - base;
  const ordered = [...MODES[key.mode]];
  const position = ordered.indexOf(mod12(base - key.tonic) as never);
  const total = position + steps;
  const size = ordered.length;
  const octave = Math.floor(total / size);
  const target = ordered[((total % size) + size) % size] ?? 0;
  const tonicBelow = base - mod12(base - key.tonic);
  return tonicBelow + octave * 12 + target + offset;
}
