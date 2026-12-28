import { commonTones, type Chord } from './chords.js';
import { musicError } from './errors.js';
import { isMidiPitch } from './notes.js';
import { mod12, nearestPitch } from './pitch.js';

/** Pitches of one chord, low to high. */
export type Voicing = number[];

export interface Range {
  low: number;
  high: number;
}

/** A comfortable keyboard register for chords: E2–G4 (Live names; 52–79). */
export const CHORD_RANGE: Range = { low: 52, high: 79 };

/**
 * Close position from the root nearest `around` (default C3 = 60), then an inversion:
 * 1 puts the lowest note an octave up once, 2 twice, and so on.
 */
export function closeVoicing(chord: Chord, inversion = 0, around = 60): Voicing {
  const root = nearestPitch(chord.root, around);
  let pitches = chord.intervals.map((step) => root + step);
  for (let index = 0; index < inversion % pitches.length; index++) {
    const [lowest = 0, ...rest] = pitches;
    pitches = [...rest, lowest + 12];
  }
  if (chord.bass !== null) {
    const lowest = pitches[0] ?? root;
    const bass = lowest - (mod12(lowest - chord.bass) || 12); // always below the chord
    pitches = [bass, ...pitches.filter((pitch) => mod12(pitch) !== chord.bass)];
  }
  return checked(pitches);
}

/** Drop 2: the second voice from the top goes an octave down. Wider, still playable. */
export function drop2(voicing: Voicing): Voicing {
  if (voicing.length < 4) return [...voicing];
  const sorted = [...voicing].sort((a, b) => a - b);
  const index = sorted.length - 2;
  const dropped = (sorted[index] ?? 0) - 12;
  return checked([dropped, ...sorted.filter((_, at) => at !== index)].sort((a, b) => a - b));
}

/** Open spread: root alone in the bass, the rest an octave up in close position. */
export function openVoicing(chord: Chord, around = 60): Voicing {
  const [bass = 0, ...upper] = closeVoicing(chord, 0, around);
  return checked([bass - 12, ...upper].sort((a, b) => a - b));
}

/** Octaves up or down until every note fits the range, if the voicing is not wider than it. */
export function placeInRange(voicing: Voicing, range: Range): Voicing {
  let pitches = [...voicing];
  while (Math.min(...pitches) < range.low) pitches = pitches.map((pitch) => pitch + 12);
  while (Math.max(...pitches) > range.high) pitches = pitches.map((pitch) => pitch - 12);
  if (Math.min(...pitches) < range.low) throw musicError('The voicing is wider than the range');
  return pitches;
}

export interface VoiceLeadingOptions {
  /** Notes per chord (3–5). Extensions beyond it drop the fifth first, then the root. */
  voices?: number;
  range?: Range;
  /** A separate bass note (root or slash bass) below the voices, in this range. */
  bass?: Range | null;
  /** First chord's voicing; default: close position nearest the middle of the range. */
  start?: Voicing;
}

export interface VoiceLeadingStep {
  chord: Chord;
  /** Upper voices, low to high. */
  voices: Voicing;
  bass: number | null;
  /** Semitones the upper voices moved from the previous chord, in total. */
  movement: number;
  /** Notes that stayed on the same pitch. */
  heldNotes: number;
}

/**
 * Voices a progression with the least total movement: every candidate voicing of each chord
 * (all inversions, in every octave of the range) is compared to the previous one and the
 * smoothest wins; ties keep more common tones, then stay nearer the middle of the range.
 * Deterministic: the same chords always give the same voicings.
 */
export function voiceLead(chords: Chord[], options: VoiceLeadingOptions = {}): VoiceLeadingStep[] {
  const range = options.range ?? CHORD_RANGE;
  const voices = options.voices ?? 4;
  if (voices < 3 || voices > 5) throw musicError('Voices must be 3-5');
  const middle = (range.low + range.high) / 2;
  const steps: VoiceLeadingStep[] = [];
  let previous: Voicing | null = options.start ? [...options.start].sort((a, b) => a - b) : null;
  for (const chord of chords) {
    const classes = reducedClasses(
      chord,
      voices,
      options.bass !== undefined && options.bass !== null,
    );
    const candidates = candidateVoicings(classes, voices, range);
    if (candidates.length === 0) throw musicError(`Cannot voice ${chord.symbol} in that range`);
    const scored = candidates.map((voicing) => ({
      voicing,
      movement: previous ? movementBetween(previous, voicing) : Math.abs(centre(voicing) - middle),
      held: previous ? voicing.filter((pitch) => previous?.includes(pitch)).length : 0,
      distance: Math.abs(centre(voicing) - middle),
    }));
    scored.sort(
      (a, b) =>
        a.movement - b.movement ||
        b.held - a.held ||
        a.distance - b.distance ||
        compareVoicings(a.voicing, b.voicing),
    );
    const best = scored[0];
    if (!best) throw musicError(`Cannot voice ${chord.symbol}`);
    steps.push({
      chord,
      voices: best.voicing,
      bass: options.bass ? bassNote(chord, options.bass) : null,
      movement: previous ? best.movement : 0,
      heldNotes: best.held,
    });
    previous = best.voicing;
  }
  return steps;
}

