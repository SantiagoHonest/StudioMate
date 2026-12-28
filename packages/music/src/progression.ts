import { chordName, parseChord, QUALITIES, type Chord, type Quality } from './chords.js';
import { musicError } from './errors.js';
import { mod12 } from './pitch.js';
import { keySpelling, MODES, type Key } from './scales.js';

/** The chord built in thirds on a degree (1–7) of a seven-note key. */
export function diatonicChord(key: Key, degree: number, sevenths = false): Chord {
  const steps = MODES[key.mode];
  if (steps.length !== 7) throw musicError('Diatonic chords need a seven-note scale');
  const at = (offset: number) => {
    const index = degree - 1 + offset;
    return (steps[index % 7] ?? 0) + (index >= 7 ? 12 : 0);
  };
  const root = at(0);
  const intervals = [0, at(2) - root, at(4) - root, ...(sevenths ? [at(6) - root] : [])].map(
    (step) => (step < 0 ? step + 12 : step),
  );
  const quality = qualityOf(intervals);
  const chord = { root: mod12(key.tonic + root), quality, bass: null };
  return { ...chord, symbol: chordName(chord, keySpelling(key)), intervals, notes: [] };
}

function qualityOf(intervals: number[]): Quality {
  const key = intervals.join(',');
  const found = (Object.entries(QUALITIES) as [Quality, readonly number[]][]).find(
    ([, steps]) => steps.join(',') === key,
  );
  if (!found) throw musicError(`No chord name for intervals ${key}`);
  return found[0];
}

const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

const MAJOR_STEPS = MODES.major;

/**
 * Roman numerals. Without an accidental the degree is the key's own: in D minor "VI" is Bb.
 * With one, it is measured from the major scale on the tonic, the usual pop and jazz reading:
 * in D minor "bVI" is also Bb, "bIII" is F, "bVII" is C, "#iv" is G#; "♮VI" is B.
 * Case gives the third (upper major, lower minor) unless a suffix says otherwise:
 * "°" diminished, "ø7" half-diminished, "+" augmented, "7", "maj7", "9", "sus4"…
 * "V" in a minor key is major, as players expect (harmonic minor); write "v" for minor.
 */
