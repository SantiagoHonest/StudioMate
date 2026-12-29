/**
 * Headers and notes of the media in a package: Standard MIDI Files, WAV and FLAC. Pure parsing
 * of bytes, with limits; audio samples are never decoded here.
 */
import { PackageError } from './zip.js';

export interface ParsedNote {
  pitch: number;
  /** Beats (quarter notes) from the start of the file. */
  start: number;
  duration: number;
  velocity: number;
  channel: number;
}

export interface ParsedMidi {
  ticksPerBeat: number;
  /** First tempo in the file, if any. */
  tempo: number | null;
  timeSignature: { numerator: number; denominator: number } | null;
  notes: ParsedNote[];
  markers: { beat: number; text: string }[];
  /** Where the last note ends, in beats. */
  endBeats: number;
}

const MAX_NOTES = 100_000;

class Reader {
  at = 0;
  constructor(
    private readonly bytes: Uint8Array,
    private readonly end = bytes.length,
  ) {}
  get done() {
    return this.at >= this.end;
  }
  byte(): number {
    if (this.at >= this.end) throw new PackageError('Damaged MIDI file');
    return this.bytes[this.at++] ?? 0;
  }
  variable(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.byte();
      value = (value << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) return value;
    }
    throw new PackageError('Damaged MIDI file');
  }
  take(length: number): Uint8Array {
    if (this.at + length > this.end) throw new PackageError('Damaged MIDI file');
    const out = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return out;
  }
}

