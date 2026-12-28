import { chordName, QUALITIES, type Chord, type Quality } from './chords.js';
import { roundTime, type Note } from './notes.js';
import { mod12, type Spelling } from './pitch.js';
import { numeralOf } from './progression.js';
import { keyName, keySpelling, type Key, type Mode } from './scales.js';
import { connection } from './voicing.js';

/** Qualities considered when naming sounding notes, simplest first (ties prefer these). */
const DETECTABLE: Quality[] = [
  '',
  'm',
  '7',
  'maj7',
  'm7',
  'dim',
  'm7b5',
  'dim7',
  'aug',
  'sus4',
  'sus2',
  '6',
  'm6',
  'add9',
  'madd9',
  '9',
  'm9',
  'maj9',
  '7sus4',
  'mMaj7',
  '5',
];

export interface ChordCandidate {
  name: string;
  root: number;
  quality: Quality;
  bass: number | null;
  /** 0–1: share of the sounding notes the chord explains, minus missing chord tones. */
  fit: number;
}

export interface ChordReading {
  start: number;
  end: number;
  /** Pitch classes sounding, weighted by how long they sound. */
  pitchClasses: number[];
  candidates: ChordCandidate[];
  /** More than one reading fits equally well (e.g. C6 and Am7): say so, do not pick. */
  ambiguous: boolean;
}

/**
 * Names the pitch classes as chords, best first. Each candidate explains as many sounding
 * classes as possible and lacks as few of its own; the lowest note as root is preferred.
 */
export function nameChord(pitches: number[], spelling: Spelling = 'sharps'): ChordCandidate[] {
  if (pitches.length === 0) return [];
  const classes = [...new Set(pitches.map(mod12))];
  const bass = mod12(Math.min(...pitches));
  const candidates: ChordCandidate[] = [];
  for (const root of classes) {
    for (const quality of DETECTABLE) {
      const tones = new Set(QUALITIES[quality].map((step) => mod12(root + step)));
      const explained = classes.filter((pc) => tones.has(pc)).length;
      const missing = [...tones].filter((pc) => !classes.includes(pc)).length;
      if (explained < Math.min(2, classes.length) || missing > 1) continue;
      const fit =
        explained / classes.length -
        missing * 0.25 -
        (tones.size - 3) * 0.02 +
        (root === bass ? 0.05 : 0);
      const slash = root === bass || !tones.has(bass) ? null : bass;
      candidates.push({
        name: chordName({ root, quality, bass: slash }, spelling),
        root,
        quality,
        bass: slash,
        fit: roundTime(Math.max(0, Math.min(1, fit))),
      });
    }
  }
  candidates.sort(
    (a, b) => b.fit - a.fit || DETECTABLE.indexOf(a.quality) - DETECTABLE.indexOf(b.quality),
  );
  return candidates.slice(0, 5);
}

/** Chords of a clip, one reading per window (a bar by default). */
export function readChords(
  notes: readonly Note[],
  lengthBeats: number,
  windowBeats = 4,
  spelling: Spelling = 'sharps',
): ChordReading[] {
  const readings: ChordReading[] = [];
  for (let start = 0; start < lengthBeats - 1e-9; start += windowBeats) {
    const end = Math.min(lengthBeats, start + windowBeats);
    const sounding = notes.filter(
      (note) => note.start < end - 1e-9 && note.start + note.duration > start + 1e-9,
    );
    const weight = new Map<number, number>();
    for (const note of sounding) {
      const overlap = Math.min(end, note.start + note.duration) - Math.max(start, note.start);
      weight.set(mod12(note.pitch), (weight.get(mod12(note.pitch)) ?? 0) + overlap);
    }
    // Passing notes shorter than an eighth of the window do not decide the chord.
    const strong = sounding.filter(
      (note) => (weight.get(mod12(note.pitch)) ?? 0) >= windowBeats / 8,
    );
    const candidates = nameChord(
      strong.map((note) => note.pitch),
      spelling,
    );
    const [first, second] = candidates;
    readings.push({
      start: roundTime(start),
      end: roundTime(end),
      pitchClasses: [...weight.keys()].sort((a, b) => a - b),
      candidates,
      ambiguous:
        first !== undefined && second !== undefined && Math.abs(first.fit - second.fit) < 0.051,
    });
  }
  return readings;
}

// Krumhansl–Kessler key profiles (major, minor), a standard published model.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface KeyEstimate {
  key: Key;
  name: string;
  /** Pearson correlation with the profile, -1–1. */
  correlation: number;
}

