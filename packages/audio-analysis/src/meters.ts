/**
 * Mix meters for a PCM buffer (M3 prototype). Inputs are planar Float32 channels in -1…1.
 * References: ITU-R BS.1770-4 (loudness, true peak), EBU R 128 / Tech 3341 (gating).
 * Only measurement of the mix: musical analysis of songs belongs to MusicLens.
 */
import { bandPass, filter, kWeighting } from './filters.js';

export interface AudioBuffer {
  sampleRate: number;
  /** One array per channel, same length; 1 (mono) or 2 (stereo). */
  channels: Float32Array[];
}

const BLOCK_SECONDS = 0.4;
const STEP_SECONDS = 0.1;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;
const SILENCE = -Infinity;

const toDb = (power: number): number => (power > 0 ? 10 * Math.log10(power) : SILENCE);
const loudnessOf = (power: number): number =>
  power > 0 ? -0.691 + 10 * Math.log10(power) : SILENCE;
const round = (value: number, places = 2): number =>
  Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : value;

function check(buffer: AudioBuffer): number {
  const [first] = buffer.channels;
  if (!first || buffer.channels.length > 2) throw new Error('Mono or stereo audio only');
  if (buffer.channels.some((channel) => channel.length !== first.length)) {
    throw new Error('Channels differ in length');
  }
  if (!(buffer.sampleRate >= 8000 && buffer.sampleRate <= 384_000)) {
    throw new Error('Unsupported sample rate');
  }
  return first.length;
}

/** Mean square of every 400 ms block (75 % overlap), summed over channels (L, R weights 1). */
function blockPowers(buffer: AudioBuffer): number[] {
  const length = check(buffer);
  const weighted = buffer.channels.map((channel) => {
    const [shelf, highPass] = kWeighting(buffer.sampleRate);
    return filter(filter(channel, shelf), highPass);
  });
  const block = Math.round(BLOCK_SECONDS * buffer.sampleRate);
  const step = Math.round(STEP_SECONDS * buffer.sampleRate);
  const powers: number[] = [];
  for (let start = 0; start + block <= length; start += step) {
    let power = 0;
    for (const channel of weighted) {
      let sum = 0;
      for (let i = start; i < start + block; i++) sum += (channel[i] ?? 0) ** 2;
      power += sum / block;
    }
    powers.push(power);
  }
  return powers;
}

/** Integrated loudness in LUFS with the absolute (-70) and relative (-10 LU) gates. */
export function integratedLoudness(buffer: AudioBuffer): number {
  const powers = blockPowers(buffer).filter((power) => loudnessOf(power) > ABSOLUTE_GATE);
  if (powers.length === 0) return SILENCE;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const gate = loudnessOf(mean(powers)) + RELATIVE_GATE;
  const gated = powers.filter((power) => loudnessOf(power) > gate);
  return round(loudnessOf(mean(gated)));
}

/** Highest momentary (400 ms) loudness in LUFS. */
export function maxMomentary(buffer: AudioBuffer): number {
  const powers = blockPowers(buffer);
  return powers.length ? round(loudnessOf(Math.max(...powers))) : SILENCE;
}

/** Sample peak in dBFS. */
export function samplePeak(buffer: AudioBuffer): number {
  check(buffer);
  let peak = 0;
  for (const channel of buffer.channels)
    for (const value of channel) peak = Math.max(peak, Math.abs(value));
  return round(20 * Math.log10(peak || Number.MIN_VALUE));
}

/**
 * True peak in dBTP: 4× oversampling with a windowed-sinc interpolator (48-tap Hann), the
 * method BS.1770-4 Annex 2 describes. Catches peaks between samples that sample peak misses.
 */
export function truePeak(buffer: AudioBuffer): number {
  check(buffer);
  const factor = 4;
  const half = 12;
  const taps: number[][] = [];
  for (let phase = 0; phase < factor; phase++) {
    const row: number[] = [];
    for (let n = -half + 1; n <= half; n++) {
      const t = n - phase / factor;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const window = 0.5 * (1 + Math.cos((Math.PI * t) / half));
      row.push(sinc * window);
    }
    taps.push(row);
  }
  let peak = 0;
  for (const channel of buffer.channels) {
    for (let i = 0; i < channel.length; i++) {
      for (const row of taps) {
        let value = 0;
        for (let j = 0; j < row.length; j++)
          value += (row[j] ?? 0) * (channel[i + j - half + 1] ?? 0);
        peak = Math.max(peak, Math.abs(value));
      }
    }
  }
  return round(20 * Math.log10(peak || Number.MIN_VALUE));
}

/** Pearson correlation of left and right: 1 mono, 0 unrelated, -1 out of phase. */
export function stereoCorrelation(buffer: AudioBuffer): number | null {
  check(buffer);
  const [left, right] = buffer.channels;
  if (!left || !right) return null;
  let lr = 0;
  let ll = 0;
  let rr = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    lr += l * r;
    ll += l * l;
    rr += r * r;
  }
  return ll === 0 || rr === 0 ? null : round(lr / Math.sqrt(ll * rr), 3);
}

/** Octave-ish bands a mix check talks about; energy in dB relative to the loudest band. */
export const BANDS = [
  { id: 'sub', centre: 50 },
  { id: 'low', centre: 125 },
  { id: 'low-mid', centre: 400 },
  { id: 'mid', centre: 1000 },
  { id: 'high-mid', centre: 3000 },
  { id: 'presence', centre: 6000 },
  { id: 'air', centre: 12000 },
] as const;

export function bandBalance(buffer: AudioBuffer): { id: string; relativeDb: number }[] {
  check(buffer);
  const energies = BANDS.filter((band) => band.centre < buffer.sampleRate / 2.2).map((band) => {
    let energy = 0;
    for (const channel of buffer.channels) {
      const filtered = filter(channel, bandPass(buffer.sampleRate, band.centre, 1.41));
      for (const value of filtered) energy += value * value;
    }
    return { id: band.id, energy };
  });
  const loudest = Math.max(...energies.map((band) => band.energy));
  return energies.map(({ id, energy }) => ({ id, relativeDb: round(toDb(energy / loudest), 1) }));
}

export interface MixReport {
  integratedLufs: number;
  maxMomentaryLufs: number;
  samplePeakDbfs: number;
  truePeakDbtp: number;
  correlation: number | null;
  bands: { id: string; relativeDb: number }[];
}

export function analyzeMix(buffer: AudioBuffer): MixReport {
  return {
    integratedLufs: integratedLoudness(buffer),
    maxMomentaryLufs: maxMomentary(buffer),
    samplePeakDbfs: samplePeak(buffer),
    truePeakDbtp: truePeak(buffer),
    correlation: stereoCorrelation(buffer),
    bands: bandBalance(buffer),
  };
}
