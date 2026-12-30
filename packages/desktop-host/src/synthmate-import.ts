/**
 * «Importar desde SynthMate» in the trusted process. It only opens the one .smx file the
 * person chose (or one listed from two fixed folders), reads it through the strict reader,
 * copies its checked files into a new folder of its own under ~/Music/StudioMate/Imports and
 * proposes one plan. Nothing in a package is run, and no existing file is overwritten.
 */
import { createReadStream } from 'node:fs';
import {
  mkdir,
  open,
  readdir,
  realpath,
  rm,
  stat,
  statfs,
  type FileHandle,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { StudioMateError, type AbletonAdapter, type LibraryMatch } from '@studiomate/contracts';
import {
  MAX_IMPORT_STEPS,
  beatsToBars,
  planImport,
  type ImportChoices,
  type ImportFolder,
  type ImportLiveFacts,
  type ImportPlan,
} from '@studiomate/core';
import {
  crc32Update,
  importSlug,
  inspectPackage,
  listEntries,
  safeFileName,
  type LayerMidi,
  type RandomAccess,
  type SmxInspection,
} from '@studiomate/synthmate';
import type { StudioSession } from './session.js';

/** Packages bigger than this are refused (SynthMate itself caps at 1.5 GiB). */
const MAX_PACKAGE_BYTES = 4 * 1024 ** 3 - 1;
const COPY_CHUNK = 1024 * 1024;

export const importsRoot = (home = homedir()) => join(home, 'Music', 'StudioMate', 'Imports');
const candidateFolders = (home: string) => [
  join(home, 'Downloads'),
  join(home, 'Music', 'StudioMate', 'Inbox'),
];

export interface PackageCandidate {
  path: string;
  name: string;
  bytes: number;
  modified: number;
}

/** .smx files in Downloads and ~/Music/StudioMate/Inbox: names only, never their content. */
export async function listCandidates(home = homedir()): Promise<PackageCandidate[]> {
  const found: PackageCandidate[] = [];
  for (const folder of candidateFolders(home)) {
    const names = await readdir(folder).catch((error: unknown) => {
      if ((error as { code?: string }).code === 'ENOENT') return [];
      throw error;
    });
    for (const name of names
      .filter((entry) => entry.toLowerCase().endsWith('.smx'))
      .slice(0, 200)) {
      const path = join(folder, name);
      const info = await stat(path);
      if (info.isFile()) found.push({ path, name, bytes: info.size, modified: info.mtimeMs });
    }
  }
  return found.sort((a, b) => b.modified - a.modified).slice(0, 30);
}

/** Opens a chosen package: a real file ending in .smx, within size. */
async function openPackage(
  path: string,
): Promise<{ file: RandomAccess; handle: FileHandle; real: string }> {
  if (!path.startsWith('/') || !path.toLowerCase().endsWith('.smx')) {
    throw new StudioMateError('INVALID_ARGUMENTS', 'Choose a SynthMate package (.smx)');
  }
  const real = await realpath(path).catch(() => {
    throw new StudioMateError('NOT_FOUND', 'That package is no longer there');
  });
  const info = await stat(real);
  if (!info.isFile() || info.size > MAX_PACKAGE_BYTES) {
    throw new StudioMateError('INVALID_ARGUMENTS', 'That is not a package StudioMate can read');
  }
  const handle = await open(real, 'r');
  const file: RandomAccess = {
    size: info.size,
    async read(offset, length) {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      return new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead);
    },
  };
  return { file, handle, real };
}

export async function inspectFile(path: string): Promise<SmxInspection> {
  const { file, handle, real } = await openPackage(path);
  try {
    return await inspectPackage(file, basename(real));
  } catch (error) {
    if (error instanceof StudioMateError) throw error;
    throw new StudioMateError(
      'INVALID_ARGUMENTS',
      error instanceof Error ? error.message : 'Unreadable package',
    );
  } finally {
    await handle.close();
  }
}

/**
 * Names the files Live will use get in the import folder: flat, numbered and safe, so Live
 * shows them in order and the Remote Script can check them by name.
 */
export function folderLayout(inspection: SmxInspection): Record<string, string> {
  const files: Record<string, string> = {};
  inspection.layers.forEach((layer, index) => {
    const label = `${String(index + 1).padStart(2, '0')} ${safeFileName(layer.label, layer.id)}`;
    if (layer.stem) files[layer.stem.path] = `${label}.wav`;
    if (layer.surge?.state) files[layer.surge.state] = `${label} (Surge XT).fxp`;
  });
  if (inspection.mixReference) files[inspection.mixReference.path] = 'Mezcla SynthMate.wav';
  return files;
}

/** The inspection for the interface: note lists become counts, paths stay package paths. */
export function summaryOf(inspection: SmxInspection) {
  return {
    ...inspection,
    layers: inspection.layers.map(({ sectionClips: _notes, ...layer }) => ({
      ...layer,
      midi: midiSummary(layer.midi),
      performedMidi: midiSummary(layer.performedMidi),
    })),
    files: inspection.files.filter((file) => file.state !== 'ok'),
    fileCount: inspection.files.length,
  };
}

/** Note counts only: the notes themselves stay in the host. */
function midiSummary(midi: LayerMidi | null) {
  return midi && { path: midi.path, notes: midi.notes.length, endBeats: midi.endBeats };
}

