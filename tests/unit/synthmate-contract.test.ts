import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  planImport,
  type ImportChoices,
  type ImportLiveFacts,
  type PlanStepInput,
} from '@studiomate/core';
import { startImport, StudioSession } from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { crc32, inspectPackage, type SmxInspection } from '@studiomate/synthmate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hex, inMemory, midiFile, text, wavFile, zip } from './fixtures/smx.js';

// Contract 2.1 of SynthMate's .smx (docs/integrations/SYNTHMATE_CONTRACT.md): performed MIDI,
// faders in dB with pan and color, the meter's beat unit and a declared drums layer. SynthMate
// does not write these fields yet (checked 2026-12-29): these packages are synthetic, built to
// the agreed contract; a real one is checked in the joint validation.

// 90 BPM (quarter notes), 6/8: a bar is 3 quarter notes, 8 bars are 24 beats = 16 s.
const BPM = 90;
const SECONDS = 16;
const WRITTEN = [
  { pitch: 60, start: 0, duration: 12 },
  { pitch: 67, start: 12, duration: 12 },
];
// The arpeggiator turns each held note into eighth notes (0.5 beats).
const PERFORMED = Array.from({ length: 48 }, (_, i) => ({
  pitch: (i < 24 ? 60 : 67) + (i % 3) * 4,
  start: i * 0.5,
  duration: 0.5,
}));
const DRUMS = [
  { pitch: 36, start: 0, duration: 0.25 },
  { pitch: 42, start: 1, duration: 0.25 },
  { pitch: 38, start: 1.5, duration: 0.25 },
  { pitch: 36, start: 3, duration: 0.25 },
];

interface Options {
  /** A v2 package as SynthMate writes it today: none of the 2.1 fields. */
  legacy?: boolean;
  stemsIncludeMix?: boolean;
  /** Tempo and meter written in the MIDI files (default: the manifest's). */
  midiBpm?: number;
  midiMeter?: [number, number];
  /** Performed MIDI note for note equal to the written one (a layer without generative clips). */
  samePerformed?: boolean;
  /** Effects after Surge XT that sound. */
  postFx?: string[];
  muted?: string[];
  solo?: string[];
  /** The base layer's own clip per section: 5 quarter notes in bars of 3. */
  sectionClips?: boolean;
}

