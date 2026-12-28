import {
  analyzeHarmony,
  chordName,
  chordPitchClasses,
  closeVoicing,
  compareNotes,
  createBeat,
  diatonicChord,
  drop2,
  estimateKey,
  euclid,
  formatPattern,
  humanize,
  invert,
  nameChord,
  noteName,
  numeralOf,
  numeralsToChords,
  parseChord,
  parseKey,
  parseNote,
  progressionFor,
  removeOverlaps,
  retrograde,
  swing,
  syncopation,
  thin,
  transposeDiatonic,
  variations,
  voiceLead,
  type Note,
} from '@studiomate/music';
import { describe, expect, it } from 'vitest';

const names = (pitches: number[]) => pitches.map((pitch) => noteName(pitch));

describe('pitch and keys, in both nomenclatures', () => {
  it('reads Ableton note names and Spanish syllables', () => {
    expect(parseNote('C3')).toBe(60);
    expect(parseNote('Do3')).toBe(60);
    expect(parseNote('Sib2')).toBe(58);
    expect(parseNote('B#3')).toBe(72); // the octave belongs to the letter
    expect(parseNote('Cb3')).toBe(59);
    expect(() => parseNote('H3')).toThrow('Not a note name');
  });

  it('reads keys and modes in English and Spanish', () => {
    expect(parseKey('D minor')).toEqual({ tonic: 2, mode: 'minor' });
    expect(parseKey('Re menor')).toEqual({ tonic: 2, mode: 'minor' });
    expect(parseKey('Dm')).toEqual({ tonic: 2, mode: 'minor' });
    expect(parseKey('La menor armónica')).toEqual({ tonic: 9, mode: 'harmonic-minor' });
    expect(parseKey('Sol dórico')).toEqual({ tonic: 7, mode: 'dorian' });
    expect(parseKey('Fa')).toEqual({ tonic: 5, mode: 'major' });
  });
});

describe('chord symbols', () => {
  it.each([
    ['C', [0, 4, 7]],
    ['Am7', [9, 0, 4, 7]],
    ['F#m7b5', [6, 9, 0, 4]],
    ['Bbmaj7', [10, 2, 5, 9]],
    ['CM7', [0, 4, 7, 11]],
    ['Cm7', [0, 3, 7, 10]],
    ['G7sus4', [7, 0, 2, 5]],
    ['Lam', [9, 0, 4]],
    ['Sol7', [7, 11, 2, 5]],
    ['Mib maj7', [3, 7, 10, 2]],
    ['Fa#m', [6, 9, 1]],
    ['Re menor', [2, 5, 9]],
    ['Faug', [5, 9, 1]],
    ['Fadd9', [5, 9, 0, 7]],
    ['C6/9', [0, 4, 7, 9, 2]],
    ['Do7M', [0, 4, 7, 11]],
  ])('%s', (symbol, classes) => {
    expect(chordPitchClasses(parseChord(symbol))).toEqual(classes);
  });

  it('keeps slash basses and says when a symbol can be heard two ways', () => {
    expect(parseChord('Dm/F')).toMatchObject({ root: 2, bass: 5 });
    expect(parseChord('Do/Mi')).toMatchObject({ root: 0, bass: 4 });
    expect(parseChord('C2').notes[0]).toContain('add9');
    expect(parseChord('Csus').quality).toBe('sus4');
    expect(() => parseChord('Cxyz')).toThrow('Unknown chord');
  });

  it('names chords with the spelling of the key', () => {
    expect(chordName(parseChord('A#m7'), 'flats')).toBe('Bbm7');
  });
});

