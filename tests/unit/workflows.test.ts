import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OPERATIONS, WORKFLOWS } from '@studiomate/contracts';
import { WORKFLOW_RUNNER_NAMES } from '@studiomate/core';
import { ExternalServer, relevantWorkflows, StudioSession } from '@studiomate/desktop-host';
import { DesktopLink } from '@studiomate/mcp-server';
import { chordPitchClasses, parseChord } from '@studiomate/music';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Simulator only: these show what StudioMate computes and proposes, not how Live behaves.
let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-wf-'));
  simulator = new SimulatedAbletonAdapter();
  session = new StudioSession({ directory, simulator: () => simulator });
  await session.connect('simulator');
  await session.setProfile('assisted');
});
afterEach(() => rm(directory, { recursive: true, force: true }));

/** Proposes a workflow as the chat would, approves it as the person would, returns the plan. */
async function runApproved(name: string, args: Record<string, unknown>) {
  const outcome = await session.proposeWorkflow(name, args, 'assistant');
  if (outcome.kind !== 'plan') throw new Error('expected a plan');
  expect(outcome.plan.ready).toBe(true);
  const done = await session.approvePlan(outcome.plan.id, outcome.plan.fingerprint);
  expect(done.status).toBe('done');
  return { plan: done, facts: outcome.facts };
}

const trackNamed = async (name: string) => {
  const track = (await session.studio()).tracks.find((entry) => entry.name === name);
  if (!track) throw new Error(`no track ${name}`);
  return simulator.getTrack(track.id);
};
const notesOf = async (name: string, slot: number) =>
  (await simulator.getClipNotes((await trackNamed(name)).id, slot, 0, 256)).notes;

describe('workflow catalog', () => {
  it('declares every workflow with code behind it and only real operations', () => {
    expect(Object.keys(WORKFLOWS).sort()).toEqual([...WORKFLOW_RUNNER_NAMES].sort());
    for (const declaration of Object.values(WORKFLOWS)) {
      for (const operation of declaration.produces) expect(OPERATIONS).toHaveProperty(operation);
      expect(declaration.produces.length === 0).toBe(declaration.kind === 'read');
      expect(declaration.keywords.length).toBeGreaterThan(0);
    }
  });

  it('offers a small model only the workflows a request is about', () => {
    const writes = Object.keys(OPERATIONS);
    const names = ['get_clip_notes', 'get_device_parameters'];
    expect(relevantWorkflows('Haz un beat de batería', writes, names)).toEqual([
      'prepare_session',
      'prepare_clip',
      'create_rhythm_pattern',
    ]);
    expect(relevantWorkflows('Pon el tempo a 90', writes, names)).toEqual([
      'prepare_session',
      'prepare_clip',
    ]);
    // Notes are read only when the person shares them.
    expect(
      relevantWorkflows('analiza los acordes del clip', writes, ['get_device_parameters']),
    ).not.toContain('analyze_clip');
    expect(relevantWorkflows('analiza los acordes del clip', writes, names)).toContain(
      'analyze_clip',
    );
  });
});