function contractPackage({
  legacy = false,
  stemsIncludeMix,
  midiBpm = BPM,
  midiMeter = [6, 8],
  samePerformed = false,
  postFx = ['tape', 'reverb'],
  muted = [],
  solo = [],
  sectionClips = false,
}: Options = {}): Uint8Array {
  const midi = (notes: typeof WRITTEN) => midiFile(notes, { bpm: midiBpm, meter: midiMeter });
  const files = [
    { path: 'midi/tracks/arpa.mid', data: midi(WRITTEN) },
    { path: 'midi/tracks/base.mid', data: midi(WRITTEN) },
    { path: 'audio/stems/arpa.wav', data: wavFile(SECONDS) },
    { path: 'audio/stems/base.wav', data: wavFile(SECONDS) },
    { path: 'audio/stems/ritmo.wav', data: wavFile(SECONDS) },
    { path: 'sounds/surge/base.fxp', data: text('CcnK fake surge state') },
    {
      path: 'sounds/base.json',
      data: text(
        JSON.stringify({
          format: 2,
          identity: 'surge-xt:Pads/Still',
          chosen: 'surge-xt',
          implementations: [],
          frozen: null,
          postFx: postFx.map((type) => ({ type, params: {}, equivalence: 'approximate' })),
        }),
      ),
    },
    {
      path: 'project.synthmate',
      data: text(
        JSON.stringify({ state: { layerSounds: { arpa: { values: { arpOn: 1, ghostOn: 1 } } } } }),
      ),
    },
    {
      path: 'scenes/scenes.json',
      data: text(
        JSON.stringify({
          ...(sectionClips
            ? {
                sectionClips: {
                  a: {
                    base: { midi: 'midi/sections/a/base.mid', lengthTicks: 2400 },
                    arpa: { midi: 'midi/sections/a/arpa.mid', lengthTicks: 2880, generative: true },
                    ritmo: { midi: 'midi/sections/a/ritmo.mid', lengthTicks: 1440, off: true },
                  },
                },
              }
            : {}),
          sections: [
            { id: 'a', name: 'Tema', bars: 4, repeats: 1 },
            { id: 'b', name: 'Vuelta', bars: 4, repeats: 1 },
          ],
          // 480 ticks per quarter note: a 6/8 bar is 1440 ticks.
          regions: [
            { name: 'Tema', start: 0, length: 5760, sectionId: 'a' },
            { name: 'Vuelta', start: 5760, length: 5760, sectionId: 'b' },
          ],
        }),
      ),
    },
    { path: 'automation/lanes.json', data: text('[]') },
    {
      path: 'mix/mix.json',
      data: text(
        JSON.stringify({
          volumes: { arpa: 0.8, base: 0.7 },
          muted: Object.fromEntries(muted.map((id) => [id, true])),
          solo,
          ...(legacy
            ? {}
            : {
                layers: {
                  arpa: { gainDb: null, pan: 0.2, color: '#a050ff' },
                  base: { gainDb: -6, pan: -0.5, color: '#123456' },
                  ritmo: { gainDb: -3, pan: 0, color: '#ff8800' },
                },
                ...(stemsIncludeMix === undefined ? {} : { stemsIncludeMix }),
              }),
        }),
      ),
    },
  ];
  if (!legacy) {
    files.push(
      { path: 'midi/performed/arpa.mid', data: midi(samePerformed ? WRITTEN : PERFORMED) },
      { path: 'midi/tracks/ritmo.mid', data: midi(DRUMS) },
    );
  }
  if (sectionClips) {
    const many = Array.from({ length: 300 }, (_, i) => ({
      pitch: 48 + (i % 12),
      start: (i % 10) * 0.5,
      duration: 0.25,
    }));
    for (const id of ['base', 'arpa', 'ritmo']) {
      files.push({ path: `midi/sections/a/${id}.mid`, data: midi(many) });
    }
  }
  const sources = [
    {
      id: 'arpa',
      label: 'Arpa',
      engine: 'synthmate',
      midi: 'midi/tracks/arpa.mid',
      stem: 'audio/stems/arpa.wav',
      ...(legacy ? {} : { performedMidi: 'midi/performed/arpa.mid' }),
    },
    {
      id: 'base',
      label: 'Base',
      engine: 'surge-xt',
      midi: 'midi/tracks/base.mid',
      stem: 'audio/stems/base.wav',
      stemSound: 'own',
      surge: { patch: 'Pads/Still', state: 'sounds/surge/base.fxp' },
      sound: 'sounds/base.json',
    },
    ...(legacy
      ? []
      : [
          {
            id: 'ritmo',
            label: 'Ritmo',
            engine: 'drums',
            midi: 'midi/tracks/ritmo.mid',
            stem: 'audio/stems/ritmo.wav',
          },
        ]),
  ];
  const manifest = {
    format: 'synthmate-exchange',
    version: 2,
    app: { name: 'SynthMate', version: '0.2.0' },
    project: { id: 'p-contract', name: 'Contrato' },
    mode: 'hybrid',
    tempo: legacy ? { bpm: BPM, beatsPerBar: 6 } : { bpm: BPM, beatsPerBar: 6, beatUnit: 8 },
    audio: { sampleRate: 8000, format: 'pcm16' },
    live: { tracks: [], shared: [], empty: [], limit: 8 },
    sources,
    files: files.map((file) => ({
      path: file.path,
      bytes: file.data.length,
      crc32: hex(crc32(file.data)),
    })),
    dependencies: [],
    caveats: [],
  };
  return zip([{ path: 'manifest.json', data: text(JSON.stringify(manifest)) }, ...files]);
}

