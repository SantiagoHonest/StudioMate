import { musicError } from './errors.js';
import { clampVelocity, roundTime, sortNotes, type Note } from './notes.js';
import { gentleSpread, seededRandom, spread } from './random.js';

/** Beats per bar in Live's unit (quarter notes): 6/8 is 3 beats, 7/4 is 7. */
export const beatsPerBar = (numerator: number, denominator: number): number =>
  (numerator * 4) / denominator;

/** Grid values in beats (quarter notes). */
export const GRID = {
  half: 2,
  quarter: 1,
  eighth: 0.5,
  sixteenth: 0.25,
  thirtySecond: 0.125,
  eighthTriplet: 1 / 3,
  sixteenthTriplet: 1 / 6,
} as const;

/**
 * A step pattern: "x" hit, "X" accent, "o" ghost (soft), "." or "-" rest, spaces and "|"
 * ignored for reading: "X..x ..x. |x.x. ..x.".
 */
export type Step = 'accent' | 'hit' | 'ghost' | 'rest';

export function parsePattern(pattern: string): Step[] {
  const steps: Step[] = [];
  for (const char of pattern) {
    if (char === ' ' || char === '|') continue;
    if (char === 'X') steps.push('accent');
    else if (char === 'x') steps.push('hit');
    else if (char === 'o') steps.push('ghost');
    else if (char === '.' || char === '-') steps.push('rest');
    else throw musicError(`Unknown pattern step "${char}" (use x X o .)`);
  }
  if (steps.length === 0) throw musicError('Empty pattern');
  return steps;
}

export const formatPattern = (steps: Step[]): string =>
  steps.map((step) => ({ accent: 'X', hit: 'x', ghost: 'o', rest: '.' })[step]).join('');

/**
 * Euclidean rhythm (Bjorklund): `pulses` spread as evenly as possible over `steps`, turned
 * by `rotation`. A generic construction, not any particular piece.
 */
export function euclid(pulses: number, steps: number, rotation = 0): Step[] {
  if (
    !Number.isInteger(pulses) ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    pulses < 0 ||
    pulses > steps
  ) {
    throw musicError('Euclidean rhythm needs 0 ≤ pulses ≤ steps');
  }
  const pattern: Step[] = bjorklund(pulses, steps).map((bit) => (bit ? 'hit' : 'rest'));
  // Start on a hit, like the classic statement of the algorithm, then rotate.
  const first = pattern.indexOf('hit');
  const aligned = first > 0 ? [...pattern.slice(first), ...pattern.slice(0, first)] : pattern;
  const turn = ((rotation % steps) + steps) % steps;
  return [...aligned.slice(turn), ...aligned.slice(0, turn)];
}

/** Bjorklund's grouping: pair hits with rests until one kind of group is left over. */
function bjorklund(pulses: number, steps: number): number[] {
  if (pulses === 0) return new Array<number>(steps).fill(0);
  let a: number[][] = Array.from({ length: pulses }, () => [1]);
  let b: number[][] = Array.from({ length: steps - pulses }, () => [0]);
  while (b.length > 1) {
    const pairs = Math.min(a.length, b.length);
    const joined = a.slice(0, pairs).map((group, index) => [...group, ...(b[index] ?? [])]);
    const leftover = a.length > pairs ? a.slice(pairs) : b.slice(pairs);
    a = joined;
    b = leftover;
  }
  return [...a.flat(), ...b.flat()];
}

export interface PatternOptions {
  pitch: number;
  /** Length of one step in beats (0.25 = sixteenth). */
  stepBeats: number;
  /** Total length in beats; the pattern repeats to fill it. */
  lengthBeats: number;
  velocity?: number;
  /** Note length as a fraction of a step (gate), 0–1. */
  gate?: number;
}

const STEP_VELOCITY: Record<Exclude<Step, 'rest'>, number> = { accent: 1.18, hit: 1, ghost: 0.45 };

export function patternToNotes(steps: Step[], options: PatternOptions): Note[] {
  const { pitch, stepBeats, lengthBeats } = options;
  const velocity = options.velocity ?? 96;
  const gate = options.gate ?? 0.5;
  const notes: Note[] = [];
  const count = Math.round(lengthBeats / stepBeats);
  for (let index = 0; index < count; index++) {
    const step = steps[index % steps.length] ?? 'rest';
    if (step === 'rest') continue;
    notes.push({
      pitch,
      start: roundTime(index * stepBeats),
      duration: roundTime(stepBeats * gate),
      velocity: clampVelocity(velocity * STEP_VELOCITY[step]),
    });
  }
  return notes;
}

/**
 * Swing: every second note of the grid moves later. amount 0 is straight, 1 is a full triplet
 * feel (the offbeat lands at 2/3 of the pair). Notes off the grid are left alone.
 */
export function swing(notes: readonly Note[], gridBeats: number, amount: number): Note[] {
  if (amount < 0 || amount > 1) throw musicError('Swing amount must be 0-1');
  const delay = (gridBeats / 3) * amount;
  return notes.map((note) => {
    const position = note.start / gridBeats;
    const onGrid = Math.abs(position - Math.round(position)) < 1e-6;
    const offbeat = onGrid && Math.round(position) % 2 === 1;
    return offbeat ? { ...note, start: roundTime(note.start + delay) } : { ...note };
  });
}

