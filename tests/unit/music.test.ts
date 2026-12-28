import {
  barsToBeats,
  chordPitches,
  progressionNotes,
  beatsToSeconds,
  formatPosition,
  humanize,
  intervalName,
  noteName,
  parseNoteName,
  quantize,
  scaleVelocity,
  transpose,
  validateNotes,
} from '@studiomate/core';
import { describe, expect, it } from 'vitest';

const note = (pitch: number, start: number, velocity = 100) => ({
  pitch,
  start,
  duration: 0.5,
  velocity,
  muted: false,
});

describe('music arithmetic (Ableton conventions)', () => {
  it('names and parses notes with C3 = 60', () => {
    expect([noteName(60), noteName(0), noteName(127), noteName(61)]).toEqual([
      'C3',
      'C-2',
      'G8',
      'C#3',
    ]);
    expect([parseNoteName('C3'), parseNoteName('Db3'), parseNoteName('a-1')]).toEqual([60, 61, 21]);
    expect(() => parseNoteName('H2')).toThrow();
    expect(() => parseNoteName('G#8')).toThrow();
    expect(intervalName(60, 67)).toBe('perfect fifth');
    expect(intervalName(60, 76)).toBe('major third + 1 octave(s)');
  });

  it('converts bars, beats, seconds and positions', () => {
    expect(barsToBeats(8, { numerator: 4, denominator: 4 })).toBe(32);
    expect(barsToBeats(2, { numerator: 6, denominator: 8 })).toBe(6);
    expect(beatsToSeconds(4, 120)).toBe(2);
    expect(formatPosition(0, { numerator: 4, denominator: 4 })).toBe('1.1.1');
    expect(formatPosition(5.25, { numerator: 4, denominator: 4 })).toBe('2.2.2');
    expect(formatPosition(3.5, { numerator: 6, denominator: 8 })).toBe('2.2.1');
  });

  it('transforms notes deterministically and within range', () => {
    expect(transpose([note(60, 0)], 7)[0]?.pitch).toBe(67);
    expect(() => transpose([note(120, 0)], 12)).toThrow();
    expect(scaleVelocity([note(60, 0, 100), note(60, 1, 10)], 1.5).map((n) => n.velocity)).toEqual([
      127, 15,
    ]);
    expect(quantize([note(60, 0.1), note(62, 0.9)], 0.5).map((n) => n.start)).toEqual([0, 1]);
    expect(quantize([note(60, 0.2)], 0.5, 0.5)[0]?.start).toBe(0.1);
    const options = { timing: 0.05, velocity: 10, seed: 7 };
    const once = humanize([note(60, 1), note(64, 2)], options);
    expect(humanize([note(60, 1), note(64, 2)], options)).toEqual(once);
    for (const [index, value] of once.entries()) {
      expect(Math.abs(value.start - (index + 1))).toBeLessThanOrEqual(0.05);
    }
  });

  it('rejects notes Live would refuse', () => {
    expect(() => {
      validateNotes([note(60, 3.5)], 4);
    }).not.toThrow();
    expect(() => {
      validateNotes([note(60, 4)], 4);
    }).toThrow(/outside the clip/);
    expect(() => {
      validateNotes([note(60, 0, 0)], 4);
    }).toThrow(/velocity/);
  });
});

describe('chords for deterministic workflows', () => {
  it('reads English and Spanish names in close position around C3', () => {
    expect(chordPitches('C')).toEqual([60, 64, 67]);
    expect(chordPitches('Am')).toEqual([57, 60, 64]);
    expect(chordPitches('Lam')).toEqual([57, 60, 64]);
    expect(chordPitches('F')).toEqual([65, 69, 72]);
    expect(chordPitches('Sol')).toEqual([55, 59, 62]);
    expect(chordPitches('G7')).toEqual([55, 59, 62, 65]);
    expect(chordPitches('F#m7')).toEqual([54, 57, 61, 64]);
    expect(chordPitches('Bb')).toEqual([58, 62, 65]);
    expect(chordPitches('Re menor')).toEqual([62, 65, 69]);
    expect(() => chordPitches('H7')).toThrow('Unknown chord');
    expect(() => chordPitches('Cxyz')).toThrow('Unknown chord');
  });

  it('shares the clip evenly between the chords', () => {
    const notes = progressionNotes(['C', 'Am', 'F', 'G'], 16);
    expect(notes).toHaveLength(12);
    expect([...new Set(notes.map((note) => note.start))]).toEqual([0, 4, 8, 12]);
    expect(notes.every((note) => note.duration === 4)).toBe(true);
  });
});
