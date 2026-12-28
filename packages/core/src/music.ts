/**
 * Deterministic music arithmetic shared by the core, the assistant and plans.
 * Models get these wrong, so StudioMate never asks them to compute any of it.
 *
 * Conventions (Ableton Live): a beat is a quarter note; MIDI pitch 60 is C3.
 */
import { StudioMateError, type MidiNote } from '@studiomate/contracts';

export const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };

export const PITCH_RANGE = { min: 0, max: 127 } as const;
export const VELOCITY_RANGE = { min: 1, max: 127 } as const;

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

// --- Pitch ---

export const isValidPitch = (pitch: number): boolean =>
  Number.isInteger(pitch) && pitch >= PITCH_RANGE.min && pitch <= PITCH_RANGE.max;

export const isValidVelocity = (velocity: number): boolean =>
  Number.isFinite(velocity) && velocity >= VELOCITY_RANGE.min && velocity <= VELOCITY_RANGE.max;

/** Ableton's naming: 60 is C3, 0 is C-2. */
export function noteName(pitch: number): string {
  if (!isValidPitch(pitch)) throw new StudioMateError('INVALID_ARGUMENTS', 'Pitch must be 0-127');
  return `${PITCH_CLASSES[pitch % 12] ?? ''}${Math.floor(pitch / 12) - 2}`;
}

/** "C3", "F#2", "Bb-1" (Ableton octaves) to a MIDI pitch. */
export function parseNoteName(text: string): number {
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(text.trim());
  if (!match) throw new StudioMateError('INVALID_ARGUMENTS', `Not a note name: ${text}`);
  const [, letter = '', accidental = '', octave = ''] = match;
  const spelled = `${letter.toUpperCase()}${accidental}`;
  const pitchClass = PITCH_CLASSES.indexOf(FLATS[spelled] ?? spelled);
  const pitch = (Number(octave) + 2) * 12 + pitchClass;
  if (pitchClass < 0 || !isValidPitch(pitch)) {
    throw new StudioMateError('INVALID_ARGUMENTS', `Note out of range: ${text}`);
  }
  return pitch;
}

/** Accepts a MIDI number or a note name. */
export const toPitch = (value: number | string): number =>
  typeof value === 'number'
    ? isValidPitch(value)
      ? value
      : invalidPitch(value)
    : parseNoteName(value);

function invalidPitch(value: number): never {
  throw new StudioMateError('INVALID_ARGUMENTS', `Pitch must be 0-127, got ${value}`);
}

const INTERVAL_NAMES = [
  'unison',
  'minor second',
  'major second',
  'minor third',
  'major third',
  'perfect fourth',
  'tritone',
  'perfect fifth',
  'minor sixth',
  'major sixth',
  'minor seventh',
  'major seventh',
];

/** Name of the interval between two pitches, with compound octaves. */
export function intervalName(from: number, to: number): string {
  const distance = Math.abs(to - from);
  const octaves = Math.floor(distance / 12);
  const simple = INTERVAL_NAMES[distance % 12] ?? '';
  if (octaves === 0) return simple;
  return distance % 12 === 0 ? `${octaves} octave(s)` : `${simple} + ${octaves} octave(s)`;
}

// --- Time ---

/** Beats per bar in Live's unit (quarter notes): 6/8 is 3 beats, 7/4 is 7. */
export const beatsPerBar = (numerator: number, denominator: number): number =>
  (numerator * 4) / denominator;

export const barsToBeats = (bars: number, { numerator, denominator }: TimeSignature): number =>
  bars * beatsPerBar(numerator, denominator);

export const beatsToBars = (beats: number, { numerator, denominator }: TimeSignature): number =>
  beats / beatsPerBar(numerator, denominator);

export const beatsToSeconds = (beats: number, tempo: number): number => (beats * 60) / tempo;
export const secondsToBeats = (seconds: number, tempo: number): number => (seconds * tempo) / 60;

/** Live's bar.beat.sixteenth display (1-based) for a song or clip time in beats. */
export function formatPosition(beats: number, signature: TimeSignature): string {
  const perBar = beatsPerBar(signature.numerator, signature.denominator);
  const beatUnit = 4 / signature.denominator; // a beat of the signature, in quarter notes
  const bar = Math.floor(beats / perBar);
  const inBar = beats - bar * perBar;
  const beat = Math.floor(inBar / beatUnit + 1e-9);
  const sixteenth = Math.floor((inBar - beat * beatUnit) / 0.25 + 1e-9);
  return `${bar + 1}.${beat + 1}.${sixteenth + 1}`;
}

/** Note values in beats (quarter notes). */
export const DURATIONS = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  sixteenth: 0.25,
  thirtySecond: 0.125,
  quarterTriplet: 2 / 3,
  eighthTriplet: 1 / 3,
  sixteenthTriplet: 1 / 6,
  dottedQuarter: 1.5,
  dottedEighth: 0.75,
} as const;

// --- Notes ---