/** The chord's pitch classes cut to `voices`: drop the fifth, then (with a bass) the root. */
function reducedClasses(chord: Chord, voices: number, separateBass: boolean): number[] {
  const all = chord.intervals.map((step) => mod12(chord.root + step));
  let classes = [...new Set(all)];
  const fifth = mod12(chord.root + 7);
  if (classes.length > voices && classes.includes(fifth))
    classes = classes.filter((pc) => pc !== fifth);
  if (classes.length > voices && separateBass) classes = classes.filter((pc) => pc !== chord.root);
  if (classes.length > voices) classes = classes.slice(0, voices);
  // Fewer tones than voices: double the root, then the fifth, then the third.
  const doubling = [chord.root, fifth, mod12(chord.root + (chord.intervals[1] ?? 4))];
  let index = 0;
  while (classes.length < voices) classes.push(doubling[index++ % doubling.length] ?? chord.root);
  return classes;
}

/** Every voicing of these classes inside the range, each voice within an octave of the next. */
function candidateVoicings(classes: number[], voices: number, range: Range): Voicing[] {
  const result = new Map<string, Voicing>();
  const span = range.high - range.low;
  for (let lowest = range.low; lowest <= range.high; lowest++) {
    if (!classes.includes(mod12(lowest))) continue;
    // Stack the remaining classes upward, closest first, in every order.
    for (const order of permutations(removeOne(classes, mod12(lowest)))) {
      const voicing = [lowest];
      for (const pitchClass of order) {
        const last = voicing[voicing.length - 1] ?? lowest;
        voicing.push(last + (mod12(pitchClass - last) || 12));
      }
      const top = voicing[voicing.length - 1] ?? lowest;
      if (top <= range.high && top - lowest <= Math.min(span, 24) && voicing.length === voices) {
        result.set(voicing.join(','), voicing);
      }
    }
  }
  return [...result.values()];
}

function removeOne(values: number[], value: number): number[] {
  const index = values.indexOf(value);
  return index < 0 ? [...values] : [...values.slice(0, index), ...values.slice(index + 1)];
}

function permutations(values: number[]): number[][] {
  if (values.length <= 1) return [values];
  const seen = new Set<string>();
  const result: number[][] = [];
  values.forEach((value, index) => {
    for (const rest of permutations([...values.slice(0, index), ...values.slice(index + 1)])) {
      const order = [value, ...rest];
      const key = order.join(',');
      if (!seen.has(key)) {
        seen.add(key);
        result.push(order);
      }
    }
  });
  return result;
}

const centre = (voicing: Voicing): number =>
  voicing.reduce((sum, pitch) => sum + pitch, 0) / voicing.length;

/** Voices matched low to high, as players move them. */
const movementBetween = (a: Voicing, b: Voicing): number =>
  a.reduce((sum, pitch, index) => sum + Math.abs(pitch - (b[index] ?? pitch)), 0);

const compareVoicings = (a: Voicing, b: Voicing): number => {
  for (let index = 0; index < a.length; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

/** Root, or the slash bass, at the lowest place of the bass range. */
function bassNote(chord: Chord, range: Range): number {
  const pitchClass = chord.bass ?? chord.root;
  return range.low + mod12(pitchClass - range.low);
}

function checked(pitches: number[]): Voicing {
  if (!pitches.every(isMidiPitch)) throw musicError('The voicing leaves the MIDI range');
  return pitches;
}

/** How two chords connect: shared tones and the root's motion. */
export function connection(a: Chord, b: Chord): { commonTones: number; rootMotion: number } {
  const motion = mod12(b.root - a.root);
  return { commonTones: commonTones(a, b).length, rootMotion: motion > 6 ? motion - 12 : motion };
}