describe('harmony in a key', () => {
  const dMinor = parseKey('D minor');

  it('builds diatonic sevenths and reads numerals relative to the key', () => {
    expect(
      [1, 2, 3, 4, 5, 6, 7].map((degree) => diatonicChord(dMinor, degree, true).symbol),
    ).toEqual(['Dm7', 'Em7b5', 'Fmaj7', 'Gm7', 'Am7', 'Bbmaj7', 'C7']);
    expect(numeralsToChords('i7 iv7 V7 bVImaj7', dMinor).map((chord) => chord.symbol)).toEqual([
      'Dm7',
      'Gm7',
      'A7',
      'Bbmaj7',
    ]);
    expect(numeralOf(parseChord('A7'), dMinor)).toBe('V7');
    expect(numeralOf(parseChord('Em7b5'), dMinor)).toBe('iiø7');
    // Outside the scale the numeral still reads back to the same chord.
    for (const symbol of ['B', 'Ab', 'Eb', 'C#dim']) {
      const numeral = numeralOf(parseChord(symbol), dMinor);
      expect(numeralsToChords([numeral], dMinor)[0]?.root).toBe(parseChord(symbol).root);
    }
  });

  it('E3: an original D minor progression with sevenths, voiced with minimal movement', () => {
    const chords = progressionFor(dMinor, 'tension', true);
    expect(chords.map((chord) => chord.symbol)).toEqual(['Dm7', 'Em7b5', 'A7', 'Dm7']);
    const led = voiceLead(chords, { voices: 4, bass: { low: 38, high: 49 } });
    // Each chord keeps its own tones, in a playable register, with a root in the bass.
    led.forEach((step) => {
      const classes = new Set(chordPitchClasses(step.chord));
      expect(step.voices.every((pitch) => classes.has(pitch % 12))).toBe(true);
      expect(Math.min(...step.voices)).toBeGreaterThanOrEqual(52);
      expect(Math.max(...step.voices)).toBeLessThanOrEqual(79);
      expect((step.bass ?? 0) % 12).toBe(step.chord.root);
    });
    // Smooth: no upper voice jumps more than a fourth, and common tones are held.
    for (let index = 1; index < led.length; index++) {
      const before = led[index - 1]?.voices ?? [];
      const after = led[index]?.voices ?? [];
      after.forEach((pitch, voice) => {
        expect(Math.abs(pitch - (before[voice] ?? pitch))).toBeLessThanOrEqual(5);
      });
    }
    expect(led.slice(1).some((step) => step.heldNotes > 0)).toBe(true);
    // Deterministic: the same request gives the same voicing.
    expect(voiceLead(chords, { voices: 4, bass: { low: 38, high: 49 } })).toEqual(led);
  });

  it('voices inversions, drop 2 and open positions', () => {
    const c = parseChord('Cmaj7');
    expect(names(closeVoicing(c))).toEqual(['C3', 'E3', 'G3', 'B3']);
    expect(names(closeVoicing(c, 1))).toEqual(['E3', 'G3', 'B3', 'C4']);
    expect(names(drop2(closeVoicing(c)))).toEqual(['G2', 'C3', 'E3', 'B3']);
  });

  it('E9: reads chords, the key and how chords connect, flagging ambiguity', () => {
    const block = (symbol: string, start: number): Note[] =>
      closeVoicing(parseChord(symbol)).map((pitch) => ({
        pitch,
        start,
        duration: 4,
        velocity: 90,
      }));
    const notes = [...block('Dm7', 0), ...block('Gm7', 4), ...block('A7', 8), ...block('Dm', 12)];
    const report = analyzeHarmony(notes, 16);
    expect(report.key?.name).toBe('D minor');
    expect(report.chords.map((chord) => chord.name)).toEqual(['Dm7', 'Gm7', 'A7', 'Dm']);
    expect(report.chords.map((chord) => chord.numeral)).toEqual(['i7', 'iv7', 'V7', 'i']);
    expect(report.connections[0]).toMatchObject({
      from: 'Dm7',
      to: 'Gm7',
      commonTones: 2,
      rootMotion: 5,
    });
    // C E G A is C6 or Am7: both are offered, neither is asserted as the truth.
    const sixth = nameChord([60, 64, 67, 69]).map((candidate) => candidate.name);
    expect(sixth.slice(0, 2).sort()).toEqual(['Am7/C', 'C6'].sort());
    expect(estimateKey([]).best).toBeNull();
  });
});

