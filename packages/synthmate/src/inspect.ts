/**
 * What a SynthMate package holds, checked, before anything touches Live. Every file is listed
 * with its state; nothing is extracted or run here.
 */
import { checkPackagePath } from './paths.js';
import {
  manifestSchema,
  mixFileSchema,
  scenesFileSchema,
  SMX_FORMAT,
  SMX_MAX_VERSION,
  soundFileSchema,
  type SmxManifest,
} from './manifest.js';
import { flacInfo, parseMidi, wavInfo, type AudioInfo, type ParsedNote } from './media.js';
import {
  listEntries,
  PackageError,
  readEntry,
  type RandomAccess,
  type ZipEntryInfo,
} from './zip.js';

export type LayerEngine = 'synthmate' | 'surge-xt' | 'drums' | 'audio' | 'unknown';

export interface SmxLayer {
  id: string;
  label: string;
  engine: LayerEngine;
  /** False for a stem in the package whose source the manifest does not declare. */
  declared: boolean;
  midi: { path: string; notes: ParsedNote[]; endBeats: number } | null;
  stem: ({ path: string } & AudioInfo) | null;
  frozen: ({ path: string; upToDate: boolean | null } & AudioInfo) | null;
  /** Surge XT: the exact state of the sound (.fxp) and the factory patch it came from. */
  surge: { state: string | null; patch: string | null } | null;
  sfz: string | null;
  /** The sound the musician chose, and whether the stem carries it. */
  sound: { identity: string | null; label: string | null; stemSound: string | null };
  /** Ways of playing SynthMate applies live (arpeggiator, Fantasma): not in the written MIDI. */
  liveModes: string[];
  muted: boolean;
}

export interface SmxSection {
  name: string;
  startBar: number;
  bars: number;
}

export interface SmxFileState {
  path: string;
  bytes: number;
  state: 'ok' | 'missing' | 'changed' | 'unlisted' | 'refused';
  reason?: string;
}

export interface SmxInspection {
  fileName: string;
  bytes: number;
  version: number;
  app: string;
  createdAt: string | null;
  project: { id: string; name: string };
  exportMode: string | null;
  tempo: number;
  beatsPerBar: number;
  /** SynthMate writes x/4 (its MIDI says so too). */
  denominator: number;
  lengthBars: number;
  sections: SmxSection[];
  layers: SmxLayer[];
  mixReference: ({ path: string } & AudioInfo) | null;
  dependencies: SmxManifest['dependencies'];
  caveats: string[];
  files: SmxFileState[];
  warnings: string[];
}

const SMALL = 8 * 1024 * 1024;
const PROJECT_MAX = 32 * 1024 * 1024;
const hex = (n: number) => n.toString(16).padStart(8, '0');
const json = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));

/** Engine of a stem the manifest forgot: SynthMate's drums are its `ritmo` source. */
const ORPHAN_ENGINE: Record<string, LayerEngine> = { ritmo: 'drums', audio1: 'audio' };
const ORPHAN_LABEL: Record<string, string> = { ritmo: 'Ritmo', audio1: 'Instrumento' };

const knownEngine = (engine: string): LayerEngine =>
  engine === 'synthmate' || engine === 'surge-xt' || engine === 'drums' || engine === 'audio'
    ? engine
    : 'unknown';

