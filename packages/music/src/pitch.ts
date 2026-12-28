import { musicError } from './errors.js';
import { isMidiPitch } from './notes.js';

/** Pitch classes 0–11 with sharps; `FLAT_NAMES` spells the same classes with flats. */
export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SOLFEGE_NAMES = [
  'Do',
  'Do#',
  'Re',
  'Mib',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Lab',
  'La',
  'Sib',
  'Si',
];

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Spanish (and Italian/French) syllables. "Ut" is old French for Do. */
const SOLFEGE: Record<string, number> = {
  do: 0,
  ut: 0,
  re: 2,
  mi: 4,
  fa: 5,
  sol: 7,
  la: 9,
  si: 11,
};

export type Spelling = 'sharps' | 'flats' | 'solfege';

export const mod12 = (value: number): number => ((value % 12) + 12) % 12;

export function pitchClassName(pitchClass: number, spelling: Spelling = 'sharps'): string {
  const names =
    spelling === 'flats' ? FLAT_NAMES : spelling === 'solfege' ? SOLFEGE_NAMES : SHARP_NAMES;
  return names[mod12(pitchClass)] ?? '';
}

export interface PitchReading {
  /** 0–11. */
  pitchClass: number;
  /** Letter or syllable value before accidentals (C = 0 … B = 11). */
  natural: number;
  /** Sharps minus flats. */
  accidental: number;
  /** Characters read. */
  length: number;
}

/**
 * Every way the start of a text can be read as a pitch class: "C", "F#", "Bb", "Do", "Re#",
 * "Sib", "mi♭". "Fa" can be the syllable Fa or the letter F followed by "a"; the caller keeps
 * the reading whose remainder makes sense, so both are returned (syllable first).
 */
export function pitchReadings(text: string): PitchReading[] {
  const readings: PitchReading[] = [];
  const syllable = /^(sol|do|ut|re|mi|fa|la|si)/i.exec(text)?.[1];
  if (syllable)
    readings.push(withAccidentals(text, SOLFEGE[syllable.toLowerCase()] ?? 0, syllable.length));
  const letter = LETTERS[text[0]?.toUpperCase() ?? ''];
  if (letter !== undefined && /^[A-Ga-g]/.test(text))
    readings.push(withAccidentals(text, letter, 1));
  return readings;
}

function withAccidentals(text: string, natural: number, length: number): PitchReading {
  let accidental = 0;
  let read = length;
  for (const char of text.slice(length)) {
    if (char === '#' || char === '♯') accidental += 1;
    else if (char === 'b' || char === '♭') accidental -= 1;
    else break;
    read += 1;
  }
  return { pitchClass: mod12(natural + accidental), natural, accidental, length: read };
}

/** "C3", "F#2", "Bb-1", "Do3", "Sib2" (Ableton octaves: 60 is C3) to a MIDI pitch. */
export function parseNote(text: string): number {
  const trimmed = text.trim();
  for (const reading of pitchReadings(trimmed)) {
    const octave = /^-?\d+$/.exec(trimmed.slice(reading.length))?.[0];
    if (octave === undefined) continue;
    // B#3 is C4 and Cb3 is B2: the octave belongs to the letter, the accidental moves it.
    const pitch = (Number(octave) + 2) * 12 + reading.natural + reading.accidental;
    if (!isMidiPitch(pitch)) throw musicError(`Note out of MIDI range: ${text}`);
    return pitch;
  }
  throw musicError(`Not a note name: ${text}`);
}

export function noteName(pitch: number, spelling: Spelling = 'sharps'): string {
  if (!isMidiPitch(pitch)) throw musicError(`Pitch must be 0-127, got ${String(pitch)}`);
  return `${pitchClassName(pitch, spelling)}${String(Math.floor(pitch / 12) - 2)}`;
}

/** A MIDI number or a note name. */
export function toPitch(value: number | string): number {
  if (typeof value === 'string') return parseNote(value);
  if (!isMidiPitch(value)) throw musicError(`Pitch must be 0-127, got ${String(value)}`);
  return value;
}

const INTERVALS = [
  { short: 'P1', name: 'unison' },
  { short: 'm2', name: 'minor second' },
  { short: 'M2', name: 'major second' },
  { short: 'm3', name: 'minor third' },
  { short: 'M3', name: 'major third' },
  { short: 'P4', name: 'perfect fourth' },
  { short: 'TT', name: 'tritone' },
  { short: 'P5', name: 'perfect fifth' },
  { short: 'm6', name: 'minor sixth' },
  { short: 'M6', name: 'major sixth' },
  { short: 'm7', name: 'minor seventh' },
  { short: 'M7', name: 'major seventh' },
];

export interface Interval {
  semitones: number;
  /** Within one octave, e.g. "M3". */
  short: string;
  name: string;
  octaves: number;
}

export function interval(from: number, to: number): Interval {
  const semitones = Math.abs(to - from);
  const simple = INTERVALS[semitones % 12] ?? { short: '?', name: '?' };
  const octaves = Math.floor(semitones / 12);
  const name =
    octaves === 0
      ? simple.name
      : semitones % 12 === 0
        ? `${String(octaves)} octave(s)`
        : `${simple.name} + ${String(octaves)} octave(s)`;
  return { semitones, short: simple.short, name, octaves };
}

/** The pitch of a class nearest to a reference pitch (ties go down). */
export function nearestPitch(pitchClass: number, reference: number): number {
  const below = reference - mod12(reference - pitchClass);
  return reference - below <= 6 ? below : below + 12;
}