const round = (value: number): number => Math.round(value * 1e6) / 1e6;
const clampVelocity = (velocity: number): number =>
  Math.min(VELOCITY_RANGE.max, Math.max(VELOCITY_RANGE.min, Math.round(velocity)));

/** Rejects notes Live would refuse or that fall outside the clip. */
export function validateNotes(notes: MidiNote[], clipLengthBeats: number): void {
  notes.forEach((note, index) => {
    const where = `Note ${index + 1}`;
    if (!isValidPitch(note.pitch)) throw invalid(`${where}: pitch must be 0-127`);
    if (!isValidVelocity(note.velocity)) throw invalid(`${where}: velocity must be 1-127`);
    if (!(note.duration > 0)) throw invalid(`${where}: duration must be positive`);
    if (!(note.start >= 0) || note.start >= clipLengthBeats) {
      throw invalid(`${where}: starts outside the clip (0-${clipLengthBeats} beats)`);
    }
  });
}

const invalid = (message: string) => new StudioMateError('INVALID_ARGUMENTS', message);

export function transpose(notes: MidiNote[], semitones: number): MidiNote[] {
  return notes.map((note) => {
    const pitch = note.pitch + semitones;
    if (!isValidPitch(pitch)) throw invalid(`Transposing by ${semitones} leaves the MIDI range`);
    return { ...note, pitch };
  });
}

/** velocity × factor + offset, kept within 1-127. */
export function scaleVelocity(notes: MidiNote[], factor: number, offset = 0): MidiNote[] {
  return notes.map((note) => ({
    ...note,
    velocity: clampVelocity(note.velocity * factor + offset),
  }));
}

/** Moves each start toward the nearest grid line; amount 1 snaps fully. */
export function quantize(notes: MidiNote[], gridBeats: number, amount = 1): MidiNote[] {
  if (!(gridBeats > 0) || amount < 0 || amount > 1) throw invalid('Invalid quantize settings');
  return notes.map((note) => {
    const target = Math.round(note.start / gridBeats) * gridBeats;
    return { ...note, start: round(note.start + (target - note.start) * amount) };
  });
}

export interface HumanizeOptions {
  /** Maximum shift of each start, in beats. */
  timing: number;
  /** Maximum change of each velocity. */
  velocity: number;
  /** Same seed, same result: the preview is exactly what gets written. */
  seed: number;
}

export function humanize(
  notes: MidiNote[],
  { timing, velocity, seed }: HumanizeOptions,
): MidiNote[] {
  const random = seededRandom(seed);
  const spread = () => random() * 2 - 1;
  return notes.map((note) => ({
    ...note,
    start: round(Math.max(0, note.start + spread() * timing)),
    velocity: clampVelocity(note.velocity + spread() * velocity),
  }));
}

/** mulberry32: small, fast and reproducible. Not for anything secret. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Chords, for deterministic workflows ---

const SOLFEGE: Record<string, string> = {
  do: 'C',
  re: 'D',
  mi: 'E',
  fa: 'F',
  sol: 'G',
  la: 'A',
  si: 'B',
};
const CHORD_QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  maj: [0, 4, 7],
  mayor: [0, 4, 7],
  m: [0, 3, 7],
  min: [0, 3, 7],
  menor: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
};

/**
 * Pitches of a chord in close position around C3 (Ableton: C3 = 60): "C", "Am", "F#m7", "Bb",
 * or Spanish names "Do", "Lam", "Sol7". Roots above F go an octave down, so voicings stay close.
 */
export function chordPitches(symbol: string): number[] {
  const text = symbol.trim().toLowerCase().replace('♯', '#').replace('♭', 'b');
  const solfege = /^(sol|do|re|mi|fa|la|si)/.exec(text);
  const letter = solfege ? SOLFEGE[solfege[1] ?? ''] : /^[a-g]/.exec(text)?.[0].toUpperCase();
  if (!letter) throw new StudioMateError('INVALID_ARGUMENTS', `Unknown chord "${symbol}"`);
  let rest = text.slice(solfege ? (solfege[1] ?? '').length : 1);
  let root = PITCH_CLASSES.indexOf(letter);
  if (rest.startsWith('#') || rest.startsWith('b')) {
    root = (root + (rest.startsWith('#') ? 1 : 11)) % 12;
    rest = rest.slice(1);
  }
  const intervals = CHORD_QUALITIES[rest.trim()];
  if (!intervals) throw new StudioMateError('INVALID_ARGUMENTS', `Unknown chord "${symbol}"`);
  const base = 60 + (root > 5 ? root - 12 : root);
  return intervals.map((interval) => base + interval);
}

/** A note as add_notes_to_clip takes it. */
export interface NoteInput {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
}

/** The chords one after the other, sharing the clip evenly: a simple block-chord part. */
export function progressionNotes(
  chords: string[],
  lengthBeats: number,
  velocity = 90,
): NoteInput[] {
  const each = lengthBeats / chords.length;
  return chords.flatMap((chord, index) =>
    chordPitches(chord).map((pitch) => ({ pitch, start: index * each, duration: each, velocity })),
  );
}
