/**
 * A strict reader for SynthMate's container: a zip whose entries are all stored (no
 * compression), without zip64. It reads the central directory and hands out byte ranges; it
 * never decompresses, never follows a path and never runs anything.
 */

/** Reads bytes of the package on demand, so a package of hundreds of MB is never in memory. */
export interface RandomAccess {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

export interface ZipEntryInfo {
  path: string;
  /** Where the entry's bytes start in the package, and how many there are. */
  offset: number;
  size: number;
  crc32: number;
}

export class PackageError extends Error {}

export const ZIP_LIMITS = {
  entries: 4096,
  /** No zip64: SynthMate keeps every file and the whole package under 4 GiB. */
  bytes: 0xffff_ffff,
  pathLength: 240,
} as const;

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

const u16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, at: number) => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;

async function findEndOfDirectory(file: RandomAccess) {
  // The end record is 22 bytes plus a comment of up to 64 KiB.
  const tail = Math.min(file.size, 22 + 0xffff);
  const bytes = await file.read(file.size - tail, tail);
  for (let at = bytes.length - 22; at >= 0; at--) {
    if (u32(bytes, at) === EOCD) {
      return { count: u16(bytes, at + 10), size: u32(bytes, at + 12), offset: u32(bytes, at + 16) };
    }
  }
  throw new PackageError('Not a zip file');
}

/** Lists the entries, checked: stored, unencrypted, inside the file, without duplicates. */
export async function listEntries(file: RandomAccess): Promise<ZipEntryInfo[]> {
  if (file.size < 22 || file.size > ZIP_LIMITS.bytes) throw new PackageError('Unexpected size');
  const end = await findEndOfDirectory(file);
  if (end.count > ZIP_LIMITS.entries) throw new PackageError('Too many files in the package');
  if (end.offset + end.size > file.size) throw new PackageError('Damaged package');
  const directory = await file.read(end.offset, end.size);
  const entries: ZipEntryInfo[] = [];
  const seen = new Set<string>();
  let at = 0;
  for (let i = 0; i < end.count; i++) {
    if (u32(directory, at) !== CENTRAL) throw new PackageError('Damaged package');
    const flags = u16(directory, at + 8);
    const method = u16(directory, at + 10);
    const crc32 = u32(directory, at + 16);
    const compressed = u32(directory, at + 20);
    const size = u32(directory, at + 24);
    const nameLength = u16(directory, at + 28);
    const extraLength = u16(directory, at + 30);
    const commentLength = u16(directory, at + 32);
    const localOffset = u32(directory, at + 42);
    const path = new TextDecoder('utf-8', { fatal: true }).decode(
      directory.subarray(at + 46, at + 46 + nameLength),
    );
    at += 46 + nameLength + extraLength + commentLength;
    if ((flags & 1) !== 0) throw new PackageError('Encrypted packages are not supported');
    if (method !== 0 || compressed !== size) {
      throw new PackageError('Compressed entries are not supported (SynthMate stores them)');
    }
    if (path.endsWith('/')) continue; // a folder entry carries no data
    if (seen.has(path)) throw new PackageError(`File twice in the package: ${path}`);
    seen.add(path);
    const local = await file.read(localOffset, 30);
    if (u32(local, 0) !== LOCAL) throw new PackageError('Damaged package');
    const offset = localOffset + 30 + u16(local, 26) + u16(local, 28);
    if (offset + size > file.size) throw new PackageError('Damaged package');
    entries.push({ path, offset, size, crc32 });
  }
  return entries;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 in steps: start with 0xffffffff, feed chunks, finish with `^ 0xffffffff`. */
export function crc32Update(crc: number, bytes: Uint8Array): number {
  let c = crc;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return c >>> 0;
}

export const crc32 = (bytes: Uint8Array): number =>
  (crc32Update(0xffffffff, bytes) ^ 0xffffffff) >>> 0;

/** Reads one entry whole (small files only) and checks it against its CRC. */
export async function readEntry(
  file: RandomAccess,
  entry: ZipEntryInfo,
  maxBytes: number,
): Promise<Uint8Array> {
  if (entry.size > maxBytes) throw new PackageError(`Too large: ${entry.path}`);
  const bytes = await file.read(entry.offset, entry.size);
  if (crc32(bytes) !== entry.crc32) throw new PackageError(`Damaged file: ${entry.path}`);
  return bytes;
}