export interface HumanizeOptions {
  /** Largest timing shift in beats (0.02 ≈ 10 ms at 120 BPM). */
  timing: number;
  /** Largest velocity change. */
  velocity: number;
  /** Largest length change, as a fraction of the note (0–0.5). */
  length?: number;
  /** Same seed, same result: the preview is exactly what gets written. */
  seed: number;
  /** Notes starting together move together (a chord stays a chord), with a tiny spread. */
  keepChords?: boolean;
  /** Clip length: nothing moves past it, so the loop still closes. */
  lengthBeats?: number;
}

/**
 * A player's small deviations: same notes, same order of events, no pitch ever changes.
 * Deviations are mostly small (bell-shaped), and downbeats move least.
 */
export function humanize(notes: readonly Note[], options: HumanizeOptions): Note[] {
  const random = seededRandom(options.seed);
  const groupShift = new Map<number, number>();
  const result = sortNotes(notes).map((note) => {
    const key = Math.round(note.start * 1000);
    let shift: number;
    if (options.keepChords) {
      if (!groupShift.has(key)) groupShift.set(key, gentleSpread(random) * options.timing);
      shift = (groupShift.get(key) ?? 0) + spread(random) * options.timing * 0.15;
    } else {
      shift = gentleSpread(random) * options.timing;
    }
    const onBeat = Math.abs(note.start - Math.round(note.start)) < 1e-6;
    if (onBeat) shift *= 0.5;
    const start = Math.max(0, note.start + shift);
    const lengthFactor = 1 + gentleSpread(random) * (options.length ?? 0);
    let duration = Math.max(0.01, note.duration * lengthFactor);
    if (options.lengthBeats !== undefined)
      duration = Math.min(duration, options.lengthBeats - start);
    return {
      ...note,
      start: roundTime(Math.min(start, (options.lengthBeats ?? Infinity) - 0.01)),
      duration: roundTime(Math.max(0.01, duration)),
      velocity: clampVelocity(note.velocity + gentleSpread(random) * options.velocity),
    };
  });
  return result;
}

/** Louder on the given beat positions within each bar (e.g. [0, 2] in 4/4), softer elsewhere. */
export function accent(
  notes: readonly Note[],
  beatsInBar: number,
  accents: number[],
  amount = 12,
): Note[] {
  return notes.map((note) => {
    const position = roundTime(note.start % beatsInBar);
    const accented = accents.some((beat) => Math.abs(beat - position) < 1e-6);
    return { ...note, velocity: clampVelocity(note.velocity + (accented ? amount : -amount / 3)) };
  });
}

/**
 * Metric weight of a position (Longuet-Higgins & Lee style): the bar start weighs most, then
 * half bars, beats, eighths, sixteenths.
 */
export function metricWeight(position: number, beatsInBar: number): number {
  const levels = [beatsInBar, beatsInBar / 2, 1, 0.5, 0.25, 0.125];
  for (let level = 0; level < levels.length; level++) {
    const unit = levels[level] ?? 1;
    const ratio = position / unit;
    if (Math.abs(ratio - Math.round(ratio)) < 1e-6) return levels.length - level;
  }
  return 0;
}

/**
 * Syncopation: how often notes fall on weak positions while the next strong one is silent.
 * 0 for notes only on beats; grows with off-beat accents. Comparable between variations.
 */
export function syncopation(
  notes: readonly Note[],
  beatsInBar: number,
  lengthBeats: number,
): number {
  const starts = new Set(notes.map((note) => roundTime(note.start)));
  let score = 0;
  for (const start of starts) {
    const weight = metricWeight(start % beatsInBar, beatsInBar);
    const next = roundTime(start + 0.25);
    if (next < lengthBeats && !starts.has(next)) {
      const nextWeight = metricWeight(next % beatsInBar, beatsInBar);
      if (nextWeight > weight) score += nextWeight - weight;
    }
  }
  return roundTime(score / Math.max(1, lengthBeats / beatsInBar));
}

/** Notes per beat. */
export const density = (notes: readonly Note[], lengthBeats: number): number =>
  roundTime(new Set(notes.map((note) => roundTime(note.start))).size / lengthBeats);

/** Two streams of evenly spaced hits: `a` against `b` over one span (3 against 2…). */
export function polyrhythm(
  a: number,
  b: number,
  spanBeats: number,
  pitches: [number, number],
  velocity = 90,
): Note[] {
  const stream = (count: number, pitch: number): Note[] =>
    Array.from({ length: count }, (_, index) => ({
      pitch,
      start: roundTime((index * spanBeats) / count),
      duration: roundTime(Math.min(0.25, spanBeats / count / 2)),
      velocity: clampVelocity(index === 0 ? velocity + 10 : velocity),
    }));
  return sortNotes([...stream(a, pitches[0]), ...stream(b, pitches[1])]);
}

/**
 * Articulation: each note lasts `ratio` of the time until the next start of the same voice
 * (1 legato, 0.5 staccato), never past the clip end.
 */
export function articulate(notes: readonly Note[], ratio: number, lengthBeats: number): Note[] {
  if (ratio <= 0 || ratio > 1) throw musicError('Articulation ratio must be in (0, 1]');
  const starts = [...new Set(notes.map((note) => note.start))].sort((a, b) => a - b);
  return notes.map((note) => {
    const next = starts.find((start) => start > note.start + 1e-6) ?? lengthBeats;
    return { ...note, duration: roundTime(Math.max(0.01, (next - note.start) * ratio)) };
  });
}