const inspect = (options?: Options) =>
  inspectPackage(inMemory(contractPackage(options)), 'contrato.smx');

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
    'audio/stems/arpa.wav': '01 Arpa.wav',
    'audio/stems/base.wav': '02 Base.wav',
    'audio/stems/ritmo.wav': '03 Ritmo.wav',
  },
};

const plan = (inspection: SmxInspection, choices: ImportChoices) =>
  planImport(inspection, choices, LIVE, FOLDER);

const stepsFor = (steps: PlanStepInput[], id: string) =>
  steps.filter((step) => step.id === id || step.id.startsWith(`${id}-`));

const rowOf = (rows: ReturnType<typeof plan>['facts']['layers'], id: string) => {
  const row = rows.find((candidate) => candidate.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return row;
};

describe('contract 2.1: reading', () => {
  it('reads performed MIDI, faders, the beat unit and the declared drums', async () => {
    const inspection = await inspect();
    expect(inspection.warnings).toEqual([]);
    expect(inspection.contract).toEqual(['beatUnit', 'performedMidi', 'mix.layers', 'drums MIDI']);
    expect([inspection.beatsPerBar, inspection.denominator, inspection.meterKind]).toEqual([
      6,
      8,
      'compound',
    ]);
    expect(inspection.sections).toEqual([
      { id: 'a', name: 'Tema', startBar: 1, bars: 4 },
      { id: 'b', name: 'Vuelta', startBar: 5, bars: 4 },
    ]);
    expect(inspection.lengthBars).toBe(8);
    const [arpa, base, ritmo] = inspection.layers;
    expect(arpa?.midi?.notes).toHaveLength(2);
    expect(arpa?.performedMidi?.notes).toHaveLength(48);
    expect(arpa?.liveModes).toEqual(['arpeggiator', 'ghost']);
    // A silent fader has no dB in JSON: null is Live's floor.
    expect(arpa?.mix).toEqual({ gainDb: -70, pan: 0.2, color: '#a050ff' });
    expect(base?.mix).toEqual({ gainDb: -6, pan: -0.5, color: '#123456' });
    expect(ritmo).toMatchObject({ id: 'ritmo', engine: 'drums', declared: true });
    expect(ritmo?.midi?.notes.map((note) => note.pitch)).toEqual([36, 42, 38, 36]);
    expect(inspection.stemsIncludeMix).toBe(true);
  });

  it('keeps reading packages without the 2.1 fields as before', async () => {
    const inspection = await inspect({ legacy: true, midiMeter: [6, 4] });
    expect(inspection.contract).toEqual([]);
    expect([inspection.denominator, inspection.meterKind]).toEqual([4, 'simple']);
    expect(inspection.layers.find((layer) => layer.id === 'arpa')?.performedMidi).toBeNull();
    expect(inspection.layers.every((layer) => layer.mix === null)).toBe(true);
    // The drums stem without a source is still found, as audio only.
    expect(inspection.layers.find((layer) => layer.id === 'ritmo')).toMatchObject({
      declared: false,
      midi: null,
    });
    const planned = plan(inspection, { mode: 'hybrid' });
    expect(planned.steps.some((step) => step.operation === 'set_track_volume')).toBe(false);
    expect(rowOf(planned.facts.layers, 'arpa').midiSources).toEqual(['written']); // no performed MIDI
  });

  it('warns when the MIDI files disagree with the manifest on tempo or meter', async () => {
    const inspection = await inspect({ midiBpm: 60, midiMeter: [4, 4] });
    expect(inspection.warnings.some((warning) => warning.includes('tempo is 60.00 BPM'))).toBe(
      true,
    );
    expect(inspection.warnings.some((warning) => warning.includes('meter is 4/4'))).toBe(true);
  });
});

describe('contract 2.1: planning', () => {
  it('sets a compound meter and measures bars in Live’s quarter notes', async () => {
    const planned = plan(await inspect(), { mode: 'editing' });
    expect(planned.steps.find((step) => step.operation === 'set_time_signature')?.args).toEqual({
      numerator: 6,
      denominator: 8,
    });
    for (const step of planned.steps.filter((s) => s.operation === 'import_midi_clip')) {
      expect(step.args).toMatchObject({ startBar: 1, lengthBars: 8 });
    }
    expect(planned.facts.notes.some((note) => note.includes('Compás compuesto 6/8'))).toBe(true);
  });

  it('offers the performed and the written MIDI and never applies the arpeggiator twice', async () => {
    const inspection = await inspect();
    const performed = plan(inspection, { mode: 'editing' });
    const arpa = rowOf(performed.facts.layers, 'arpa');
    expect(arpa.midiSources).toEqual(['performed', 'written']);
    expect(arpa.midiSource).toBe('performed');
    expect(
      stepsFor(performed.steps, 'm1').find((s) => s.id === 'm1-clip')?.args.notes,
    ).toHaveLength(48);
    expect(arpa.notes.join(' ')).toMatch(/ya incluye el arpegiador y Fantasma/);
    expect(arpa.lost.join(' ')).not.toMatch(/arpegiador/);

    const written = plan(inspection, { mode: 'editing', midiSources: { arpa: 'written' } });
    const arpaWritten = rowOf(written.facts.layers, 'arpa');
    expect(arpaWritten.midiSource).toBe('written');
    expect(stepsFor(written.steps, 'm1').find((s) => s.id === 'm1-clip')?.args.notes).toHaveLength(
      2,
    );
    expect(arpaWritten.fidelity).toBe('approximate');
    expect(arpaWritten.lost).toContain('arpegiador y Fantasma: no están en el MIDI escrito');
    // StudioMate never adds an arpeggiator or any effect: the MIDI chosen is all there is.
    for (const steps of [performed.steps, written.steps]) {
      expect(steps.some((step) => step.operation === 'insert_effect')).toBe(false);
    }
  });

  it('puts gain, pan and color on MIDI tracks and only the color on stems that carry them', async () => {
    const planned = plan(await inspect(), { mode: 'hybrid' });
    // Hybrid: all from the stems; Surge XT and the drums add their MIDI, muted.
    expect(planned.facts.layers.map((row) => [row.id, row.representation])).toEqual([
      ['arpa', 'audio'],
      ['base', 'both'],
      ['ritmo', 'both'],
    ]);
    expect(stepsFor(planned.steps, 'm2').some((s) => s.operation === 'set_track_mute')).toBe(true);
    expect(stepsFor(planned.steps, 'a2').some((s) => s.operation === 'set_track_mute')).toBe(false);
    const base = stepsFor(planned.steps, 'm2');
    expect(base.find((s) => s.operation === 'set_track_volume')?.args).toMatchObject({ db: -6 });
    expect(base.find((s) => s.operation === 'set_track_pan')?.args).toMatchObject({ pan: -25 });
    expect(base.find((s) => s.operation === 'set_track_color')?.args).toMatchObject({
      color: '#123456',
    });
    const ritmo = stepsFor(planned.steps, 'm3');
    expect(ritmo.find((s) => s.operation === 'set_track_volume')?.args).toMatchObject({ db: -3 });
    expect(ritmo.some((s) => s.operation === 'set_track_pan')).toBe(false); // centered
    const arpaAudio = stepsFor(planned.steps, 'a1');
    expect(arpaAudio.some((s) => s.operation === 'set_track_volume')).toBe(false);
    expect(arpaAudio.some((s) => s.operation === 'set_track_pan')).toBe(false);
    expect(arpaAudio.find((s) => s.operation === 'set_track_color')?.args).toMatchObject({
      color: '#a050ff',
    });
    const arpa = rowOf(planned.facts.layers, 'arpa');
    expect(arpa.kept).toContain('Volumen, curvas y panorama de SynthMate (ya están en el audio)');
    expect(arpa.kept).toContain('arpegiador y Fantasma (ya suenan en el audio)');
    expect(rowOf(planned.facts.layers, 'base').lost).toContain(
      'Curvas de volumen y automatización de SynthMate',
    );
  });

  it('applies the faders to stems only when the package says they are not in the audio', async () => {
    const planned = plan(await inspect({ stemsIncludeMix: false }), { mode: 'sound' });
    const arpaAudio = stepsFor(planned.steps, 'a1');
    expect(arpaAudio.find((s) => s.operation === 'set_track_volume')?.args).toMatchObject({
      db: -70,
    });
    expect(arpaAudio.find((s) => s.operation === 'set_track_pan')?.args).toMatchObject({ pan: 10 });
  });

  it('says for every layer what is kept, what is approximated and what does not transfer', async () => {
    const planned = plan(await inspect(), {
      mode: 'hybrid',
      layers: { arpa: 'both', base: 'midi' },
    });
    for (const row of planned.facts.layers) {
      expect(row.kept.length + row.approximate.length + row.lost.length).toBeGreaterThan(0);
    }
    const base = rowOf(planned.facts.layers, 'base');
    expect(base.fidelity).toBe('exact-after-step');
    expect(base.approximate.join(' ')).toMatch(/Espacio: añade Reverb a mano/);
    expect(base.lost.join(' ')).toMatch(/Cinta: no hay equivalente/);
    expect(base.notes.join(' ')).toMatch(/No sonará hasta que cargues Surge XT/);
    const arpa = rowOf(planned.facts.layers, 'arpa');
    expect(arpa.representation).toBe('both');
    expect(arpa.midiSource).toBe('performed');
    // The MIDI alternative stays muted: the stem already sounds with the arpeggiator.
    expect(stepsFor(planned.steps, 'm1').some((s) => s.operation === 'set_track_mute')).toBe(true);
  });
});

describe('contract 2.1: what the real packages showed', () => {
  it('does not blame the arpeggiator when performed and written notes are the same', async () => {
    const inspection = await inspect({ samePerformed: true });
    const arpa = rowOf(plan(inspection, { mode: 'editing' }).facts.layers, 'arpa');
    expect(arpa.midiSources).toEqual(['performed']);
    expect(arpa.notes.join(' ')).not.toMatch(/ya incluye|difiere/);
  });

  it('warns about post effects only when some sound', async () => {
    const editing = async (postFx: string[]) =>
      rowOf(plan(await inspect({ postFx }), { mode: 'editing' }).facts.layers, 'base');
    const silent = await editing([]);
    expect([...silent.approximate, ...silent.lost].join(' ')).not.toMatch(/Surge XT|Cinta|Espacio/);
  });

  it('mutes what SynthMate’s solo leaves out', async () => {
    const inspection = await inspect({ solo: ['arpa'] });
    expect(inspection.layers.map((layer) => [layer.id, layer.muted])).toEqual([
      ['arpa', false],
      ['base', true],
      ['ritmo', true],
    ]);
  });

  it('leaves a muted layer out only when the set has no room for it', async () => {
    const inspection = await inspect({ muted: ['arpa'] });
    const full = { ...LIVE, trackCount: 6 };
    const planned = planImport(inspection, { mode: 'sound' }, full, FOLDER);
    expect(planned.facts.layers.map((row) => row.representation)).toEqual([
      'skip',
      'audio',
      'audio',
    ]);
    expect(planned.facts.overLimit).toBe(false);
    expect(rowOf(planned.facts.layers, 'arpa').notes.join(' ')).toMatch(/se queda fuera/);
    const chosen = planImport(
      inspection,
      { mode: 'sound', layers: { arpa: 'audio' } },
      full,
      FOLDER,
    );
    expect(chosen.facts.overLimit).toBe(true);
    const roomy = planImport(inspection, { mode: 'sound' }, { ...LIVE, trackLimit: null }, FOLDER);
    expect(rowOf(roomy.facts.layers, 'arpa').representation).toBe('audio');
    expect(stepsFor(roomy.steps, 'a1').some((s) => s.operation === 'set_track_mute')).toBe(true);
  });

  it('adds no MIDI alternative in hybrid when the tracks are needed for the stems', async () => {
    const planned = planImport(
      await inspect(),
      { mode: 'hybrid' },
      { ...LIVE, trackCount: 4 },
      FOLDER,
    );
    // 4 free tracks: three stems and one MIDI alternative.
    expect(planned.facts.layers.map((row) => row.representation)).toEqual([
      'audio',
      'both',
      'audio',
    ]);
    expect(rowOf(planned.facts.layers, 'ritmo').notes.join(' ')).toMatch(/No caben más pistas/);
  });

  it('builds section scenes from each layer’s own clip, with its own loop', async () => {
    const inspection = await inspect({ sectionClips: true });
    const { steps } = plan(inspection, { mode: 'editing', sectionScenes: true });
    const scene = (id: string) => stepsFor(steps, id);
    // Base: its own 5-beat clip in 2 bars of 3; its 300 notes go in two changes.
    expect(
      scene('s1-m2').find((s) => s.operation === 'create_empty_midi_clip')?.args,
    ).toMatchObject({ lengthBars: 2 });
    expect(scene('s1-m2').filter((s) => s.operation === 'add_notes_to_clip')).toHaveLength(2);
    expect(scene('s1-m2').find((s) => s.operation === 'set_clip_loop')?.args).toMatchObject({
      startBeats: 0,
      endBeats: 5,
    });
    // Arpa: its clip holds only the keys, so what sounded is cut from the whole part.
    const arpa = scene('s1-m1').find((s) => s.operation === 'add_notes_to_clip');
    expect(arpa?.args.notes).toHaveLength(24);
    expect(scene('s1-m1').some((s) => s.operation === 'set_clip_loop')).toBe(false);
  });
});

describe('contract 2.1: importing into the simulator', () => {
  let home: string;
  let simulator: SimulatedAbletonAdapter;
  let session: StudioSession;
  let packagePath: string;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'sm-contract-'));
    simulator = new SimulatedAbletonAdapter();
    await mkdir(join(home, 'state'));
    session = new StudioSession({ directory: join(home, 'state'), simulator: () => simulator });
    await session.connect('simulator');
    await session.setProfile('assisted');
    packagePath = join(home, 'contrato.smx');
    await writeFile(packagePath, contractPackage());
  });
  afterEach(() => rm(home, { recursive: true, force: true }));

  it('keeps every layer aligned from bar 1 in 6/8, MIDI and audio alike', async () => {
    const { plan: proposed } = await startImport(
      session,
      packagePath,
      {
        mode: 'hybrid',
        layers: { arpa: 'both', base: 'midi', ritmo: 'midi' },
        sectionScenes: true,
      },
      home,
    );
    expect(proposed.ready).toBe(true);
    const done = await session.approvePlan(proposed.id, proposed.fingerprint);
    expect(done.status).toBe('done');
    const transport = await simulator.getTransport();
    expect(transport.timeSignature).toEqual({ numerator: 6, denominator: 8 });
    expect(transport.tempo).toBe(BPM);

    const tracks = (await session.studio()).tracks;
    const clipsOf = async (name: string) => {
      const track = tracks.find((candidate) => candidate.name === name);
      if (!track) throw new Error(`no track ${name}`);
      return simulator.getArrangementClips(track.id);
    };
    // 8 bars of 6/8 are 24 quarter-note beats; 16 s at 90 BPM are 24 beats too.
    expect(await clipsOf('Arpa')).toEqual([
      expect.objectContaining({ startBeats: 0, endBeats: 24, noteCount: 48 }),
    ]);
    expect(await clipsOf('Arpa · audio')).toEqual([
      expect.objectContaining({ startBeats: 0, endBeats: 24, isAudio: true, warping: false }),
    ]);
    expect(await clipsOf('Ritmo')).toEqual([
      expect.objectContaining({ startBeats: 0, endBeats: 24, noteCount: 4 }),
    ]);
    const settings = await simulator.getSessionSettings();
    expect(settings.locators.map((locator) => [locator.name, locator.timeBeats])).toEqual([
      ['Tema', 0],
      ['Vuelta', 12],
    ]);
  });
});
