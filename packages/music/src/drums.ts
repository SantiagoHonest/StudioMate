import { musicError } from './errors.js';
import { roundTime, sortNotes, type Note } from './notes.js';
import { euclid, parsePattern, patternToNotes, type Step } from './rhythm.js';
import { pick, seededRandom } from './random.js';

/** Live's Drum Rack pads from C1 (36), the layout of its default kits. */
export const DRUM_PADS = {
  kick: 36,
  rim: 37,
  snare: 38,
  clap: 39,
  closedHat: 42,
  lowTom: 43,
  openHat: 46,
  highTom: 50,
  crash: 49,
  ride: 51,
  percussion: 56,
} as const;

export type DrumVoice = keyof typeof DRUM_PADS;
export type BeatStyle = 'four-on-floor' | 'broken' | 'half-time' | 'sparse';

export interface BeatOptions {
  style: BeatStyle;
  bars: number;
  /** Bars per phrase: the last bar of each phrase gets a variation (default 8). */
  phraseBars?: number;
  /** 0–1: how busy the secondary percussion is. */
  density?: number;
  seed: number;
  /** Override pads, e.g. a kit mapped elsewhere. */
  pads?: Partial<Record<DrumVoice, number>>;
}

export interface Beat {
  notes: Note[];
  lengthBeats: number;
  /** The one-bar patterns used, for the plan card. */
  patterns: Partial<Record<DrumVoice, string>>;
  /** Bars (0-based) that carry a phrase-end variation. */
  variationBars: number[];
}

/**
 * Builds an original 4/4 beat from simple rules (Euclidean spreads, rotations, seeded
 * choices): kick and backbeat by style, secondary percussion by density, and a different
 * last bar every phrase. The same options always give the same beat.
 */
export function createBeat(options: BeatOptions): Beat {
  if (options.bars < 1 || options.bars > 64) throw musicError('Bars must be 1-64');
  const random = seededRandom(options.seed);
  const density = Math.min(1, Math.max(0, options.density ?? 0.5));
  const phrase = options.phraseBars ?? 8;
  const pad = (voice: DrumVoice) => options.pads?.[voice] ?? DRUM_PADS[voice];
  const bar = 4;
  const sixteenth = 0.25;

  const kick = kickPattern(options.style, random);
  const backbeat = backbeatPattern(options.style);
  const hatPulses = Math.round(4 + density * 10); // 4 to 14 of 16
  const hats = euclid(hatPulses, 16, Math.floor(random() * 3));
  const percussion =
    density > 0.35 ? euclid(Math.round(2 + density * 3), 16, 1 + Math.floor(random() * 5)) : null;

  const notes: Note[] = [];
  const variationBars: number[] = [];
  for (let index = 0; index < options.bars; index++) {
    const offset = index * bar;
    const phraseEnd = (index + 1) % phrase === 0 && index > 0;
    if (phraseEnd) variationBars.push(index);
    const kickBar = phraseEnd ? varyKick(kick, random) : kick;
    const backbeatBar = phraseEnd ? fill(backbeat, random) : backbeat;
    const add = (steps: Step[], voice: DrumVoice, velocity: number) => {
      for (const note of patternToNotes(steps, {
        pitch: pad(voice),
        stepBeats: sixteenth,
        lengthBeats: bar,
        velocity,
        gate: 0.5,
      })) {
        notes.push({ ...note, start: roundTime(note.start + offset) });
      }
    };
    add(kickBar, 'kick', 108);
    add(backbeatBar, options.style === 'broken' ? 'snare' : 'clap', 100);
    add(hats, 'closedHat', 78);
    if (percussion) add(percussion, 'percussion', 70);
    // Open hat on the last off-beat of the phrase end: a lift into the next phrase.
    if (phraseEnd)
      notes.push({
        pitch: pad('openHat'),
        start: roundTime(offset + 3.5),
        duration: 0.5,
        velocity: 88,
      });
    // Crash on the first bar of every phrase after the first.
    if (index > 0 && index % phrase === 0)
      notes.push({ pitch: pad('crash'), start: offset, duration: 1, velocity: 96 });
  }
  return {
    notes: sortNotes(dedupe(notes)),
    lengthBeats: options.bars * bar,
    patterns: {
      kick: steps(kick),
      [options.style === 'broken' ? 'snare' : 'clap']: steps(backbeat),
      closedHat: steps(hats),
      ...(percussion ? { percussion: steps(percussion) } : {}),
    },
    variationBars,
  };
}

const steps = (pattern: Step[]): string =>
  pattern
    .map((step) => (step === 'rest' ? '.' : step === 'accent' ? 'X' : step === 'ghost' ? 'o' : 'x'))
    .join('');

function kickPattern(style: BeatStyle, random: () => number): Step[] {
  switch (style) {
    case 'four-on-floor':
      return parsePattern('x...x...x...x...');
    case 'half-time':
      return pick(random, ['x.........x.....', 'x......x..x.....', 'x.........x..x..'])
        .split('')
        .map(toStep);
    case 'sparse':
      return parsePattern('x.......x.......');
    case 'broken':
      return pick(random, ['x..x..x...x.....', 'x.....x.x..x....', 'x..x......x..x..'])
        .split('')
        .map(toStep);
  }
}

function backbeatPattern(style: BeatStyle): Step[] {
  if (style === 'half-time') return parsePattern('........x.......');
  if (style === 'sparse') return parsePattern('....x...........');
  return parsePattern('....x.......x...');
}

const toStep = (char: string): Step => (char === 'x' ? 'hit' : 'rest');

/** Phrase-end kick: one hit moves a sixteenth, or one is added before the bar line. */
function varyKick(kick: Step[], random: () => number): Step[] {
  const varied = [...kick];
  if (random() < 0.5) varied[14] = 'hit';
  else {
    const hits = varied
      .map((step, index) => (step === 'hit' ? index : -1))
      .filter((index) => index > 0);
    const moved = hits[Math.floor(random() * hits.length)];
    if (moved !== undefined && moved + 1 < 16 && varied[moved + 1] === 'rest') {
      varied[moved] = 'rest';
      varied[moved + 1] = 'hit';
    }
  }
  return varied;
}

/** Phrase-end backbeat: ghost notes leading into the last hit. */
function fill(backbeat: Step[], random: () => number): Step[] {
  const varied = [...backbeat];
  const start = 12 + Math.floor(random() * 2);
  for (let index = start; index < 16; index++)
    if (varied[index] === 'rest') varied[index] = index === 15 ? 'hit' : 'ghost';
  return varied;
}

function dedupe(notes: Note[]): Note[] {
  const seen = new Set<string>();
  return notes.filter((note) => {
    const key = `${String(note.pitch)}@${String(note.start)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