const be32 = (b: Uint8Array, at: number) =>
  (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>>
  0;
const be16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const ascii = (b: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...b.subarray(at, at + length));

/** Every note of a Standard MIDI File (format 0 or 1, ticks per beat), paired on/off. */
export function parseMidi(bytes: Uint8Array): ParsedMidi {
  if (ascii(bytes, 0, 4) !== 'MThd' || be32(bytes, 4) < 6)
    throw new PackageError('Not a MIDI file');
  const trackCount = be16(bytes, 10);
  const division = be16(bytes, 12);
  if ((division & 0x8000) !== 0 || division === 0) {
    throw new PackageError('MIDI files timed in SMPTE are not supported');
  }
  const out: ParsedMidi = {
    ticksPerBeat: division,
    tempo: null,
    timeSignature: null,
    notes: [],
    markers: [],
    endBeats: 0,
  };
  let at = 8 + be32(bytes, 4);
  for (let t = 0; t < trackCount && at + 8 <= bytes.length; t++) {
    const length = be32(bytes, at + 4);
    if (ascii(bytes, at, 4) === 'MTrk')
      readTrack(new Reader(bytes, Math.min(bytes.length, at + 8 + length)), at + 8, out);
    at += 8 + length;
  }
  out.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  return out;
}

function readTrack(reader: Reader, start: number, out: ParsedMidi) {
  reader.at = start;
  let tick = 0;
  let status = 0;
  const open = new Map<number, { tick: number; velocity: number }[]>();
  const beat = (ticks: number) => ticks / out.ticksPerBeat;
  while (!reader.done) {
    tick += reader.variable();
    const byte = reader.byte();
    if (byte === 0xff) {
      const type = reader.byte();
      const data = reader.take(reader.variable());
      if (type === 0x51 && data.length === 3 && out.tempo === null) {
        out.tempo =
          Math.round(
            (60_000_000 / (((data[0] ?? 0) << 16) | ((data[1] ?? 0) << 8) | (data[2] ?? 0))) * 1000,
          ) / 1000;
      } else if (type === 0x58 && data.length >= 2 && out.timeSignature === null) {
        out.timeSignature = { numerator: data[0] ?? 4, denominator: 2 ** (data[1] ?? 2) };
      } else if (type === 0x06) {
        out.markers.push({ beat: beat(tick), text: new TextDecoder().decode(data).slice(0, 64) });
      } else if (type === 0x2f) {
        return;
      }
      continue;
    }
    if (byte === 0xf0 || byte === 0xf7) {
      reader.take(reader.variable());
      continue;
    }
    if ((byte & 0x80) !== 0) status = byte;
    else {
      if (status === 0) throw new PackageError('Damaged MIDI file');
      reader.at--; // running status: this byte is data, the status is the last one
    }
    const kind = status & 0xf0;
    const channel = status & 0x0f;
    const first = reader.byte();
    const second = kind === 0xc0 || kind === 0xd0 ? 0 : reader.byte();
    const key = channel * 128 + first;
    if (kind === 0x90 && second > 0) {
      const list = open.get(key) ?? [];
      list.push({ tick, velocity: second });
      open.set(key, list);
    } else if (kind === 0x80 || (kind === 0x90 && second === 0)) {
      const started = open.get(key)?.shift();
      if (started && tick > started.tick) {
        if (out.notes.length >= MAX_NOTES) throw new PackageError('Too many notes');
        out.notes.push({
          pitch: first,
          start: beat(started.tick),
          duration: beat(tick - started.tick),
          velocity: Math.max(1, started.velocity),
          channel,
        });
        out.endBeats = Math.max(out.endBeats, beat(tick));
      }
    }
  }
}

export interface AudioInfo {
  codec: 'wav' | 'flac';
  sampleRate: number;
  channels: number;
  bits: number;
  frames: number;
  seconds: number;
}

/** The format and length of a WAV file, from its chunks (only headers are read). */
export async function wavInfo(
  read: (offset: number, length: number) => Promise<Uint8Array>,
  size: number,
): Promise<AudioInfo> {
  const head = await read(0, 12);
  if (ascii(head, 0, 4) !== 'RIFF' || ascii(head, 8, 4) !== 'WAVE')
    throw new PackageError('Not a WAV file');
  let at = 12;
  let format: { channels: number; sampleRate: number; bits: number } | null = null;
  for (let guard = 0; guard < 64 && at + 8 <= size; guard++) {
    const chunk = await read(at, 8);
    const id = ascii(chunk, 0, 4);
    const length =
      (chunk[4] ?? 0) | ((chunk[5] ?? 0) << 8) | ((chunk[6] ?? 0) << 16) | ((chunk[7] ?? 0) << 24);
    const chunkSize = length >>> 0;
    if (id === 'fmt ') {
      const fmt = await read(at + 8, Math.min(chunkSize, 40));
      const le16 = (i: number) => (fmt[i] ?? 0) | ((fmt[i + 1] ?? 0) << 8);
      const le32 = (i: number) => (le16(i) | (le16(i + 2) << 16)) >>> 0;
      format = { channels: le16(2), sampleRate: le32(4), bits: le16(14) };
    } else if (id === 'data') {
      if (!format || format.channels === 0 || format.bits === 0 || format.sampleRate === 0) break;
      const frames = Math.floor(
        Math.min(chunkSize, size - at - 8) / (format.channels * (format.bits / 8)),
      );
      return { codec: 'wav', ...format, frames, seconds: frames / format.sampleRate };
    }
    at += 8 + chunkSize + (chunkSize % 2);
  }
  throw new PackageError('WAV file without format or data');
}

/** The format and length of a FLAC file, from its STREAMINFO block. */
export function flacInfo(head: Uint8Array): AudioInfo {
  if (ascii(head, 0, 4) !== 'fLaC' || ((head[4] ?? 0) & 0x7f) !== 0)
    throw new PackageError('Not a FLAC file');
  const info = head.subarray(8);
  const sampleRate = ((info[10] ?? 0) << 12) | ((info[11] ?? 0) << 4) | ((info[12] ?? 0) >> 4);
  const channels = (((info[12] ?? 0) >> 1) & 0x07) + 1;
  const bits = ((((info[12] ?? 0) & 0x01) << 4) | ((info[13] ?? 0) >> 4)) + 1;
  const frames = ((info[13] ?? 0) & 0x0f) * 2 ** 32 + be32(info, 14);
  if (sampleRate === 0) throw new PackageError('Damaged FLAC file');
  return { codec: 'flac', sampleRate, channels, bits, frames, seconds: frames / sampleRate };
}