export async function inspectPackage(file: RandomAccess, fileName: string): Promise<SmxInspection> {
  const entries = await listEntries(file);
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const manifestEntry = byPath.get('manifest.json');
  if (!manifestEntry) throw new PackageError('Not a SynthMate package (no manifest.json)');
  const raw = json(await readEntry(file, manifestEntry, 1024 * 1024)) as Record<string, unknown>;
  if (raw.format !== SMX_FORMAT) throw new PackageError('Not a SynthMate package');
  if (typeof raw.version === 'number' && raw.version > SMX_MAX_VERSION) {
    throw new PackageError(
      `The package is version ${String(raw.version)}: StudioMate reads up to ${String(SMX_MAX_VERSION)}`,
    );
  }
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) throw new PackageError('manifest.json is incomplete or unexpected');
  const manifest = parsed.data;

  const warnings: string[] = [];
  const { files, usable } = checkFiles(manifest, entries, byPath);
  for (const f of files)
    if (f.state !== 'ok') warnings.push(`${f.path}: ${f.state}${f.reason ? ` (${f.reason})` : ''}`);

  const small = async (path: string | undefined, max = SMALL): Promise<Uint8Array | null> => {
    const entry = path ? usable.get(path) : undefined;
    if (!entry) return null;
    try {
      return await readEntry(file, entry, max);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : String(error));
      return null;
    }
  };
  const audio = async (
    path: string | undefined,
  ): Promise<({ path: string } & AudioInfo) | null> => {
    const entry = path ? usable.get(path) : undefined;
    if (!entry || !path) return null;
    try {
      const read = (offset: number, length: number) =>
        file.read(entry.offset + offset, Math.max(0, Math.min(length, entry.size - offset)));
      const info = path.endsWith('.flac')
        ? flacInfo(await read(0, 42))
        : await wavInfo(read, entry.size);
      return { path, ...info };
    } catch (error) {
      warnings.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const project = await small('project.synthmate', PROJECT_MAX);
  const liveModes = project ? liveModesOf(json(project)) : {};
  const mixBytes = await small('mix/mix.json');
  const mix = mixBytes ? mixFileSchema.safeParse(json(mixBytes)) : null;
  const muted = mix?.success ? mix.data.muted : {};

  const layers: SmxLayer[] = [];
  for (const source of manifest.sources) {
    const midiBytes = await small(source.midi);
    let midi: SmxLayer['midi'] = null;
    if (midiBytes && source.midi) {
      try {
        const parsedMidi = parseMidi(midiBytes);
        midi = { path: source.midi, notes: parsedMidi.notes, endBeats: parsedMidi.endBeats };
      } catch (error) {
        warnings.push(`${source.midi}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const soundBytes = await small(source.sound, 1024 * 1024);
    const sound = soundBytes ? soundFileSchema.safeParse(json(soundBytes)) : null;
    const chosen = sound?.success
      ? sound.data.implementations.find((impl) => impl.role === 'chosen')
      : undefined;
    const frozen = await audio(source.frozen);
    const surgeState =
      source.surge?.state && usable.has(source.surge.state) ? source.surge.state : null;
    layers.push({
      id: source.id,
      label: source.label,
      engine: knownEngine(source.engine),
      declared: true,
      midi,
      stem: await audio(source.stem),
      frozen: frozen
        ? { ...frozen, upToDate: sound?.success ? (sound.data.frozen?.upToDate ?? null) : null }
        : null,
      surge: source.surge ? { state: surgeState, patch: source.surge.patch ?? null } : null,
      sfz: source.sfz && usable.has(source.sfz) ? source.sfz : null,
      sound: {
        identity: source.identity ?? (sound?.success ? sound.data.identity : null),
        label: chosen?.label ?? null,
        stemSound: source.stemSound ?? null,
      },
      liveModes: liveModes[source.id] ?? [],
      muted: muted[source.id] === true,
    });
  }
  // Stems SynthMate rendered without declaring their source (its drums, today): kept as audio.
  for (const path of usable.keys()) {
    const match = /^audio\/stems\/([A-Za-z0-9_-]{1,40})\.wav$/.exec(path);
    const id = match?.[1];
    if (!id || layers.some((layer) => layer.id === id)) continue;
    warnings.push(`${path}: its layer is not declared in the manifest; imported as audio only`);
    layers.push({
      id,
      label: ORPHAN_LABEL[id] ?? id,
      engine: ORPHAN_ENGINE[id] ?? 'unknown',
      declared: false,
      midi: null,
      stem: await audio(path),
      frozen: null,
      surge: null,
      sfz: null,
      sound: { identity: null, label: null, stemSound: null },
      liveModes: [],
      muted: muted[id] === true,
    });
  }

  const beatsPerBar = manifest.tempo.beatsPerBar;
  const scenesBytes = await small('scenes/scenes.json');
  const sections = scenesBytes ? sectionsOf(json(scenesBytes), beatsPerBar) : [];
  const barOf = (beats: number) => Math.ceil(beats / beatsPerBar - 1e-6);
  const lengthBars = Math.max(
    1,
    ...sections.map((section) => section.startBar - 1 + section.bars),
    ...layers.map((layer) => (layer.midi ? barOf(layer.midi.endBeats) : 0)),
  );

  return {
    fileName,
    bytes: file.size,
    version: manifest.version,
    app: manifest.app ? `${manifest.app.name} ${manifest.app.version}` : 'SynthMate',
    createdAt: manifest.createdAt ?? null,
    project: { id: manifest.project.id, name: manifest.project.name },
    exportMode: manifest.mode ?? null,
    tempo: manifest.tempo.bpm,
    beatsPerBar,
    denominator: 4,
    lengthBars,
    sections,
    layers,
    mixReference: await audio('audio/mix.wav'),
    dependencies: manifest.dependencies,
    caveats: manifest.caveats,
    files,
    warnings,
  };
}

/** Each listed file against the zip: present, same size and CRC, and an accepted path. */
function checkFiles(
  manifest: SmxManifest,
  entries: ZipEntryInfo[],
  byPath: Map<string, ZipEntryInfo>,
) {
  const files: SmxFileState[] = [];
  const usable = new Map<string, ZipEntryInfo>();
  const listed = new Set<string>();
  for (const listedFile of manifest.files) {
    listed.add(listedFile.path);
    const verdict = checkPackagePath(listedFile.path);
    const entry = byPath.get(listedFile.path);
    if (!verdict.ok) {
      files.push({
        path: listedFile.path,
        bytes: listedFile.bytes,
        state: 'refused',
        reason: verdict.reason,
      });
    } else if (!entry) {
      files.push({ path: listedFile.path, bytes: listedFile.bytes, state: 'missing' });
    } else if (entry.size !== listedFile.bytes || hex(entry.crc32) !== listedFile.crc32) {
      files.push({ path: listedFile.path, bytes: entry.size, state: 'changed' });
    } else {
      files.push({ path: listedFile.path, bytes: entry.size, state: 'ok' });
      usable.set(listedFile.path, entry);
    }
  }
  for (const entry of entries) {
    if (entry.path !== 'manifest.json' && !listed.has(entry.path)) {
      files.push({ path: entry.path, bytes: entry.size, state: 'unlisted' });
    }
  }
  return { files, usable };
}

/** Sections in bars, from the Línea's regions (ticks) and each section's length in bars. */
function sectionsOf(data: unknown, beatsPerBar: number): SmxSection[] {
  const parsed = scenesFileSchema.safeParse(data);
  if (!parsed.success) return [];
  const { sections, regions } = parsed.data;
  const bars = new Map(sections.map((s) => [s.id, s.bars * (s.repeats || 1)]));
  // Ticks per bar from a region whose section length is known; SynthMate counts 480 per beat.
  const sample = regions.find((r) => (bars.get(r.sectionId ?? '') ?? 0) > 0 && r.length > 0);
  const ticksPerBar = sample
    ? sample.length / (bars.get(sample.sectionId ?? '') ?? 1)
    : 480 * beatsPerBar;
  return regions
    .map((region) => ({
      name: region.name,
      startBar: Math.round(region.start / ticksPerBar) + 1,
      bars: Math.max(1, Math.round(region.length / ticksPerBar)),
    }))
    .sort((a, b) => a.startBar - b.startBar);
}

/** Per layer, the ways of playing that SynthMate only applies live (read, never trusted). */
function liveModesOf(project: unknown): Record<string, string[]> {
  const sounds = (
    project as { state?: { layerSounds?: Record<string, { values?: Record<string, unknown> }> } }
  ).state?.layerSounds;
  if (!sounds || typeof sounds !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [layer, sound] of Object.entries(sounds)) {
    const values = sound.values ?? {};
    const modes: string[] = [];
    if (Number(values.arpOn) > 0) modes.push('arpeggiator');
    if (Number(values.ghostOn) > 0) modes.push('ghost');
    if (modes.length > 0) out[layer] = modes;
  }
  return out;
}