describe('rhythm', () => {
  it('spreads Euclidean pulses evenly', () => {
    expect(formatPattern(euclid(3, 8))).toBe('x..x..x.');
    expect(formatPattern(euclid(5, 8))).toBe('x.xx.xx.');
  });

  it('swings offbeats only, up to a triplet feel', () => {
    const eighths: Note[] = [0, 0.5, 1, 1.5].map((start) => ({
      pitch: 42,
      start,
      duration: 0.25,
      velocity: 80,
    }));
    expect(swing(eighths, 0.5, 1).map((note) => note.start)).toEqual([0, 0.666667, 1, 1.666667]);
    expect(swing(eighths, 0.5, 0)).toEqual(eighths);
  });

  it('E5: humanizes a piano part without changing its notes or intent', () => {
    const part: Note[] = [];
    for (let beat = 0; beat < 16; beat++) {
      part.push(
        { pitch: 60, start: beat, duration: 0.9, velocity: 90 },
        { pitch: 64, start: beat, duration: 0.9, velocity: 90 },
      );
    }
    const human = humanize(part, {
      timing: 0.03,
      velocity: 10,
      seed: 7,
      keepChords: true,
      lengthBeats: 16,
    });
    expect(human).toHaveLength(part.length);
    expect(human.map((note) => note.pitch).sort()).toEqual(part.map((note) => note.pitch).sort());
    human.forEach((note, index) => {
      const original = part.find(
        (candidate) =>
          candidate.pitch === note.pitch && Math.abs(candidate.start - note.start) < 0.05,
      );
      expect(original, `note ${String(index)} stays near its place`).toBeDefined();
      expect(Math.abs(note.velocity - 90)).toBeLessThanOrEqual(10);
      expect(note.start + note.duration).toBeLessThanOrEqual(16);
    });
    // Chord notes move together: within a few milliseconds of each other.
    const firstChord = human.filter((note) => note.start < 0.1);
    expect(Math.abs((firstChord[0]?.start ?? 0) - (firstChord[1]?.start ?? 0))).toBeLessThan(0.01);
    expect(
      humanize(part, { timing: 0.03, velocity: 10, seed: 7, keepChords: true, lengthBeats: 16 }),
    ).toEqual(human);
    expect(
      humanize(part, { timing: 0.03, velocity: 10, seed: 8, keepChords: true, lengthBeats: 16 }),
    ).not.toEqual(human);
  });

  it('E6: an original beat with a kick, secondary percussion and a variation every 8 bars', () => {
    const beat = createBeat({
      style: 'four-on-floor',
      bars: 16,
      phraseBars: 8,
      density: 0.6,
      seed: 3,
    });
    expect(beat.lengthBeats).toBe(64);
    expect(beat.variationBars).toEqual([7, 15]);
    const kicks = beat.notes.filter((note) => note.pitch === 36);
    expect(kicks.filter((note) => note.start < 4).map((note) => note.start)).toEqual([0, 1, 2, 3]);
    expect(beat.notes.some((note) => note.pitch === 56)).toBe(true); // secondary percussion
    const bar = (index: number) =>
      beat.notes
        .filter((note) => note.start >= index * 4 && note.start < index * 4 + 4)
        .map((note) => `${String(note.pitch)}@${String(note.start - index * 4)}`);
    expect(bar(7)).not.toEqual(bar(6)); // the phrase end differs
    expect(bar(5)).toEqual(bar(6)); // inside the phrase the groove repeats
    expect(
      createBeat({ style: 'four-on-floor', bars: 16, phraseBars: 8, density: 0.6, seed: 3 }),
    ).toEqual(beat);
    expect(syncopation(beat.notes, 4, 64)).toBeGreaterThan(0);
  });
});

describe('transformations work on copies', () => {
  const motif: Note[] = [
    { pitch: 62, start: 0, duration: 1, velocity: 90 },
    { pitch: 65, start: 1, duration: 0.5, velocity: 80 },
    { pitch: 69, start: 1.5, duration: 0.5, velocity: 85 },
    { pitch: 67, start: 2, duration: 2, velocity: 88 },
  ];

  it('inverts, reverses and moves diatonically without touching the original', () => {
    const before = JSON.stringify(motif);
    expect(invert(motif).map((note) => note.pitch)).toEqual([62, 59, 55, 57]);
    expect(retrograde(motif, 4).map((note) => note.pitch)).toEqual([67, 69, 65, 62]);
    expect(transposeDiatonic(motif, parseKey('D minor'), 2).map((note) => note.pitch)).toEqual([
      65, 69, 72, 70,
    ]);
    expect(JSON.stringify(motif)).toBe(before);
  });

  it('E4/E7: comparable rhythmic and lower-density alternatives', () => {
    const groove: Note[] = Array.from({ length: 16 }, (_, index) => ({
      pitch: 60 + (index % 3),
      start: index * 0.5,
      duration: 0.4,
      velocity: 90,
    }));
    const rhythmic = variations(groove, {
      kind: 'rhythmic',
      count: 3,
      lengthBeats: 8,
      beatsInBar: 4,
      seed: 11,
    });
    expect(rhythmic).toHaveLength(3);
    expect(new Set(rhythmic.map((variation) => JSON.stringify(variation.notes))).size).toBe(3);
    rhythmic.forEach((variation) => {
      expect(variation.notes.every((note) => note.start + note.duration <= 8)).toBe(true);
    });
    const lighter = thin(groove, 0.5, 4, 1);
    expect(lighter.length).toBe(8);
    expect(lighter.some((note) => note.start === 0)).toBe(true); // the downbeat stays
    const comparison = compareNotes(groove, lighter, 8);
    expect(comparison.notes).toEqual([16, 8]);
    expect(comparison.rhythmSimilarity).toBe(0.5);
  });

  it('removes same-pitch overlaps so Live never merges notes unexpectedly', () => {
    const overlapping: Note[] = [
      { pitch: 60, start: 0, duration: 2, velocity: 90 },
      { pitch: 60, start: 1, duration: 1, velocity: 90 },
      { pitch: 60, start: 1, duration: 1, velocity: 90 },
    ];
    expect(removeOverlaps(overlapping)).toEqual([
      { pitch: 60, start: 0, duration: 1, velocity: 90 },
      { pitch: 60, start: 1, duration: 1, velocity: 90 },
    ]);
  });
});
