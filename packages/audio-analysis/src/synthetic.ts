/** Synthetic test signals: the prototype is only ever fed these, never captured audio. */
import type { AudioBuffer } from './meters.js';

export function sine(options: {
  frequency: number;
  dbfs: number;
  seconds: number;
  sampleRate?: number;
  channels?: 1 | 2;
  /** Phase of the right channel in degrees (180 = polarity inverted). */
  rightPhase?: number;
  /** Phase of the first sample, in degrees. */
  phase?: number;
}): AudioBuffer {
  const sampleRate = options.sampleRate ?? 48_000;
  const amplitude = 10 ** (options.dbfs / 20);
  const length = Math.round(options.seconds * sampleRate);
  const make = (phaseDegrees: number) => {
    const data = new Float32Array(length);
    const phase = (phaseDegrees * Math.PI) / 180;
    for (let i = 0; i < length; i++) {
      data[i] = amplitude * Math.sin((2 * Math.PI * options.frequency * i) / sampleRate + phase);
    }
    return data;
  };
  const start = options.phase ?? 0;
  const channels =
    (options.channels ?? 2) === 1
      ? [make(start)]
      : [make(start), make(start + (options.rightPhase ?? 0))];
  return { sampleRate, channels };
}

/** Deterministic white noise (mulberry32), for "unrelated" channels. */
export function noise(
  seconds: number,
  dbfs: number,
  seed: number,
  sampleRate = 48_000,
): Float32Array {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const amplitude = 10 ** (dbfs / 20);
  return Float32Array.from(
    { length: Math.round(seconds * sampleRate) },
    () => (random() * 2 - 1) * amplitude,
  );
}

export function concat(a: AudioBuffer, b: AudioBuffer): AudioBuffer {
  return {
    sampleRate: a.sampleRate,
    channels: a.channels.map((channel, index) => {
      const other = b.channels[index] ?? new Float32Array(0);
      const joined = new Float32Array(channel.length + other.length);
      joined.set(channel);
      joined.set(other, channel.length);
      return joined;
    }),
  };
}
