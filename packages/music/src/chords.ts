import { musicError } from './errors.js';
import { mod12, pitchClassName, pitchReadings, type Spelling } from './pitch.js';

/** Chord qualities by canonical suffix: semitones from the root. */
export const QUALITIES = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '6/9': [0, 4, 7, 9, 14],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  mMaj7: [0, 3, 7, 11],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  '7sus4': [0, 5, 7, 10],
  aug7: [0, 4, 8, 10],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '11': [0, 4, 7, 10, 14, 17],
  m11: [0, 3, 7, 10, 14, 17],
  '13': [0, 4, 7, 10, 14, 21],
  maj13: [0, 4, 7, 11, 14, 21],
  m13: [0, 3, 7, 10, 14, 21],
} as const satisfies Record<string, readonly number[]>;

export type Quality = keyof typeof QUALITIES;

/** Written forms → canonical suffix. Case matters: "M7" is major seventh, "m7" minor. */
const ALIASES: Record<string, Quality> = {
  '': '',
  M: '',
  maj: '',
  Maj: '',
  ma: '',
  mayor: '',
  Δ: '',
  m: 'm',
  min: 'm',
  mi: 'm',
  '-': 'm',
  menor: 'm',
  dim: 'dim',
  '°': 'dim',
  disminuido: 'dim',
  aug: 'aug',
  '+': 'aug',
  aumentado: 'aug',
  sus: 'sus4',
  sus4: 'sus4',
  sus2: 'sus2',
  '2': 'sus2',
  '5': '5',
  '6': '6',
  M6: '6',
  m6: 'm6',
  Madd9: 'add9',
  '69': '6/9',
  '6/9': '6/9',
  '7': '7',
  dom7: '7',
  maj7: 'maj7',
  M7: 'maj7',
  Maj7: 'maj7',
  ma7: 'maj7',
  Δ7: 'maj7',
  '7M': 'maj7',
  j7: 'maj7',
  m7: 'm7',
  min7: 'm7',
  '-7': 'm7',
  mi7: 'm7',
  mMaj7: 'mMaj7',
  mmaj7: 'mMaj7',
  mM7: 'mMaj7',
  m7M: 'mMaj7',
  'm(maj7)': 'mMaj7',
  m7b5: 'm7b5',
  ø: 'm7b5',
  ø7: 'm7b5',
  min7b5: 'm7b5',
  '-7b5': 'm7b5',
  dim7: 'dim7',
  '°7': 'dim7',
  '7sus4': '7sus4',
  '7sus': '7sus4',
  aug7: 'aug7',
  '+7': 'aug7',
  '7#5': 'aug7',
  add9: 'add9',
  add2: 'add9',
  madd9: 'madd9',
  'm(add9)': 'madd9',
  '9': '9',
  maj9: 'maj9',
  M9: 'maj9',
  m9: 'm9',
  min9: 'm9',
  '7b9': '7b9',
  '7#9': '7#9',
  '11': '11',
  m11: 'm11',
  min11: 'm11',
  '13': '13',
  maj13: 'maj13',
  M13: 'maj13',
  m13: 'm13',
  min13: 'm13',
};

/** What the reader should know: the symbol can be heard in more than one way. */
const QUALITY_NOTES: Partial<Record<string, string>> = {
  '2': 'read as sus2; some players mean add9 (with the third)',
  sus: 'read as sus4',
  '11': 'often played without the third (it clashes with the eleventh)',
  m11: 'often played without the fifth',
  '13': 'usually played without the eleventh',
};

export interface Chord {
  /** As written by the person, trimmed. */
  symbol: string;
  root: number;
  quality: Quality;
  /** Semitones from the root, possibly beyond the octave (9ths, 13ths). */
  intervals: number[];
  /** Slash bass ("C/E"), as a pitch class; null if the root is the bass. */
  bass: number | null;
  /** Explicit ambiguities, never silently resolved. */
  notes: string[];
}

/**
 * Reads a chord symbol: "C", "Am7", "F#m7b5", "Bbmaj7", "G7sus4", "Dm/F", "Cadd9",
 * Spanish "Do", "Lam", "Sol7", "Mib maj7", "Fa#m", "Re menor", and "Do/Mi".
 */
export function parseChord(symbol: string): Chord {
  const text = symbol.trim().replace(/\s+/g, ' ');
  const [main = '', bassText, ...extra] = text.split('/');
  // "C6/9" has a slash that is not a bass.
  const sixNine = bassText === '9' && /6$/.test(main);
  const head = sixNine ? `${main}/9` : main;
  const bassPart = sixNine ? extra[0] : bassText;
  if (!sixNine && extra.length > 0) throw musicError(`Unknown chord "${symbol}"`);
  for (const reading of pitchReadings(head)) {
    const suffix = head.slice(reading.length).trim();
    const quality = lookupQuality(suffix);
    if (quality === undefined) continue;
    const bass = bassPart === undefined ? null : readBass(bassPart, symbol);
    const notes = [QUALITY_NOTES[suffix]].filter((note): note is string => note !== undefined);
    return {
      symbol: text,
      root: reading.pitchClass,
      quality,
      intervals: [...QUALITIES[quality]],
      bass: bass === reading.pitchClass ? null : bass,
      notes,
    };
  }
  throw musicError(`Unknown chord "${symbol}"`);
}

/** Exact form first; then case-insensitive, except a leading "M" (major) that is not "Maj". */
function lookupQuality(suffix: string): Quality | undefined {
  const exact = ALIASES[suffix];
  if (exact !== undefined || /^M(?![aA])/.test(suffix)) return exact;
  return ALIASES[suffix.toLowerCase()];
}

function readBass(text: string, symbol: string): number {
  const trimmed = text.trim();
  const reading = pitchReadings(trimmed).find((option) => option.length === trimmed.length);
  if (!reading) throw musicError(`Unknown bass note in "${symbol}"`);
  return reading.pitchClass;
}

/** Pitch classes in the chord, root first, bass included. */
export function chordPitchClasses(chord: Chord): number[] {
  const classes = chord.intervals.map((step) => mod12(chord.root + step));
  if (chord.bass !== null && !classes.includes(chord.bass)) classes.push(chord.bass);
  return [...new Set(classes)];
}

/** A canonical name, e.g. "Bbmaj7/D", in the spelling asked for. */
export function chordName(
  chord: Pick<Chord, 'root' | 'quality' | 'bass'>,
  spelling: Spelling = 'sharps',
): string {
  const bass = chord.bass === null ? '' : `/${pitchClassName(chord.bass, spelling)}`;
  return `${pitchClassName(chord.root, spelling)}${chord.quality}${bass}`;
}

/** The chord with the root `semitones` higher (or lower), same quality. */
export function transposeChord(chord: Chord, semitones: number): Chord {
  return {
    ...chord,
    root: mod12(chord.root + semitones),
    bass: chord.bass === null ? null : mod12(chord.bass + semitones),
  };
}

/** Pitch classes two chords share: what can stay still between them. */
export function commonTones(a: Chord, b: Chord): number[] {
  const other = new Set(chordPitchClasses(b));
  return chordPitchClasses(a).filter((pitchClass) => other.has(pitchClass));
}
