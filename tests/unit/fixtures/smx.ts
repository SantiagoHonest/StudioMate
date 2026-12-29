// Synthetic SynthMate packages for tests: a stored zip, MIDI and WAV files written byte by
// byte, as SynthMate writes them. No real project, audio or MIDI of anyone.
import { crc32, type RandomAccess } from '@studiomate/synthmate';

export const text = (value: string) => new TextEncoder().encode(value);
export const hex = (n: number) => n.toString(16).padStart(8, '0');

/** A stored zip, as SynthMate writes it; `method` lets a test fake a compressed entry. */
export function zip(entries: { path: string; data: Uint8Array; method?: number }[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const { path, data, method = 0 } of entries) {
    const name = text(path);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, method, true);
    local.setUint32(14, crc32(data), true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, method, true);
    header.setUint32(16, crc32(data), true);
    header.setUint32(20, data.length, true);
    header.setUint32(24, data.length, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    central.push(new Uint8Array(header.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return concat([...chunks, ...central, new Uint8Array(end.buffer)]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * A one-track Standard MIDI File, 480 ticks per quarter note, at `bpm` (50 by default) and
 * optionally with a time signature event.
 */
export function midiFile(
  notes: { pitch: number; start: number; duration: number; velocity?: number }[],
  { bpm = 50, meter }: { bpm?: number; meter?: [number, number] } = {},
): Uint8Array {
  const events: { tick: number; bytes: number[] }[] = [];
  for (const note of notes) {
    events.push({
      tick: Math.round(note.start * 480),
      bytes: [0x90, note.pitch, note.velocity ?? 90],
    });
    events.push({
      tick: Math.round((note.start + note.duration) * 480),
      bytes: [0x80, note.pitch, 0],
    });
  }
  events.sort((a, b) => a.tick - b.tick || (a.bytes[0] ?? 0) - (b.bytes[0] ?? 0));
  const micro = Math.round(60_000_000 / bpm);
  const body: number[] = [
    0,
    0xff,
    0x51,
    3,
    (micro >>> 16) & 0xff,
    (micro >>> 8) & 0xff,
    micro & 0xff,
  ];
  if (meter) body.push(0, 0xff, 0x58, 4, meter[0], Math.log2(meter[1]), 24, 8);
  let last = 0;
  for (const event of events) {
    body.push(...variable(event.tick - last), ...event.bytes);
    last = event.tick;
  }
  body.push(0, 0xff, 0x2f, 0);
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const track = [0x4d, 0x54, 0x72, 0x6b, ...be32(body.length), ...body];
  return new Uint8Array([...head, ...track]);
}

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
function variable(value: number): number[] {
  const bytes = [value & 0x7f];
  let rest = value >>> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  return bytes;
}

/** A silent WAV: 8 kHz, mono, 16-bit. */
export function wavFile(seconds: number): Uint8Array {
  const frames = Math.round(seconds * 8000);
  const view = new DataView(new ArrayBuffer(44 + frames * 2));
  const ascii = (at: number, value: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + frames * 2, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, frames * 2, true);
  return new Uint8Array(view.buffer);
}

export const inMemory = (bytes: Uint8Array): RandomAccess => ({
  size: bytes.length,
  read: (offset, length) => Promise.resolve(bytes.slice(offset, offset + length)),
});
