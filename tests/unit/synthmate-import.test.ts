import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planImport, type ImportLiveFacts } from '@studiomate/core';
import { previewImport, startImport, StudioSession } from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { crc32, inspectPackage, parseMidi, type RandomAccess } from '@studiomate/synthmate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Synthetic packages in SynthMate's .smx format (docs/smx-formato.md in SynthMate), checked
// against the simulator: this shows what StudioMate reads and proposes, not how Live behaves.

const text = (value: string) => new TextEncoder().encode(value);
const hex = (n: number) => n.toString(16).padStart(8, '0');

/** A stored zip, as SynthMate writes it; `method` lets a test fake a compressed entry. */
function zip(entries: { path: string; data: Uint8Array; method?: number }[]): Uint8Array {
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

/** A one-track Standard MIDI File, 480 ticks per beat, at 50 BPM. */
function midiFile(notes: { pitch: number; start: number; duration: number }[]): Uint8Array {
  const events: { tick: number; bytes: number[] }[] = [];
  for (const note of notes) {
    events.push({ tick: note.start * 480, bytes: [0x90, note.pitch, 90] });
    events.push({ tick: (note.start + note.duration) * 480, bytes: [0x80, note.pitch, 0] });
  }
  events.sort((a, b) => a.tick - b.tick || (a.bytes[0] ?? 0) - (b.bytes[0] ?? 0));
  const body: number[] = [0, 0xff, 0x51, 3, 0x12, 0x4f, 0x80]; // 1 200 000 µs per beat = 50 BPM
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
function wavFile(seconds: number): Uint8Array {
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

interface PackageOptions {
  version?: number;
  /** Paths listed in the manifest with a wrong CRC. */
  tamper?: string[];
  extra?: { path: string; data: Uint8Array }[];
}

/** A package like the real one: Surge XT base, SynthMate pad, undeclared drums stem. */
function smxPackage({ version = 2, tamper = [], extra = [] }: PackageOptions = {}): Uint8Array {
  // 50 BPM, 4/4: 8 bars = 32 beats = 38.4 s.
  const files = [
    {
      path: 'midi/tracks/base.mid',
      data: midiFile([
        { pitch: 36, start: 0, duration: 16 },
        { pitch: 43, start: 16, duration: 16 },
      ]),
    },
    {
      path: 'midi/tracks/colchon.mid',
      data: midiFile([
        { pitch: 60, start: 0, duration: 4 },
        { pitch: 64, start: 16, duration: 4 },
      ]),
    },
    { path: 'audio/stems/base.wav', data: wavFile(38.4) },
    { path: 'audio/stems/colchon.wav', data: wavFile(38.4) },
    { path: 'audio/stems/ritmo.wav', data: wavFile(38.4) },
    { path: 'audio/mix.wav', data: wavFile(38.4) },
    { path: 'sounds/surge/base.fxp', data: text('CcnK fake surge state') },
    {
      path: 'scenes/scenes.json',
      data: text(
        JSON.stringify({
          sections: [
            { id: 's1', name: 'Vacío', bars: 4, repeats: 1 },
            { id: 's2', name: 'Órbita', bars: 4, repeats: 1 },
          ],
          regions: [
            { name: 'Vacío', start: 0, length: 7680, sectionId: 's1' },
            { name: 'Órbita', start: 7680, length: 7680, sectionId: 's2' },
          ],
        }),
      ),
    },
    {
      path: 'mix/mix.json',
      data: text(JSON.stringify({ volumes: {}, muted: { base: false }, solo: [] })),
    },
    ...extra,
  ];
  const manifest = {
    format: 'synthmate-exchange',
    version,
    app: { name: 'SynthMate', version: '0.1.0' },
    project: { id: 'p-test', name: 'Mi primer proyecto' },
    mode: 'hybrid',
    tempo: { bpm: 50, beatsPerBar: 4 },
    audio: { sampleRate: 8000, format: 'pcm16' },
    live: { tracks: [], shared: [], empty: [], limit: 8 },
    sources: [
      {
        id: 'base',
        label: 'Base',
        engine: 'surge-xt',
        midi: 'midi/tracks/base.mid',
        stem: 'audio/stems/base.wav',
        stemSound: 'own',
        surge: { patch: 'Pads/Still', state: 'sounds/surge/base.fxp' },
      },
      {
        id: 'colchon',
        label: 'Colchón',
        engine: 'synthmate',
        midi: 'midi/tracks/colchon.mid',
        stem: 'audio/stems/colchon.wav',
      },
    ],
    files: files.map((file) => ({
      path: file.path,
      bytes: file.data.length,
      crc32: tamper.includes(file.path) ? '00000000' : hex(crc32(file.data)),
    })),
    dependencies: [
      {
        name: 'Surge XT',
        version: '1.3 o posterior',
        required: true,
        why: 'Para el sonido de Base',
      },
    ],
    caveats: ['El sintetizador de SynthMate no existe en Live.'],
  };
  return zip([{ path: 'manifest.json', data: text(JSON.stringify(manifest)) }, ...files]);
}

const inMemory = (bytes: Uint8Array): RandomAccess => ({
  size: bytes.length,
  read: (offset, length) => Promise.resolve(bytes.slice(offset, offset + length)),
});

const LIVE: ImportLiveFacts = {
  trackCount: 0,
  sceneCount: 8,
  trackLimit: 8,
  sceneLimit: 16,
  tempo: 120,
  timeSignature: { numerator: 4, denominator: 4 },
  locatorBars: [],
};
const FOLDER = {
  importId: 'test',
  files: {
    'audio/stems/base.wav': '01 Base.wav',
    'audio/stems/colchon.wav': '02 Colchon.wav',
    'audio/stems/ritmo.wav': '03 Ritmo.wav',
  },
};

describe('SynthMate package reader', () => {
  it('reads layers, sections and lengths, and finds the stem the manifest forgot', async () => {
    const inspection = await inspectPackage(inMemory(smxPackage()), 'test.smx');
    expect(inspection.project.name).toBe('Mi primer proyecto');
    expect(inspection.sections).toEqual([
      { name: 'Vacío', startBar: 1, bars: 4 },
      { name: 'Órbita', startBar: 5, bars: 4 },
    ]);
    expect(inspection.lengthBars).toBe(8);
    expect(inspection.layers.map((layer) => [layer.id, layer.engine, layer.declared])).toEqual([
      ['base', 'surge-xt', true],
      ['colchon', 'synthmate', true],
      ['ritmo', 'drums', false],
    ]);
    const [base] = inspection.layers;
    if (!base) throw new Error('no layers');
    expect(base.midi?.notes).toHaveLength(2);
    expect(base.stem?.seconds).toBeCloseTo(38.4, 2);
    expect(base.surge?.state).toBe('sounds/surge/base.fxp');
    expect(inspection.warnings.some((warning) => warning.includes('ritmo.wav'))).toBe(true);
  });

  it('parses tempo and notes in beats from a MIDI file', () => {
    const midi = parseMidi(midiFile([{ pitch: 60, start: 1, duration: 0.5 }]));
    expect(midi.tempo).toBe(50);
    expect(midi.notes).toEqual([{ pitch: 60, start: 1, duration: 0.5, velocity: 90, channel: 0 }]);
  });

  it('never uses a file that changed, a path outside the package or an unlisted file', async () => {
    const evil = { path: '../../evil.wav', data: wavFile(1) };
    const hidden = { path: 'audio/stems/hidden.wav', data: wavFile(1) };
    const bytes = smxPackage({ tamper: ['audio/stems/colchon.wav'], extra: [evil] });
    // An entry the manifest does not list: added after packing.
    const withHidden = zip([...(await entriesOf(bytes)), hidden]);
    const inspection = await inspectPackage(inMemory(withHidden), 'test.smx');
    const state = (path: string) => inspection.files.find((file) => file.path === path)?.state;
    expect(state('audio/stems/colchon.wav')).toBe('changed');
    expect(state('../../evil.wav')).toBe('refused');
    expect(state('audio/stems/hidden.wav')).toBe('unlisted');
    expect(inspection.layers.find((layer) => layer.id === 'colchon')?.stem).toBeNull();
    expect(inspection.layers.some((layer) => layer.id === 'hidden')).toBe(false);
  });

  it('refuses newer versions, compressed entries and files that are not packages', async () => {
    await expect(inspectPackage(inMemory(smxPackage({ version: 3 })), 'x.smx')).rejects.toThrow(
      /version 3/,
    );
    const compressed = zip([{ path: 'manifest.json', data: text('{}'), method: 8 }]);
    await expect(inspectPackage(inMemory(compressed), 'x.smx')).rejects.toThrow(/Compressed/);
    await expect(
      inspectPackage(inMemory(text('not a zip at all, sorry')), 'x.smx'),
    ).rejects.toThrow(/zip/);
  });
});

/** The entries of a package, to rebuild it with one more. */
async function entriesOf(bytes: Uint8Array) {
  const { listEntries } = await import('@studiomate/synthmate');
  return (await listEntries(inMemory(bytes))).map((entry) => ({
    path: entry.path,
    data: bytes.slice(entry.offset, entry.offset + entry.size),
  }));
}

describe('import planner', () => {
  it('picks per mode what each layer has, and says what is approximate', async () => {
    const inspection = await inspectPackage(inMemory(smxPackage()), 'test.smx');
    const reps = (mode: 'sound' | 'editing' | 'hybrid') =>
      planImport(inspection, { mode }, LIVE, FOLDER).facts.layers.map((row) => row.representation);
    expect(reps('hybrid')).toEqual(['midi', 'audio', 'audio']);
    expect(reps('sound')).toEqual(['audio', 'audio', 'audio']);
    expect(reps('editing')).toEqual(['midi', 'midi', 'audio']);

    const hybrid = planImport(inspection, { mode: 'hybrid' }, LIVE, FOLDER);
    expect(hybrid.facts.layers.map((row) => row.fidelity)).toEqual([
      'exact-after-step',
      'exact',
      'exact',
    ]);
    expect(hybrid.facts.manualSteps[0]).toContain('Surge XT');
    const editing = planImport(inspection, { mode: 'editing' }, LIVE, FOLDER);
    expect(editing.facts.layers[1]?.fidelity).toBe('approximate');
    // Tempo and locators come with it; nothing else of the set is touched.
    expect(hybrid.steps.map((step) => step.operation)).toContain('set_tempo');
    expect(hybrid.steps.filter((step) => step.operation === 'add_locator')).toHaveLength(2);
  });

  it('counts tracks against Live Lite and offers ways to fit', async () => {
    const inspection = await inspectPackage(inMemory(smxPackage()), 'test.smx');
    const full = { ...LIVE, trackCount: 6 };
    const both = planImport(
      inspection,
      { mode: 'hybrid', layers: { base: 'both', colchon: 'both' } },
      full,
      FOLDER,
    );
    expect(both.facts.tracksNeeded).toBe(5);
    expect(both.facts.overLimit).toBe(true);
    expect(both.facts.strategies[0]).toContain('una sola representación');
    const unlimited = planImport(
      inspection,
      { mode: 'hybrid' },
      { ...LIVE, trackLimit: null },
      FOLDER,
    );
    expect(unlimited.facts.tracksAvailable).toBeNull();
    expect(unlimited.facts.overLimit).toBe(false);
  });
});

describe('importing into the simulator', () => {
  let home: string;
  let simulator: SimulatedAbletonAdapter;
  let session: StudioSession;
  let packagePath: string;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'sm-import-'));
    simulator = new SimulatedAbletonAdapter();
    await mkdir(join(home, 'state'));
    session = new StudioSession({ directory: join(home, 'state'), simulator: () => simulator });
    await session.connect('simulator');
    await session.setProfile('assisted');
    packagePath = join(home, 'proyecto.smx');
    await writeFile(packagePath, smxPackage());
  });
  afterEach(() => rm(home, { recursive: true, force: true }));

  it('copies the checked files to a new folder and imports aligned into the Arrangement', async () => {
    const { plan, folder } = await startImport(
      session,
      packagePath,
      { mode: 'hybrid', sectionScenes: true },
      home,
    );
    expect(plan.ready).toBe(true);
    expect(folder.startsWith(join(home, 'Music', 'StudioMate', 'Imports'))).toBe(true);
    const flat = await readdir(folder);
    expect(flat).toEqual(
      expect.arrayContaining([
        '01 Base.wav',
        '01 Base (Surge XT).fxp',
        '02 Colchon.wav',
        '03 Ritmo.wav',
        'paquete',
      ]) as unknown,
    );

    const done = await session.approvePlan(plan.id, plan.fingerprint);
    expect(done.status).toBe('done');
    const tracks = (await session.studio()).tracks;
    const named = (name: string) => {
      const found = tracks.find((track) => track.name === name);
      if (!found) throw new Error(`no track ${name}`);
      return found;
    };
    expect(named('Base').type).toBe('midi');
    expect(named('Colchón').type).toBe('audio');
    expect(named('Ritmo').type).toBe('audio');
    const baseClips = await simulator.getArrangementClips(named('Base').id);
    expect(baseClips).toEqual([
      expect.objectContaining({ startBeats: 0, endBeats: 32, noteCount: 2 }),
    ]);
    const ritmoClips = await simulator.getArrangementClips(named('Ritmo').id);
    expect(ritmoClips[0]).toMatchObject({ startBeats: 0, isAudio: true, warping: false });
    expect((await simulator.getTransport()).tempo).toBe(50);
    const settings = await simulator.getSessionSettings();
    expect(settings.locators.map((locator) => locator.name)).toEqual(['Vacío', 'Órbita']);
    // Section scenes: new scenes after the existing eight, with the MIDI part cut by section.
    const live = await simulator.getLiveSet();
    expect(live.sceneCount).toBe(10);
  });

  it('never overwrites: a second import gets its own folder, existing clips are refused', async () => {
    const first = await startImport(session, packagePath, { mode: 'sound' }, home);
    const second = await startImport(session, packagePath, { mode: 'sound' }, home);
    expect(second.folder).not.toBe(first.folder);
    expect(second.folder.endsWith('-2')).toBe(true);
  });

  it('refuses an import that does not fit, before copying anything', async () => {
    for (let i = 0; i < 5; i++)
      await simulator.applyChange(
        { kind: 'create_track', trackType: 'midi' },
        AbortSignal.timeout(1000),
        `fill-${String(i)}aaaa`,
      );
    const { plan } = await previewImport(session, packagePath, {
      mode: 'hybrid',
      layers: { base: 'both' },
    });
    expect(plan.facts.overLimit).toBe(true);
    await expect(
      startImport(session, packagePath, { mode: 'hybrid', layers: { base: 'both' } }, home),
    ).rejects.toThrow(/more tracks/);
    await expect(readdir(join(home, 'Music', 'StudioMate', 'Imports'))).rejects.toThrow();
  });

  it('refuses import steps proposed from outside the app', async () => {
    const steps = [
      {
        id: 'a',
        operation: 'import_audio_clip',
        args: { trackId: 'track-1', importId: 'x', file: 'a.wav', startBar: 1, lengthBeats: 4 },
      },
    ];
    await expect(session.proposePlan('x', steps, 'external', 'Claude')).rejects.toThrow(
      /only prepared by StudioMate/,
    );
    await expect(session.proposePlan('x', steps, 'assistant')).rejects.toThrow(
      /only prepared by StudioMate/,
    );
  });
});