/** What Live holds now, for the planner: reads only. */
async function liveFacts(adapter: AbletonAdapter, signal: AbortSignal): Promise<ImportLiveFacts> {
  const [capabilities, liveSet, transport] = await Promise.all([
    adapter.getCapabilities(signal),
    adapter.getLiveSet(signal),
    adapter.getTransport(signal),
  ]);
  const settings = adapter.getSessionSettings ? await adapter.getSessionSettings(signal) : null;
  return {
    trackCount: liveSet.trackCount,
    sceneCount: liveSet.sceneCount,
    trackLimit: capabilities.limits.maxTracks,
    sceneLimit: capabilities.limits.maxScenes,
    tempo: transport.tempo,
    timeSignature: transport.timeSignature,
    locatorBars: (settings?.locators ?? []).flatMap((locator) =>
      locator.timeBeats === null
        ? []
        : [beatsToBars(locator.timeBeats, transport.timeSignature) + 1],
    ),
  };
}

/** A Live drum kit for SynthMate's drums, if the library has one. */
async function instrumentsFor(
  inspection: SmxInspection,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<Partial<Record<string, LibraryMatch>>> {
  const out: Partial<Record<string, LibraryMatch>> = {};
  const drums = inspection.layers.filter((layer) => layer.engine === 'drums' && layer.midi);
  if (drums.length === 0) return out;
  const { matches } = await adapter.searchLibrary('drums', 'Kit', 10, signal);
  const kit = matches.find((match) => match.isLoadable);
  if (kit) for (const layer of drums) out[layer.id] = kit;
  return out;
}

/** The plan an import would propose, with predicted file names: nothing is copied yet. */
export async function previewImport(
  session: StudioSession,
  path: string,
  choices: ImportChoices,
): Promise<{ inspection: SmxInspection; plan: ImportPlan }> {
  const inspection = await inspectFile(path);
  const plan = await session.readLive(async (adapter, signal) =>
    planImport(
      inspection,
      choices,
      await liveFacts(adapter, signal),
      { importId: 'preview', files: folderLayout(inspection) },
      await instrumentsFor(inspection, adapter, signal),
    ),
  );
  return { inspection, plan };
}

/**
 * Copies the package's checked files into a new import folder and proposes the plan. The
 * person still approves it in the app; a failed copy leaves nothing behind.
 */
export async function startImport(
  session: StudioSession,
  path: string,
  choices: ImportChoices,
  home = homedir(),
) {
  const { inspection, plan: preview } = await previewImport(session, path, choices);
  if (preview.facts.overLimit) {
    throw new StudioMateError(
      'LIMIT_EXCEEDED',
      'The import needs more tracks than Live allows: choose fewer layers or one representation per layer',
    );
  }
  const folder = await extract(path, inspection, home);
  const plan = await session.readLive(async (adapter, signal) =>
    planImport(
      inspection,
      choices,
      await liveFacts(adapter, signal),
      folder,
      await instrumentsFor(inspection, adapter, signal),
    ),
  );
  const proposed = await session.proposePlan(
    plan.goal,
    plan.steps,
    'manual',
    undefined,
    {
      ...plan.facts,
      folder: join(importsRoot(home), folder.importId),
    },
    MAX_IMPORT_STEPS,
  );
  return { plan: proposed, folder: join(importsRoot(home), folder.importId) };
}

/** A new folder per import: <project>-<date>, never one that exists. */
async function newImportFolder(inspection: SmxInspection, home: string): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const base = `${importSlug(inspection.project.name)}-${stamp}`;
  const root = importsRoot(home);
  await mkdir(root, { recursive: true });
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${String(n)}`;
    try {
      await mkdir(join(root, id));
      return id;
    } catch (error) {
      if ((error as { code?: string }).code !== 'EEXIST') throw error;
    }
  }
  throw new StudioMateError('CONFLICT', 'Could not create a new import folder');
}

async function extract(
  path: string,
  inspection: SmxInspection,
  home: string,
): Promise<ImportFolder> {
  const layout = folderLayout(inspection);
  const usable = new Set(
    inspection.files.filter((file) => file.state === 'ok').map((file) => file.path),
  );
  const { file, handle, real } = await openPackage(path);
  try {
    const entries = (await listEntries(file)).filter((entry) => usable.has(entry.path));
    const needed = entries.reduce(
      (sum, entry) => sum + entry.size * (layout[entry.path] ? 2 : 1),
      0,
    );
    const { bavail, bsize } = await statfs(home);
    if (bavail * bsize < needed * 1.1) {
      throw new StudioMateError('LIMIT_EXCEEDED', 'Not enough free disk space for this import');
    }
    const importId = await newImportFolder(inspection, home);
    const target = join(importsRoot(home), importId);
    try {
      for (const entry of entries) {
        // Every checked file goes into «paquete/» as it was; Live's files also get a flat name.
        const destinations = [join(target, 'paquete', ...entry.path.split('/'))];
        const flat = layout[entry.path];
        if (flat) destinations.push(join(target, flat));
        for (const destination of destinations) await copyEntry(real, entry, destination);
      }
    } catch (error) {
      await rm(target, { recursive: true, force: true });
      throw error;
    }
    return { importId, files: layout };
  } finally {
    await handle.close();
  }
}

/** Copies one stored entry, checking its CRC; a damaged file is removed and refused. */
async function copyEntry(
  packagePath: string,
  entry: { path: string; offset: number; size: number; crc32: number },
  destination: string,
) {
  await mkdir(dirname(destination), { recursive: true });
  const out = await open(destination, 'wx', 0o644); // 'wx': never overwrites
  let crc = 0xffffffff;
  try {
    if (entry.size > 0) {
      const stream = createReadStream(packagePath, {
        start: entry.offset,
        end: entry.offset + entry.size - 1,
        highWaterMark: COPY_CHUNK,
      });
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        crc = crc32Update(crc, chunk);
        await out.write(chunk);
      }
    }
  } finally {
    await out.close();
  }
  if ((crc ^ 0xffffffff) >>> 0 !== entry.crc32) {
    await rm(destination, { force: true });
    throw new StudioMateError('INVALID_ARGUMENTS', `Damaged file in the package: ${entry.path}`);
  }
}