describe('musical workflows on the simulator (E3–E9)', () => {
  it('E3: an original D minor progression with sevenths and voice leading, on a new track', async () => {
    const { plan, facts } = await runApproved('prepare_chord_progression', {
      newTrack: 'Piano',
      instrument: 'piano',
      key: 'Re menor',
      mood: 'tension',
      barsPerChord: 1,
    });
    expect(plan.steps.map((step) => step.operation)).toEqual([
      'create_midi_track',
      'load_instrument',
      'create_empty_midi_clip',
      'add_notes_to_clip',
    ]);
    expect(facts.chords).toEqual(['Dm7', 'Em7b5', 'A7', 'Dm7']);
    const notes = await notesOf('Piano', 0);
    const chords = (facts.chords as string[]).map((symbol) => parseChord(symbol));
    // Every note belongs to the chord sounding at its time.
    for (const note of notes) {
      const chord = chords[Math.floor(note.start / 4)];
      expect(chordPitchClasses(chord ?? parseChord('C')).includes(note.pitch % 12)).toBe(true);
    }
    expect((await trackNamed('Piano')).instruments).toEqual(['Grand Piano']);
  });

  it('E4: three rhythmic variations in new scenes; the original clip stays as it was', async () => {
    await runApproved('prepare_clip', { track: '1-MIDI', chords: ['Am', 'F', 'C', 'G'], bars: 2 });
    const original = await notesOf('1-MIDI', 0);
    const scenesBefore = (await simulator.getLiveSet()).sceneCount;
    const { facts } = await runApproved('create_clip_variations', {
      track: '1-MIDI',
      scene: 1,
      kind: 'rhythmic',
      count: 3,
    });
    expect((await simulator.getLiveSet()).sceneCount).toBe(scenesBefore + 3);
    expect(facts.variations).toHaveLength(3);
    expect(await notesOf('1-MIDI', 0)).toEqual(original);
    const versions = await Promise.all(
      [0, 1, 2].map((index) => notesOf('1-MIDI', scenesBefore + index)),
    );
    expect(new Set(versions.map((notes) => JSON.stringify(notes))).size).toBe(3);
  });

  it('E5: a humanized copy keeps every note; only timing, length and velocity move a little', async () => {
    await runApproved('prepare_chord_progression', {
      track: '1-MIDI',
      key: 'C major',
      chords: ['C', 'Am', 'F', 'G'],
      rhythm: 'pulse',
      bass: false,
    });
    const original = await notesOf('1-MIDI', 0);
    await runApproved('humanize_clip', { track: '1-MIDI', scene: 1, amount: 'natural', seed: 4 });
    const human = await notesOf('1-MIDI', 1);
    expect(human).toHaveLength(original.length);
    expect(human.map((note) => note.pitch).sort()).toEqual(
      original.map((note) => note.pitch).sort(),
    );
    expect(human).not.toEqual(original);
    const moved = human.map((note, index) => Math.abs(note.start - (original[index]?.start ?? 0)));
    expect(Math.max(...moved)).toBeLessThan(0.06);
    expect(await notesOf('1-MIDI', 0)).toEqual(original);
  });

  it('E6: an original beat with kick, secondary percussion and a variation every 8 bars', async () => {
    const { plan, facts } = await runApproved('create_rhythm_pattern', {
      newTrack: 'Drums',
      style: 'four-on-floor',
      bars: 8,
      density: 0.6,
      seed: 3,
    });
    expect(plan.steps.map((step) => step.operation)).toContain('load_instrument'); // a native kit
    expect(facts.variationBars).toEqual([8]);
    const notes = await notesOf('Drums', 0);
    expect(notes.some((note) => note.pitch === 36)).toBe(true);
    expect(notes.some((note) => note.pitch === 56)).toBe(true);
    expect(notes.length).toBeLessThanOrEqual(256);
  });

  it('E7: a lower-density copy of a scene in a new scene, the original untouched', async () => {
    await runApproved('prepare_chord_progression', {
      track: '1-MIDI',
      key: 'A minor',
      chords: ['Am', 'Dm', 'E7', 'Am'],
      rhythm: 'pulse',
    });
    const original = await notesOf('1-MIDI', 0);
    const scenes = (await simulator.getLiveSet()).sceneCount;
    const { facts } = await runApproved('create_scene_variation', { scene: 1, density: 0.5 });
    const lighter = await notesOf('1-MIDI', scenes);
    expect(lighter.length).toBeLessThan(original.length);
    expect(lighter.length).toBeGreaterThan(0);
    expect(facts.tracks).toEqual([
      { track: '1-MIDI', change: expect.stringContaining('notes') as unknown },
    ]);
    expect(await notesOf('1-MIDI', 0)).toEqual(original);
  });

  it('E9: analyses a clip: key, chords, numerals and connections, read-only', async () => {
    await runApproved('prepare_chord_progression', {
      track: '1-MIDI',
      key: 'D minor',
      numerals: ['i7', 'iv7', 'V7', 'i7'],
    });
    const before = JSON.stringify(await session.studio());
    const outcome = await session.proposeWorkflow(
      'analyze_clip',
      { track: '1-MIDI', scene: 1 },
      'assistant',
    );
    expect(outcome.kind).toBe('read');
    const result = (
      outcome as { result: { key: { name: string }; chords: { name: string; numeral: string }[] } }
    ).result;
    expect(result.key.name).toBe('D minor');
    expect(result.chords.map((chord) => chord.name)).toEqual(['Dm7', 'Gm7', 'A7', 'Dm7']);
    expect(result.chords.map((chord) => chord.numeral)).toEqual(['i7', 'iv7', 'V7', 'i7']);
    expect(JSON.stringify(await session.studio())).toBe(before);
  });

  it('never overwrites: a track without free scenes is refused with the reason', async () => {
    const small = new SimulatedAbletonAdapter({ sceneCount: 1 });
    const other = new StudioSession({ directory, simulator: () => small });
    await other.connect('simulator');
    await other.setProfile('assisted');
    const first = await other.proposeWorkflow(
      'prepare_clip',
      { track: '1-MIDI', chords: ['C'], bars: 1 },
      'manual',
    );
    if (first.kind === 'plan') await other.approvePlan(first.plan.id, first.plan.fingerprint);
    await expect(
      other.proposeWorkflow('humanize_clip', { track: '1-MIDI', scene: 1 }, 'manual'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('explains musical mistakes instead of guessing', async () => {
    await expect(
      session.proposeWorkflow(
        'prepare_chord_progression',
        { track: '1-MIDI', key: 'Do mayor', chords: ['Cxyz'] },
        'manual',
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENTS',
      message: expect.stringContaining('Unknown chord') as unknown,
    });
    await expect(
      session.proposeWorkflow(
        'prepare_chord_progression',
        { track: '1-MIDI', newTrack: 'X', key: 'C' },
        'manual',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
  });
});

describe('playing live workflows on the simulator (E8, Remote Script 0.4 operations)', () => {
  it('E8: a looping session with native Live only; recording stays with the person', async () => {
    const { plan, facts } = await runApproved('prepare_looping_session', {
      tempo: 90,
      audioLoopers: ['Loop Voz'],
      midiLoopers: ['Loop Keys'],
      instrument: 'piano',
    });
    const operations = plan.steps.map((step) => step.operation);
    expect(operations).toEqual(
      expect.arrayContaining(['create_audio_track', 'set_track_monitoring', 'load_instrument']),
    );
    expect(operations).not.toContain('capture_midi'); // never records or captures by itself
    expect(operations.filter((operation) => operation === 'set_track_arm')).toHaveLength(1);
    expect((await trackNamed('Loop Voz')).arm).toBe(true);
    expect((await trackNamed('Loop Keys')).arm).toBe(false);
    expect(await simulator.getSessionSettings()).toMatchObject({
      launchQuantization: '1 bar',
      metronome: true,
    });
    expect(facts.notes).toEqual(
      expect.arrayContaining([expect.stringContaining('Fixed Length') as unknown]),
    );
  });

  it('gets a set ready to play: scene names, markers, one armed track', async () => {
    const { plan } = await runApproved('prepare_performance_session', {
      sceneNames: ['Intro', 'Verso'],
      markers: [
        { bar: 1, name: 'Intro' },
        { bar: 9, name: 'Verso' },
      ],
      armTrack: '1-MIDI',
    });
    expect(plan.steps.filter((step) => step.operation === 'add_locator')).toHaveLength(2);
    expect((await simulator.getLiveSet()).sceneNames.slice(0, 2)).toEqual(['Intro', 'Verso']);
    expect((await simulator.getSessionSettings()).locators.map((l) => l.timeBeats)).toEqual([
      0, 32,
    ]);
    await expect(
      session.proposeWorkflow(
        'prepare_performance_session',
        { sceneNames: Array(9).fill('X') },
        'manual',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
  });
});

describe('E11: an external MCP client proposes a workflow; only the person approves it', () => {
  it('turns it into a plan card with the client as origin, applied only after approval', async () => {
    const server = new ExternalServer(session);
    await server.start();
    try {
      const link = new DesktopLink('Claude Desktop', directory);
      const answer = (await link.request({
        kind: 'workflow',
        workflow: 'create_rhythm_pattern',
        args: { newTrack: 'Beat', bars: 4 },
      })) as { planId: string; ready: boolean; facts: { variationBars: number[] } };
      expect(answer).toMatchObject({
        ready: true,
        status: expect.stringContaining('waiting') as unknown,
      });
      expect(answer).not.toHaveProperty('fingerprint'); // the client cannot approve
      const tracksBefore = (await session.studio()).tracks.length;
      const plan = session.getPlan(answer.planId);
      expect(plan.origin).toBe('Claude Desktop');
      await session.approvePlan(plan.id, plan.fingerprint);
      expect((await session.studio()).tracks.length).toBe(tracksBefore + 1);

      const read = (await link.request({
        kind: 'workflow',
        workflow: 'analyze_clip',
        args: { track: 'Beat', scene: 1 },
      })) as { ok: boolean };
      expect(read.ok).toBe(true);
    } finally {
      server.stop();
    }
  });
});
