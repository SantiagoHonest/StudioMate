import {
  analyzeMix,
  bandBalance,
  concat,
  integratedLoudness,
  noise,
  samplePeak,
  sine,
  stereoCorrelation,
  truePeak,
} from '@studiomate/audio-analysis';
import { describe, expect, it } from 'vitest';

// M3 prototype: synthetic signals only. No audio is captured anywhere.
describe('loudness (ITU-R BS.1770-4 / EBU Tech 3341 cases)', () => {
  it('a stereo 1 kHz sine at -23 dBFS reads -23 LUFS, and -33 at -33 dBFS', () => {
    expect(integratedLoudness(sine({ frequency: 1000, dbfs: -23, seconds: 10 }))).toBeCloseTo(
      -23,
      1,
    );
    expect(integratedLoudness(sine({ frequency: 1000, dbfs: -33, seconds: 10 }))).toBeCloseTo(
      -33,
      1,
    );
  });

  it('works the same at 44.1 kHz', () => {
    const buffer = sine({ frequency: 1000, dbfs: -23, seconds: 10, sampleRate: 44_100 });
    expect(integratedLoudness(buffer)).toBeCloseTo(-23, 1);
  });

  it('gates quiet passages out (Tech 3341 case 3: 10 s -36, 60 s -23, 10 s -36 reads -23 ±0.1)', () => {
    const quiet = () => sine({ frequency: 1000, dbfs: -36, seconds: 10 });
    const loud = sine({ frequency: 1000, dbfs: -23, seconds: 60 });
    const measured = integratedLoudness(concat(concat(quiet(), loud), quiet()));
    expect(Math.abs(measured + 23)).toBeLessThanOrEqual(0.1);
  });

  it('reports silence as -Infinity, never as a number', () => {
    expect(integratedLoudness(sine({ frequency: 1000, dbfs: -200, seconds: 2 }))).toBe(-Infinity);
  });
});

describe('peaks, stereo and bands', () => {
  it('finds the peak between samples that sample peak misses', () => {
    // 12 kHz at 48 kHz with a 45° phase: every sample lands at 0.707 of the real peak.
    const buffer = sine({ frequency: 12_000, dbfs: -6, seconds: 0.5, phase: 45 });
    expect(samplePeak(buffer)).toBeCloseTo(-9.01, 1);
    expect(truePeak(buffer)).toBeGreaterThan(-6.4);
    expect(truePeak(buffer)).toBeLessThan(-5.6);
  });

  it('measures correlation: mono 1, inverted -1, unrelated near 0', () => {
    expect(stereoCorrelation(sine({ frequency: 440, dbfs: -12, seconds: 1 }))).toBe(1);
    expect(
      stereoCorrelation(sine({ frequency: 440, dbfs: -12, seconds: 1, rightPhase: 180 })),
    ).toBe(-1);
    const unrelated = { sampleRate: 48_000, channels: [noise(1, -12, 1), noise(1, -12, 2)] };
    expect(Math.abs(stereoCorrelation(unrelated) ?? 1)).toBeLessThan(0.05);
  });

  it('puts a 125 Hz tone in the low band and the air band far below it', () => {
    const bands = bandBalance(sine({ frequency: 125, dbfs: -12, seconds: 1 }));
    expect(bands.find((band) => band.relativeDb === 0)?.id).toBe('low');
    expect(bands.find((band) => band.id === 'air')?.relativeDb).toBeLessThan(-30);
  });

  it('gathers every meter in one report', () => {
    const report = analyzeMix(sine({ frequency: 1000, dbfs: -23, seconds: 4 }));
    expect(report.integratedLufs).toBeCloseTo(-23, 1);
    expect(report.correlation).toBe(1);
    expect(report.bands).toHaveLength(7);
  });
});