export function parseNumeral(numeral: string, key: Key): Chord {
  const match = /^([b#♭♯♮]?)(vii|vi|iv|v|iii|ii|i)(.*)$/i.exec(numeral.trim());
  if (!match) throw musicError(`Unknown numeral "${numeral}"`);
  const [, accidental = '', roman = '', suffixText = ''] = match;
  const degree = NUMERALS.indexOf(roman.toLowerCase()) + 1;
  const steps = MODES[key.mode];
  if (steps.length !== 7) throw musicError('Numerals need a seven-note scale');
  const shift = accidental === 'b' || accidental === '♭' ? -1 : accidental === '♮' ? 0 : 1;
  const reference = accidental === '' ? steps : MAJOR_STEPS;
  const root = mod12(key.tonic + (reference[degree - 1] ?? 0) + (accidental === '' ? 0 : shift));
  const upper = roman === roman.toUpperCase();
  const suffix = suffixText.trim();
  const quality = numeralQuality(upper, suffix, numeral);
  const chord = { root, quality, bass: null };
  return {
    ...chord,
    symbol: chordName(chord, keySpelling(key)),
    intervals: [...QUALITIES[quality]],
    notes: [],
  };
}

function numeralQuality(upper: boolean, suffix: string, numeral: string): Quality {
  if (suffix === '°' || suffix === 'o' || suffix === 'dim') return 'dim';
  if (suffix === '°7' || suffix === 'o7' || suffix === 'dim7') return 'dim7';
  if (suffix === 'ø' || suffix === 'ø7') return 'm7b5';
  if (suffix === '+') return 'aug';
  if (suffix === '') return upper ? '' : 'm';
  // Lowercase numerals take minor forms of the suffix: "ii7" is m7, "ii9" is m9.
  const symbol = upper ? `C${suffix}` : `C${suffix.startsWith('m') ? '' : 'm'}${suffix}`;
  try {
    return parseChord(symbol).quality;
  } catch {
    throw musicError(`Unknown numeral "${numeral}"`);
  }
}

/** "i iv VII III" or ["ii7","V7","Imaj7"] in a key, to chords. */
export function numeralsToChords(numerals: string | string[], key: Key): Chord[] {
  const list = typeof numerals === 'string' ? numerals.split(/[\s,–-]+/).filter(Boolean) : numerals;
  return list.map((numeral) => parseNumeral(numeral, key));
}

/**
 * The numeral of a chord in a key, readable back by parseNumeral: in the scale it has no
 * accidental; outside it, the accidental is measured from the major scale ("bVI", "♮VI").
 */
export function numeralOf(chord: Chord, key: Key): string {
  const steps = MODES[key.mode];
  const offset = mod12(chord.root - key.tonic);
  let degree = steps.findIndex((step) => step === offset);
  let accidental = '';
  if (degree < 0) {
    degree = MAJOR_STEPS.findIndex((step) => step === offset);
    accidental = '♮';
    if (degree < 0) {
      degree = MAJOR_STEPS.findIndex((step) => step === offset + 1);
      accidental = 'b';
    }
  }
  const roman = NUMERALS[degree] ?? '?';
  const minorThird = chord.intervals.includes(3) && !chord.intervals.includes(4);
  const base =
    minorThird || chord.quality === 'dim' || chord.quality === 'm7b5' || chord.quality === 'dim7'
      ? roman
      : roman.toUpperCase();
  const suffix: Partial<Record<Quality, string>> = {
    dim: '°',
    dim7: '°7',
    m7b5: 'ø7',
    aug: '+',
    m: '',
    '': '',
    m7: '7',
    m9: '9',
    m6: '6',
    m11: '11',
    m13: '13',
    madd9: 'add9',
    mMaj7: 'maj7',
  };
  return `${accidental}${base}${suffix[chord.quality] ?? chord.quality}`;
}

/** Original progressions by mood, as numerals: templates, never taken from songs. */
export const PROGRESSION_SHAPES: Record<string, { minor: string[]; major: string[] }> = {
  calm: { minor: ['i7', 'iv7', 'VIImaj7', 'IIImaj7'], major: ['Imaj7', 'vi7', 'ii7', 'V7sus4'] },
  dark: { minor: ['i7', 'bVImaj7', 'iv7', 'V7'], major: ['Imaj7', 'iii7', 'IVmaj7', 'iv6'] },
  bright: {
    minor: ['i7', 'IIImaj7', 'VIImaj7', 'IVmaj7'],
    major: ['Imaj7', 'IVmaj7', 'vi7', 'V7'],
  },
  tension: { minor: ['i7', 'iiø7', 'V7', 'i7'], major: ['Imaj7', 'ii7', 'V7', 'Imaj7'] },
  circular: {
    minor: ['i7', 'iv7', 'VII7', 'IIImaj7', 'VImaj7', 'iiø7', 'V7', 'i7'],
    major: ['Imaj7', 'IVmaj7', 'vii°7', 'iii7', 'vi7', 'ii7', 'V7', 'Imaj7'],
  },
};

/** A progression in a key from a mood; triads if `sevenths` is false. */
export function progressionFor(
  key: Key,
  mood: keyof typeof PROGRESSION_SHAPES = 'calm',
  sevenths = true,
): Chord[] {
  const minorish = MODES[key.mode][2] === 3;
  const shape = PROGRESSION_SHAPES[mood] ?? PROGRESSION_SHAPES.calm;
  const numerals = (minorish ? shape?.minor : shape?.major) ?? [];
  const chosen = sevenths ? numerals : numerals.map(toTriad);
  return numeralsToChords(chosen, key);
}

const toTriad = (numeral: string): string => {
  const match = /^([b#]?[ivIV]+)(.*)$/.exec(numeral);
  const [, roman = numeral, suffix = ''] = match ?? [];
  if (suffix.startsWith('ø')) return `${roman}°`;
  if (suffix.startsWith('°')) return `${roman}°`;
  return roman;
};