/** The likeliest keys for these notes, by duration-weighted pitch classes. */
export function estimateKey(notes: readonly Note[]): {
  best: KeyEstimate | null;
  candidates: KeyEstimate[];
  ambiguous: boolean;
} {
  const histogram = new Array<number>(12).fill(0);
  for (const note of notes)
    histogram[mod12(note.pitch)] = (histogram[mod12(note.pitch)] ?? 0) + note.duration;
  if (histogram.every((value) => value === 0))
    return { best: null, candidates: [], ambiguous: false };
  const candidates: KeyEstimate[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const [mode, profile] of [
      ['major', MAJOR_PROFILE],
      ['minor', MINOR_PROFILE],
    ] as [Mode, number[]][]) {
      const rotated = profile.map((_, index) => profile[mod12(index - tonic)] ?? 0);
      const key = { tonic, mode };
      candidates.push({
        key,
        name: keyName(key),
        correlation: roundTime(pearson(histogram, rotated)),
      });
    }
  }
  candidates.sort((a, b) => b.correlation - a.correlation);
  const [best, second] = candidates;
  return {
    best: best ?? null,
    candidates: candidates.slice(0, 4),
    ambiguous:
      best !== undefined && second !== undefined && best.correlation - second.correlation < 0.05,
  };
}

function pearson(a: number[], b: number[]): number {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const ma = mean(a);
  const mb = mean(b);
  let numerator = 0;
  let da = 0;
  let db = 0;
  a.forEach((value, index) => {
    const x = value - ma;
    const y = (b[index] ?? 0) - mb;
    numerator += x * y;
    da += x * x;
    db += y * y;
  });
  return da === 0 || db === 0 ? 0 : numerator / Math.sqrt(da * db);
}

export interface ProgressionReport {
  key: KeyEstimate | null;
  keyAmbiguous: boolean;
  chords: {
    start: number;
    name: string | null;
    numeral: string | null;
    alternatives: string[];
    ambiguous: boolean;
  }[];
  /** Between consecutive chords: shared tones and root motion in semitones (-5…6). */
  connections: { from: string; to: string; commonTones: number; rootMotion: number }[];
}

/** What a clip's notes say harmonically: key, chords per window, numerals and connections. */
export function analyzeHarmony(
  notes: readonly Note[],
  lengthBeats: number,
  windowBeats = 4,
): ProgressionReport {
  const estimate = estimateKey(notes);
  const spelling = estimate.best ? keySpelling(estimate.best.key) : 'sharps';
  const readings = readChords(notes, lengthBeats, windowBeats, spelling);
  const chords = readings.map((reading) => {
    const best = reading.candidates[0];
    return {
      start: reading.start,
      name: best?.name ?? null,
      numeral: best && estimate.best ? numeralOf(asChord(best), estimate.best.key) : null,
      alternatives: reading.candidates.slice(1, 3).map((candidate) => candidate.name),
      ambiguous: reading.ambiguous,
    };
  });
  const connections: ProgressionReport['connections'] = [];
  for (let index = 1; index < readings.length; index++) {
    const a = readings[index - 1]?.candidates[0];
    const b = readings[index]?.candidates[0];
    if (!a || !b) continue;
    connections.push({ from: a.name, to: b.name, ...connection(asChord(a), asChord(b)) });
  }
  return { key: estimate.best, keyAmbiguous: estimate.ambiguous, chords, connections };
}

const asChord = (candidate: ChordCandidate): Chord => ({
  symbol: candidate.name,
  root: candidate.root,
  quality: candidate.quality,
  intervals: [...QUALITIES[candidate.quality]],
  bass: candidate.bass,
  notes: [],
});

/** Plain numbers about a part: for comparisons and plan cards. */
export function noteStats(notes: readonly Note[], lengthBeats: number) {
  if (notes.length === 0)
    return { count: 0, notesPerBeat: 0, low: null, high: null, meanVelocity: null, polyphony: 0 };
  const starts = new Map<number, number>();
  for (const note of notes)
    starts.set(roundTime(note.start), (starts.get(roundTime(note.start)) ?? 0) + 1);
  return {
    count: notes.length,
    notesPerBeat: roundTime(notes.length / lengthBeats),
    low: Math.min(...notes.map((note) => note.pitch)),
    high: Math.max(...notes.map((note) => note.pitch)),
    meanVelocity: Math.round(notes.reduce((sum, note) => sum + note.velocity, 0) / notes.length),
    polyphony: Math.max(...starts.values()),
  };
}
