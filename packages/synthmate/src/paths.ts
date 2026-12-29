/**
 * Which paths of a package StudioMate accepts. A path is only ever data: it is checked here,
 * and the files StudioMate writes get names of its own (see the importer).
 */

/** Top-level files and folders of the .smx format (SynthMate's docs/smx-formato.md). */
const KNOWN_ROOTS = new Set([
  'manifest.json',
  'project.synthmate',
  'LEEME-LIVE.md',
  'README-LIVE.md',
  'midi',
  'audio',
  'sounds',
  'instruments',
  'mix',
  'generative',
  'automation',
  'scenes',
]);

const KNOWN_EXTENSIONS = new Set([
  'json',
  'synthmate',
  'md',
  'mid',
  'wav',
  'flac',
  'fxp',
  'sfz',
  'txt',
]);

// eslint-disable-next-line no-control-regex -- control characters are exactly what it rejects
const UNSAFE = /[\u0000-\u001f\u007f\\:*?"<>|]/;

export type PathVerdict = { ok: true } | { ok: false; reason: string };

export function checkPackagePath(path: string): PathVerdict {
  if (path.length === 0 || path.length > 240) return { ok: false, reason: 'length' };
  if (path.startsWith('/') || UNSAFE.test(path)) return { ok: false, reason: 'characters' };
  const parts = path.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..' || part.startsWith('.'))) {
    return { ok: false, reason: 'segments' };
  }
  if (!KNOWN_ROOTS.has(parts[0] ?? '')) return { ok: false, reason: 'unknown folder' };
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (!path.includes('.') || !KNOWN_EXTENSIONS.has(extension)) {
    return { ok: false, reason: 'file type' };
  }
  return { ok: true };
}

/** A name safe for a file StudioMate writes: ASCII letters, digits, spaces and a few marks. */
export function safeFileName(label: string, fallback: string): string {
  const ascii = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return ascii.length > 0 ? ascii : fallback;
}

/** A folder name for one import: lowercase, digits and dashes. */
export function importSlug(name: string): string {
  return (
    safeFileName(name, 'synthmate')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'synthmate'
  );
}
