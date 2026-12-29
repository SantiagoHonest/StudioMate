import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AbletonLiveAdapter, install, socketPath, tokenPath } from '@studiomate/ableton';
import { Executor, MemoryProposalStore, presetPolicy, type Policy } from '@studiomate/core';
import { Assistant, StudioSession, type ChatProvider } from '@studiomate/desktop-host';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, fromRoot } from '../integration/helpers.js';

const run = promisify(execFile);
let home: string;
let fake: ChildProcess;
let adapter: AbletonLiveAdapter;
let executor: Executor;
/** Everything the script wrote to Live's log (Log.txt in real Live). */
let liveLog = '';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const statusBar = () => join(home, 'status-bar.txt');

async function startFakeLive(...flags: string[]) {
  const child = spawn('python3', [fromRoot('tests/live-bridge/fake_live.py'), ...flags], {
    // HOME too: imports are only read from ~/Music/StudioMate/Imports, here a temporary one.
    env: { ...process.env, HOME: home, STUDIOMATE_HOME: home, FAKE_STATUS_BAR: statusBar() },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (chunk: Buffer) => (liveLog += chunk.toString()));
  await once(child.stdout, 'data');
  return child;
}

/** The person reads the code in Live's status bar. */
async function codeShownInLive(): Promise<string> {
  const lines = (await readFile(statusBar(), 'utf8')).trim().split('\n');
  const shown = /codigo de emparejamiento (\d{3}) (\d{3})/.exec(lines.at(-1) ?? '');
  if (!shown) throw new Error('Live showed no code');
  return `${shown[1]}${shown[2]}`;
}

async function stop(child: ChildProcess, signal: NodeJS.Signals) {
  child.kill(signal);
  await once(child, 'exit');
}

/** Sends raw lines and returns everything received until the bridge answers or hangs up. */
function rawExchange(payload: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = createConnection({ path: socketPath(home) });
    let received = '';
    const expected = payload.split('\n').length - 1;
    socket.on('data', (chunk) => {
      received += chunk.toString();
      if (received.split('\n').length > expected) socket.destroy();
    });
    socket.on('error', () => undefined);
    socket.on('close', () => {
      resolve(received);
    });
    socket.write(payload);
  });
}

let requestNumber = 0;
const request = async (changes: Record<string, unknown>) => {
  const token = (await readFile(tokenPath(home), 'utf8')).trim();
  const id = `raw-${++requestNumber}`;
  return `${JSON.stringify({ v: 1, id, token, method: 'hello', ...changes })}\n`;
};

beforeAll(async () => {
  // Unix socket paths are limited to about 100 bytes: keep the directory name short.
  home = await mkdtemp(join(tmpdir(), 'sm-'));
  await install({ userLibrary: join(home, 'lib'), stateDir: home }); // creates the token
  fake = await startFakeLive();
  adapter = new AbletonLiveAdapter(home);
  executor = new Executor({ adapter });
});

afterAll(async () => {
  adapter.close();
  await stop(fake, 'SIGKILL');
  await rm(home, { recursive: true, force: true });
});

describe('reading through the bridge (fake Live)', () => {
  it('creates a user-only socket', async () => {
    expect((await stat(socketPath(home))).mode & 0o777).toBe(0o600);
    expect((await stat(join(home, 'run'))).mode & 0o777).toBe(0o700);
  });

  it('reads state, tracks, instruments and devices', async () => {
    expect(await executor.execute('get_studio_state', {})).toMatchObject({
      ok: true,
      simulated: false,
      source: { kind: 'live' },
      data: {
        edition: 'lite',
        liveVersion: '12.4.0',
        liveSet: { trackCount: 2, sceneCount: 2, returnTrackCount: 2 },
        transport: { tempo: 93.5, isPlaying: true, timeSignature: { numerator: 3 } },
      },
    });
    expect(await executor.execute('list_tracks', {})).toMatchObject({
      data: { tracks: [{ id: 'live-1000', instruments: ['Drift'] }, { type: 'audio' }] },
    });
    expect(await executor.execute('get_track_details', { trackId: 'live-1000' })).toMatchObject({
      data: {
        clips: [{ name: 'Intro', lengthBeats: 8 }],
        devices: [{ type: 'instrument' }, { type: 'audio_effect' }],
      },
    });
    expect(
      await executor.execute('get_device_parameters', { trackId: 'live-1000', deviceIndex: 0 }),
    ).toMatchObject({ data: { total: 1, parameters: [{ name: 'Device On' }] } });
    expect(await executor.execute('get_track_details', { trackId: 'nope' })).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });

  it('reads returns, master, rack contents, MIDI notes and the browser', async () => {
    expect(await executor.execute('get_live_set', {})).toMatchObject({
      data: {
        returnTracks: [{ name: 'A-Reverb' }, { name: 'B-Delay' }],
        masterTrack: { name: 'Main' },
      },
    });
    expect(await executor.execute('get_track_details', { trackId: 'live-4000' })).toMatchObject({
      data: { type: 'return', name: 'A-Reverb' },
    });
    expect(await executor.execute('get_track_details', { trackId: 'live-3000' })).toMatchObject({
      data: { type: 'master', devices: [{ chains: [{ devices: ['Echo'] }] }] },
    });
    expect(
      await executor.execute('get_clip_notes', { trackId: 'live-1000', slotIndex: 0 }),
    ).toMatchObject({ data: { total: 1, notes: [{ name: 'C3', pitch: 60, velocity: 100 }] } });
    expect(
      await executor.execute('browse_library', { category: 'instruments', path: [0] }),
    ).toMatchObject({ data: { total: 1, items: [{ name: 'Pad', isLoadable: true }] } });
    expect(await executor.execute('browse_library', { category: 'plugins' })).toMatchObject({
      error: { code: 'UNSUPPORTED' },
    });
    expect(adapter.lastElapsedMs).not.toBeNull();
  });

  it('strips hidden characters from names coming from Live', async () => {
    const result = await executor.execute('list_tracks', {});
    expect(JSON.stringify(result)).not.toContain('\u202e');
  });

  it('cannot write, by permissions and by adapter', async () => {
    expect(() => new Executor({ adapter, mode: 'creative' })).toThrow('read-only');
    expect(() => new Executor({ adapter, mode: 'assisted' })).toThrow('read-only');
    expect(
      await executor.execute('set_tempo', { requestId: 'request-1', tempo: 90 }),
    ).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });
    await expect(
      adapter.createMidiTrack(undefined, AbortSignal.timeout(2_000), 'request-unpaired'),
    ).rejects.toMatchObject({ code: 'NOT_PAIRED' });
  });
});

describe('transport defences', () => {
  it.each([
    [{ token: 'wrong' }, 'UNAUTHORIZED'],
    [{ v: 99 }, 'VERSION'],
    [{ method: '__class__' }, 'UNSUPPORTED'],
    [{ method: 'set_tempo', params: { tempo: 90 } }, 'UNSUPPORTED'],
    [{ method: 'write', params: { payload: '{}', mac: '00' } }, 'NOT_PAIRED'],
    [{ method: 'tracks', params: { offset: -1 } }, 'INVALID'],
  ])('rejects %j', async (changes, code) => {
    expect(await rawExchange(await request(changes))).toContain(code);
  });

  it('rejects a replayed request id', async () => {
    const line = await request({});
    expect(await rawExchange(line + line)).toContain('REPLAY');
  });

  it('drops malformed and oversized input and keeps serving', async () => {
    expect(await rawExchange('not json\n')).toContain('INVALID');
    // Over the 1 MiB a request may have (an import carries a whole part).
    expect(await rawExchange('x'.repeat(1_100_000))).toBe('');
    expect(await executor.execute('get_transport_state', {})).toMatchObject({ ok: true });
  });
});

describe('pairing and signed changes (fake Live)', () => {
  const signal = () => AbortSignal.timeout(2_000);
  const togglePlaying = () => fake.kill('SIGUSR1');
  let other: AbletonLiveAdapter;

  beforeAll(async () => {
    other = new AbletonLiveAdapter(home); // another process holding the transport token
    // The fake set starts playing; changes need it stopped.
    togglePlaying();
    while ((await adapter.getTransport(signal())).isPlaying) await sleep(20);
  });
  afterAll(() => {
    other.close();
  });

  it('rejects every change before pairing, even direct and signed with a guessed key', async () => {
    await expect(adapter.setTempo(100, signal(), 'unpaired-1')).rejects.toMatchObject({
      code: 'NOT_PAIRED',
    });
    const payload = JSON.stringify({ method: 'set_tempo', args: { tempo: 100 } });
    expect(
      await rawExchange(await request({ method: 'write', params: { payload, mac: 'x' } })),
    ).toContain('NOT_PAIRED');
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(false);
  });

  it('never exposes the code through replies or the log', async () => {
    const { word } = await adapter.beginPairing(signal());
    const code = await codeShownInLive();
    const replies = JSON.stringify([
      word,
      await adapter.probe(signal()),
      await executor.execute('get_studio_state', {}),
      await executor.execute('get_live_set', {}),
      await rawExchange(await request({ method: 'pair_status' })),
    ]);
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    for (const text of [
      replies,
      liveLog,
      await readFile(join(home, 'probe-status.json'), 'utf8'),
    ]) {
      expect(text).not.toContain(code);
      expect(text).not.toContain(spaced);
    }

    // Other Live messages overwrite the status bar, so the code is shown again every second.
    await sleep(1_300);
    const repaints = (await readFile(statusBar(), 'utf8')).split(spaced).length - 1;
    expect(repaints).toBeGreaterThanOrEqual(2);

    // A pairing belongs to the connection that started it.
    await expect(other.finishPairing(code, signal())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(other.beginPairing(signal())).rejects.toMatchObject({ code: 'CONFLICT' });
    await adapter.finishPairing(code, signal());
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(true);
    await expect(adapter.finishPairing(code, signal())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    }); // used once
  });

  it('applies a signed tempo once, as one undo step, and rereads it', async () => {
    expect(await adapter.setTempo(100, signal(), 'tempo-once-1')).toMatchObject({ tempo: 100 });
    await adapter.setTempo(100, signal(), 'tempo-once-1'); // a retry
    expect(await adapter.wasApplied('tempo-once-1', signal())).toBe(true);
    expect(await adapter.wasApplied('tempo-never', signal())).toBe(false);
    await expect(adapter.setTempo(105, signal(), 'tempo-once-1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect((await adapter.getTransport(signal())).tempo).toBe(100);
  });

  it('refuses changes while playing', async () => {
    togglePlaying();
    await expect.poll(async () => (await adapter.getTransport(signal())).isPlaying).toBe(true);
    await expect(adapter.setTempo(90, signal(), 'tempo-playing')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    togglePlaying();
    await expect.poll(async () => (await adapter.getTransport(signal())).isPlaying).toBe(false);
  });

  it('appends MIDI tracks up to the Lite limit without touching the others', async () => {
    const before = (await adapter.listTracks(0, 50, signal())).tracks;
    const created = await adapter.createMidiTrack('Bajo', signal(), 'track-new-1');
    expect(created).toMatchObject({ name: 'Bajo', type: 'midi', index: before.length });
    const after = (await adapter.listTracks(0, 50, signal())).tracks;
    expect(after.slice(0, before.length)).toEqual(before);

    for (let i = after.length; i < 8; i++) {
      await adapter.createMidiTrack(undefined, signal(), `track-fill-${i}`);
    }
    await expect(
      adapter.createMidiTrack(undefined, signal(), 'track-over-limit'),
    ).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
  });

  it('creates an empty clip only in a free slot of a MIDI track', async () => {
    const clip = { trackId: 'live-1000', slotIndex: 1, lengthBeats: 6 };
    expect(await adapter.createMidiClip(clip, signal(), 'clip-new-1')).toMatchObject({
      slotIndex: 1,
      lengthBeats: 6,
    });
    await expect(
      adapter.createMidiClip({ ...clip, slotIndex: 0 }, signal(), 'clip-occupied'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      adapter.createMidiClip({ ...clip, trackId: 'live-2000' }, signal(), 'clip-audio'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('lets anyone lock, and a lock forgets the key on both sides', async () => {
    await other.lockWrites(signal());
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(false);
    await expect(adapter.setTempo(90, signal(), 'tempo-after-lock')).rejects.toMatchObject({
      code: 'NOT_PAIRED',
    });
  });

  it('cancels a pairing after three wrong codes, and stops pairing after three failures', async () => {
    for (let pairing = 0; pairing < 3; pairing++) {
      await adapter.beginPairing(signal());
      for (let attempt = 0; attempt < 3; attempt++) {
        const failure = (await adapter
          .finishPairing('000000x', signal())
          .catch((error: unknown) => error)) as { code?: string };
        expect(['INVALID_ARGUMENTS', 'NOT_FOUND']).toContain(failure.code);
      }
    }
    await expect(adapter.beginPairing(signal())).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  });

  it('goes through policy and approval, and a lock revokes what waits', async () => {
    await stop(fake, 'SIGKILL'); // a restarted Live forgets the key and the failed attempts
    fake = await startFakeLive();
    togglePlaying();
    await expect.poll(async () => (await adapter.getTransport(signal())).isPlaying).toBe(false);
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(false);
    await adapter.beginPairing(signal());
    await adapter.finishPairing(await codeShownInLive(), signal());

    let policy: Policy = {
      ...presetPolicy('custom'),
      rules: { ...presetPolicy('creative').rules },
    };
    const proposals = new MemoryProposalStore();
    const desktop = new Executor({
      adapter,
      policy: () => policy,
      proposals,
      allowLiveWrites: true,
      singlePendingProposal: true,
    });
    const change = { requestId: 'desktop-tempo-1', tempo: 101 };

    // auto is capped to ask on real Live
    expect(await desktop.execute('set_tempo', change)).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    const proposal = proposals.get(change.requestId);
    expect(proposal?.preview).toEqual([{ field: 'tempo', before: 93.5, after: 101 }]);
    expect(() => {
      (proposal as { approved: boolean }).approved = true;
    }).toThrow(); // frozen
    expect(
      await desktop.execute('set_tempo', { requestId: 'desktop-tempo-2', tempo: 99 }),
    ).toMatchObject({ error: { code: 'BUSY' } }); // one proposal at a time

    proposals.approve(change.requestId);
    expect(await desktop.execute('set_tempo', change)).toMatchObject({
      ok: true,
      data: { tempo: 101 },
    });
    expect(await desktop.execute('set_tempo', change)).toMatchObject({ replayed: true });

    const next = { requestId: 'desktop-tempo-3', tempo: 102 };
    await desktop.execute('set_tempo', next);
    proposals.approve(next.requestId);
    policy = { ...policy, writesLocked: true };
    expect(await desktop.execute('set_tempo', next)).toMatchObject({
      error: { code: 'WRITES_LOCKED' },
    });
    expect((await adapter.getTransport(signal())).tempo).toBe(101);

    // Bars follow the set's time signature: the fake set is in 3/4.
    const clip = { requestId: 'desktop-clip-1', trackId: 'live-1000', slotIndex: 1, lengthBars: 2 };
    proposals.clear(); // what StudioMate Desktop does when the person locks
    policy = { ...policy, writesLocked: false };
    expect(await desktop.execute('create_empty_midi_clip', clip)).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    proposals.approve(clip.requestId);
    expect(await desktop.execute('create_empty_midi_clip', clip)).toMatchObject({
      ok: true,
      data: { slotIndex: 1, lengthBeats: 6, lengthBars: 2 },
    });

    // MCP and CLI never get to send changes to real Live
    expect(
      await executor.execute('set_tempo', { requestId: 'mcp-tempo-1', tempo: 90 }),
    ).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });
  });

  it('applies each change kind through the signed bridge and keeps the original material', async () => {
    const desktop = new Executor({
      adapter,
      policy: () => presetPolicy('assisted'),
      proposals: new MemoryProposalStore(),
      allowLiveWrites: true,
    });
    let n = 0;
    // As if part of a plan the person approved in StudioMate Desktop.
    const apply = async (operation: string, args: Record<string, unknown>) => {
      const result = await desktop.execute(
        operation,
        { requestId: `kinds-step-${++n}`, ...args },
        undefined,
        { preApproved: true },
      );
      if (!result.ok) throw new Error(`${operation}: ${JSON.stringify(result.error)}`);
      return (result as { data: Record<string, unknown> }).data;
    };
    const intro = await adapter.getClipNotes('live-1000', 0, 0, 100, signal());

    const piano = await apply('create_midi_track', { name: 'Piano' });
    const trackId = String(piano.id);
    expect(piano).toMatchObject({ name: 'Piano', type: 'midi' });
    expect(await apply('set_track_color', { trackId, color: '#3366ff' })).toMatchObject({
      color: '#3366ff',
    });
    expect(await apply('set_track_arm', { trackId, armed: true })).toMatchObject({ arm: true });
    expect(await apply('set_track_mute', { trackId, muted: true })).toMatchObject({ mute: true });
    await apply('set_track_volume', { trackId, db: -6 });
    await apply('set_track_pan', { trackId, pan: 20 });
    expect((await adapter.getTrack(trackId, signal())).mixer).toMatchObject({ pan: '20R' });
    expect(await apply('create_scene', { name: 'Coro' })).toMatchObject({ sceneIndex: 2 });

    await apply('create_empty_midi_clip', { trackId, slotIndex: 0, lengthBars: 2 });
    const notes = [
      { pitch: 'C3', start: 0, duration: 1, velocity: 90 },
      { pitch: 64, start: 1, duration: 0.5 },
    ];
    expect(await apply('add_notes_to_clip', { trackId, slotIndex: 0, notes })).toMatchObject({
      noteCount: 2,
    });
    expect((await adapter.getClipNotes(trackId, 0, 0, 100, signal())).notes).toMatchObject([
      { pitch: 60, velocity: 90 },
      { pitch: 64, velocity: 100 },
    ]);
    await apply('set_clip_loop', { trackId, slotIndex: 0, startBeats: 0, endBeats: 3 });

    // Edits on existing material go to a copy; the original keeps its notes.
    await apply('transform_clip_copy', {
      trackId: 'live-1000',
      slotIndex: 0,
      targetTrackId: trackId,
      targetSlotIndex: 1,
      transpose: 12,
    });
    expect((await adapter.getClipNotes(trackId, 1, 0, 100, signal())).notes).toMatchObject([
      { pitch: 72 },
    ]);
    await apply('duplicate_clip', { trackId: 'live-1000', slotIndex: 0, targetSlotIndex: 2 });
    expect(await adapter.getClipNotes('live-1000', 0, 0, 100, signal())).toEqual(intro);

    const found = await adapter.searchLibrary('sounds', 'piano', 10, signal());
    const grand = found.matches.find((match) => match.name === 'Grand Piano');
    expect(grand).toMatchObject({ isLoadable: true });
    await apply('load_instrument', {
      trackId,
      category: 'sounds',
      path: grand?.path,
      itemName: 'Grand Piano',
    });
    expect((await adapter.getTrack(trackId, signal())).instruments).toEqual(['Grand Piano']);
    expect(
      await desktop.execute(
        'load_instrument',
        {
          requestId: 'kinds-again',
          trackId,
          category: 'sounds',
          path: grand?.path,
          itemName: 'Grand Piano',
        },
        undefined,
        { preApproved: true },
      ),
    ).toMatchObject({ error: { code: 'CONFLICT' } }); // never replaces an instrument
    await apply('set_device_parameter', {
      trackId,
      deviceIndex: 0,
      parameterIndex: 0,
      parameterName: 'Dry/Wet',
      value: 0.25,
    });

    await apply('fire_clip', { trackId, slotIndex: 0 });
    await apply('start_playback', {});
    expect((await adapter.getTransport(signal())).isPlaying).toBe(true);
    await apply('stop_playback', {});
    expect((await adapter.getTransport(signal())).isPlaying).toBe(false);
  });

  it('script 0.4: reads and applies the playing-live changes, and never deletes a locator', async () => {
    const desktop = new Executor({
      adapter,
      policy: () => presetPolicy('assisted'),
      proposals: new MemoryProposalStore(),
      allowLiveWrites: true,
    });
    let n = 0;
    const run = (operation: string, args: Record<string, unknown> = {}) =>
      desktop.execute(
        operation,
        operation.startsWith('get_') ? args : { requestId: `live04-step-${++n}`, ...args },
        undefined,
        { preApproved: true },
      );
    const data = async (operation: string, args: Record<string, unknown> = {}) => {
      const result = await run(operation, args);
      if (!result.ok) throw new Error(`${operation}: ${JSON.stringify(result.error)}`);
      return (result as { data: Record<string, unknown> }).data;
    };

    const capabilities = await adapter.getCapabilities(signal());
    expect(capabilities.changes).toEqual(expect.arrayContaining(['stop_all', 'capture_midi']));
    expect(await data('get_session_settings')).toMatchObject({
      timeSignature: { numerator: 3, denominator: 4 },
      launchQuantization: '1 bar',
      metronome: false,
      locators: [{ name: 'Intro', bar: 1 }],
    });
    expect(await data('get_performance_meters')).toMatchObject({
      liveCpu: { average: 0.18, peak: 0.31 },
      master: { left: 0.25 },
    });

    await data('set_time_signature', { numerator: 4, denominator: 4 });
    expect((await adapter.getTransport(signal())).timeSignature).toEqual({
      numerator: 4,
      denominator: 4,
    });
    await data('set_launch_quantization', { value: '1/4' });
    await data('set_record_quantization', { value: '1/16' });
    await data('set_metronome', { enabled: true });
    expect(await data('get_session_settings')).toMatchObject({
      launchQuantization: '1/4',
      recordQuantization: '1/16',
      metronome: true,
    });

    // Bar 5 in 4/4 is beat 16; the song position is put back where it was.
    expect(await data('add_locator', { bar: 5, name: 'Chorus' })).toMatchObject({
      locators: [
        { name: 'Intro', bar: 1 },
        { name: 'Chorus', bar: 5 },
      ],
    });
    expect((await adapter.getTransport(signal())).songTimeBeats).toBe(0);
    // Live's call would delete the locator already there: refused before it is made.
    expect(await run('add_locator', { bar: 1, name: 'Again' })).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' },
    });
    expect((await adapter.getSessionSettings(signal())).locators).toHaveLength(2);

    await data('rename_scene', { sceneIndex: 1, name: 'Chorus' });
    expect((await adapter.getLiveSet(signal())).sceneNames[1]).toBe('Chorus');
    await data('set_track_monitoring', { trackId: 'live-1000', monitoring: 'in' });
    expect(await data('get_track_routing', { trackId: 'live-1000' })).toMatchObject({
      monitoring: 'in',
    });
    await data('stop_track_clips', { trackId: 'live-1000' });

    // Capture MIDI needs an armed track (only into new Session clips).
    const { tracks } = await adapter.listTracks(0, 20, signal());
    for (const armed of tracks.filter((candidate) => candidate.arm === true)) {
      await data('set_track_arm', { trackId: armed.id, armed: false });
    }
    expect(await run('capture_midi')).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    await data('set_track_arm', { trackId: 'live-1000', armed: true });
    await data('capture_midi');

    togglePlaying();
    while (!(await adapter.getTransport(signal())).isPlaying) await sleep(20);
    await data('stop_all_clips');
    expect((await adapter.getTransport(signal())).isPlaying).toBe(false);
  });

  it('script 0.5: imports into the Arrangement, only from an import folder, never over a clip', async () => {
    const desktop = new Executor({
      adapter,
      policy: () => presetPolicy('assisted'),
      proposals: new MemoryProposalStore(),
      allowLiveWrites: true,
    });
    let n = 0;
    const run = (operation: string, args: Record<string, unknown>) =>
      desktop.execute(operation, { requestId: `import05-step-${++n}`, ...args }, undefined, {
        preApproved: true,
      });
    const ok = async (operation: string, args: Record<string, unknown>) => {
      const result = await run(operation, args);
      if (!result.ok) throw new Error(`${operation}: ${JSON.stringify(result.error)}`);
      return (result as { data: Record<string, unknown> }).data;
    };
    const capabilities = await adapter.getCapabilities(signal());
    expect(capabilities.changes).toEqual(
      expect.arrayContaining(['import_midi_clip', 'import_audio_clip']) as unknown,
    );
    await ok('stop_playback', {}); // imports wait for a stopped transport, like other structure

    await ok('create_midi_track', { name: 'Importada MIDI' });
    const tracks = await adapter.listTracks(0, 50, signal());
    const midiId = tracks.tracks.find((track) => track.name === 'Importada MIDI')?.id ?? '';
    // A whole part at once: far more than the old 4 KB request limit allowed.
    const notes = Array.from({ length: 1500 }, (_, i) => ({
      pitch: 48 + (i % 24),
      start: i * 0.25,
      duration: 0.25,
      velocity: 90,
    }));
    const imported = await ok('import_midi_clip', {
      trackId: midiId,
      startBar: 1,
      lengthBars: 100,
      notes,
      name: 'Parte',
    });
    expect(imported).toMatchObject({ startBar: 1, noteCount: 1500 });
    const again = await run('import_midi_clip', {
      trackId: midiId,
      startBar: 50,
      lengthBars: 4,
      notes: [],
      name: 'Encima',
    });
    expect(again.ok).toBe(false); // bars 50-53 are inside the first clip: refused, nothing covered

    await ok('create_audio_track', { name: 'Importada audio' });
    const audioId =
      (await adapter.listTracks(0, 50, signal())).tracks.find(
        (track) => track.name === 'Importada audio',
      )?.id ?? '';
    const folder = join(home, 'Music', 'StudioMate', 'Imports', 'prueba-1');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, '01 Base.wav'), 'RIFF fake');
    const audio = await ok('import_audio_clip', {
      trackId: audioId,
      importId: 'prueba-1',
      file: '01 Base.wav',
      startBar: 1,
      lengthBeats: 16,
      name: 'Base',
    });
    expect(audio).toMatchObject({ warping: false }); // Live warps long files; the script turns it off
    // Outside the import folder, or a file that is not there: refused by the script.
    await writeFile(join(home, 'secreto.wav'), 'RIFF');
    const outside = await run('import_audio_clip', {
      trackId: audioId,
      importId: 'prueba-1',
      file: '..secreto.wav',
      startBar: 20,
      lengthBeats: 4,
    });
    expect(outside.ok).toBe(false);
    const missing = await run('import_audio_clip', {
      trackId: audioId,
      importId: 'prueba-1',
      file: 'no.wav',
      startBar: 20,
      lengthBeats: 4,
    });
    expect(missing.ok).toBe(false);
    const wrongType = await run('import_audio_clip', {
      trackId: midiId,
      importId: 'prueba-1',
      file: '01 Base.wav',
      startBar: 200,
      lengthBeats: 4,
    });
    expect(wrongType.ok).toBe(false);
  });

  it('refuses pairing on a read-only installation', async () => {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive('--read-only');
    await expect(adapter.beginPairing(signal())).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(false);
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive();
  });
});

describe('StudioMate Desktop follows Live across sets (fake Live)', () => {
  let desktop: StudioSession;
  let watcher: AbletonLiveAdapter;
  const signal = () => AbortSignal.timeout(2_000);

  const sessionId = async () => (await watcher.sessionInfo(signal())).sessionId;
  const liveTempo = async () => (await watcher.getTransport(signal())).tempo;

  /** Waits without expect.poll, which only works inside a test. */
  async function waitFor(condition: () => Promise<boolean>, timeoutMs = 5_000) {
    const end = Date.now() + timeoutMs;
    while (!(await condition().catch(() => false))) {
      if (Date.now() > end) throw new Error('Timed out waiting for fake Live');
      await sleep(25);
    }
  }

  async function stopTransport() {
    if (!(await watcher.getTransport(signal())).isPlaying) return;
    fake.kill('SIGUSR1');
    await waitFor(async () => !(await watcher.getTransport(signal())).isPlaying);
  }

  /** The person opens another set in Live: a new script instance, in the same Live process. */
  async function openAnotherSet() {
    const before = await sessionId();
    fake.kill('SIGUSR2');
    await waitFor(async () => (await sessionId()) !== before);
    await stopTransport(); // the new set starts playing, like the first one
  }

  /** Live quits and opens again: a new process, so nothing of the old trust remains. */
  async function restartLive() {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive();
    await stopTransport();
  }

  async function pair() {
    await desktop.pairBegin();
    await desktop.pairFinish(await codeShownInLive());
  }

  beforeAll(async () => {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive();
    watcher = new AbletonLiveAdapter(home);
    await stopTransport();
  });

  beforeEach(async () => {
    desktop = new StudioSession({ directory: home });
    await desktop.connect('ableton');
    await desktop.setProfile('assisted');
    await pair();
  });

  afterEach(async () => {
    await desktop.disconnect();
  });

  afterAll(async () => {
    watcher.close();
    await stop(fake, 'SIGKILL'); // later tests start from the original set
    fake = await startFakeLive();
  });

  it('the reported case: another set keeps the pairing (0.3.1) but never the approval', async () => {
    expect(await desktop.status()).toMatchObject({ link: 'ready', paired: true });
    const plan = await desktop.proposePlan(
      'Sesión a 85 BPM: Piano',
      [
        { id: 'tempo', operation: 'set_tempo', args: { tempo: 85 } },
        { id: 'track-1', operation: 'create_midi_track', args: { name: 'Piano' } },
      ],
      'assistant',
    );
    expect(plan).toMatchObject({ ready: true, blocker: null });

    await openAnotherSet();
    expect(await readFile(statusBar(), 'utf8')).toContain('escritura conectada para este proyecto');
    // The person approves the card they reviewed: it belonged to the old set.
    await expect(desktop.approvePlan(plan.id, plan.fingerprint)).rejects.toMatchObject({
      code: 'SESSION_CHANGED',
    });
    expect(await liveTempo()).toBe(93.5);
    expect(await desktop.status()).toMatchObject({
      link: 'ready',
      paired: true,
      pairingLost: null,
    });

    // No code again: the same plan, checked for this set, approved again.
    const again = desktop.getPlan(plan.id);
    expect(again).toMatchObject({ status: 'draft', blocker: null, ready: true });
    expect(again.review).toMatchObject({ reason: 'session-changed' });
    expect(again.fingerprint).not.toBe(plan.fingerprint);
    expect(await desktop.approvePlan(plan.id, again.fingerprint)).toMatchObject({
      status: 'done',
    });
    expect(await liveTempo()).toBe(85);
  });

  it('asks for a new code after Live restarts, and the chat says so in fixed words', async () => {
    await restartLive();
    expect(await desktop.status()).toMatchObject({
      link: 'needs-pairing',
      pairingLost: 'live-restarted',
    });
    let round = 0;
    const provider: ChatProvider = {
      id: 'ollama',
      models: () => Promise.resolve(['fake']),
      chat: () =>
        Promise.resolve(
          round++ === 0
            ? {
                content: '',
                toolCalls: [
                  {
                    id: 'c-1',
                    name: 'prepare_session',
                    arguments: {
                      tempo: 85,
                      tracks: ['Piano', 'Bajo'],
                      clipBars: 8,
                      armTrack: 'Piano',
                    },
                  },
                ],
              }
            : { content: 'No tengo permisos de edición.', toolCalls: [] },
        ),
    };
    const assistant = new Assistant(desktop, home, () => provider);
    const turn = await assistant.send({
      provider: 'ollama',
      model: 'fake',
      text: 'Prepara una sesión a 85 BPM con Piano y Bajo',
      turnId: 'turn-1',
    });
    expect(turn.reply).toContain('Ableton se ha reiniciado');
    expect(turn.reply).not.toMatch(/permiso/i);
    expect(round).toBe(1); // the turn ended on the plan: the model had nothing to explain
    expect(desktop.getPlan(turn.plans[0] ?? '')).toMatchObject({
      ready: true,
      blocker: { code: 'NOT_PAIRED', reason: 'live-restarted' },
    });
  });

  it('locking from the app ends the trust for every later set too', async () => {
    await desktop.lockWrites();
    await openAnotherSet();
    expect(await watcher.sessionInfo(signal())).toMatchObject({ liveHasKey: false });
    await desktop.unlockWrites();
    expect(await desktop.status()).toMatchObject({ link: 'needs-pairing' });
  });

  it('notices the new set on its own and shows what changed in a waiting plan', async () => {
    const first = await desktop.proposePlan(
      'Tempo 85',
      [{ id: 'tempo', operation: 'set_tempo', args: { tempo: 85 } }],
      'manual',
    );
    await desktop.approvePlan(first.id, first.fingerprint);
    const plan = await desktop.proposePlan(
      'Tempo',
      [{ id: 'tempo', operation: 'set_tempo', args: { tempo: 70 } }],
      'assistant',
    );
    await openAnotherSet();
    // What the interface polls: no action from the person is needed to see it.
    expect(await desktop.status()).toMatchObject({ link: 'ready' });
    const reviewed = desktop.getPlan(plan.id);
    expect(reviewed.identity).not.toBe(plan.identity);
    expect(reviewed.review?.differences).toEqual([
      { stepId: 'tempo', field: 'tempo', was: 85, now: 93.5 },
    ]);
  });

  it('revokes a single change waiting for approval when another set opens', async () => {
    expect(await desktop.execute('set_tempo', { tempo: 90 }, 'manual')).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    const card = desktop.listProposals()[0];
    await openAnotherSet();
    await expect(desktop.approve(card?.requestId ?? '')).rejects.toMatchObject({
      code: 'SESSION_CHANGED',
    });
    expect(desktop.listProposals()[0]).toMatchObject({
      status: 'revoked',
      error: { code: 'SESSION_CHANGED' },
    });
    expect(await liveTempo()).toBe(93.5);
  });

  it('after a partial run on another set, checks what really happened before continuing', async () => {
    const plan = await desktop.proposePlan(
      'Dos pistas',
      [
        { id: 'tempo', operation: 'set_tempo', args: { tempo: 88 } },
        { id: 'bass', operation: 'create_midi_track', args: { name: 'Bajo' } },
        { id: 'pad', operation: 'create_midi_track', args: { name: 'Pad' } },
      ],
      'assistant',
    );
    // The set changes right after the first step, while the plan runs.
    let opened = false;
    const onPlans = () => {
      if (!opened && desktop.getPlan(plan.id).steps[0]?.status === 'done') {
        opened = true;
        fake.kill('SIGUSR2');
      }
    };
    desktop.events.on('plans', onPlans);
    const finished = await desktop.approvePlan(plan.id, plan.fingerprint);
    desktop.events.off('plans', onPlans);
    expect(finished.status).toBe('partial');
    expect(finished.steps.map((step) => step.status)).toEqual(['done', 'failed', 'not-run']);

    // The pairing survives the new set (0.3.1); the old set's steps do not.
    await expect.poll(async () => (await desktop.status()).link).toBe('ready');
    await stopTransport();
    // The tempo was set in the old set: in this one it is not there, so it is planned again.
    const resumed = await desktop.resumePlan(plan.id);
    expect(resumed).toMatchObject({
      status: 'draft',
      resumedFrom: { planId: plan.id, confirmed: [], repeated: ['tempo'] },
    });
    expect(resumed.steps.map((step) => step.id)).toEqual(['tempo', 'bass', 'pad']);
    expect(await liveTempo()).toBe(93.5);
  });

  it('continues a partial run without repeating what is confirmed in the set', async () => {
    const plan = await desktop.proposePlan(
      'Pista y tempo',
      [
        { id: 'keys', operation: 'create_midi_track', args: { name: 'Teclas' } },
        {
          id: 'clip',
          operation: 'create_empty_midi_clip',
          args: { trackId: { $ref: 'keys.trackId' }, slotIndex: 0, lengthBars: 2 },
        },
        { id: 'tempo', operation: 'set_tempo', args: { tempo: 77 } },
      ],
      'assistant',
    );
    // The person presses Play during the run: the tempo step stops, the rest stays.
    let pressed = false;
    const onPlans = () => {
      if (!pressed && desktop.getPlan(plan.id).steps[1]?.status === 'done') {
        pressed = true;
        fake.kill('SIGUSR1');
      }
    };
    desktop.events.on('plans', onPlans);
    const finished = await desktop.approvePlan(plan.id, plan.fingerprint);
    desktop.events.off('plans', onPlans);
    expect(finished.steps.map((step) => step.status)).toEqual(['done', 'done', 'failed']);

    await stopTransport();
    const resumed = await desktop.resumePlan(plan.id);
    expect(resumed.resumedFrom).toMatchObject({ confirmed: ['keys', 'clip'], repeated: [] });
    expect(resumed.steps.map((step) => step.id)).toEqual(['tempo']);
    expect((await desktop.approvePlan(resumed.id, resumed.fingerprint)).status).toBe('done');
    expect(await liveTempo()).toBe(77);
  });
});

describe('long changes in Live: an instrument that takes seconds to load (fake Live)', () => {
  let desktop: StudioSession;
  let watcher: AbletonLiveAdapter;
  const signal = () => AbortSignal.timeout(5_000);

  beforeAll(async () => {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive('--slow-load');
    watcher = new AbletonLiveAdapter(home);
    if ((await watcher.getTransport(signal())).isPlaying) fake.kill('SIGUSR1');
    desktop = new StudioSession({ directory: home });
    await desktop.connect('ableton');
    await desktop.setProfile('assisted');
    await desktop.pairBegin();
    await desktop.pairFinish(await codeShownInLive());
  });

  /**
   * Asks for the status every 50 ms without waiting for the previous answer, like a header
   * timer: a call sent just before the load waits for Live, the ones sent during it do not.
   */
  async function statusWhileBusy() {
    const end = Date.now() + 5_000;
    while (Date.now() < end) {
      const asked = Date.now();
      const found = await Promise.race([
        desktop
          .status()
          .then((status) => (status.busy ? { status, ms: Date.now() - asked } : null)),
        sleep(50).then(() => null),
      ]);
      if (found) {
        expect(found.ms).toBeLessThan(50); // answered from memory, Live was not asked
        return found.status;
      }
    }
    throw new Error('Live never looked busy');
  }

  afterAll(async () => {
    await desktop.disconnect();
    watcher.close();
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive();
  });

  it('shows Live as busy, waits instead of timing out, and finishes the plan', async () => {
    await expect.poll(async () => (await watcher.getTransport(signal())).isPlaying).toBe(false);
    const found = await watcher.searchLibrary('sounds', 'piano', 10, signal());
    const grand = found.matches.find((match) => match.name === 'Grand Piano');
    const plan = await desktop.proposePlan(
      'Piano',
      [
        { id: 'piano', operation: 'create_midi_track', args: { name: 'Piano lento' } },
        {
          id: 'sound',
          operation: 'load_instrument',
          args: {
            trackId: { $ref: 'piano.trackId' },
            category: 'sounds',
            path: grand?.path,
            itemName: 'Grand Piano',
          },
        },
      ],
      'assistant',
    );
    const running = desktop.approvePlan(plan.id, plan.fingerprint);
    // What the header polls while Live loads: busy, with the last status, without waiting.
    const status = await statusWhileBusy();
    expect(status).toMatchObject({ link: 'ready', busy: { kind: 'instrument' } });
    // A read asked meanwhile waits for Live instead of failing.
    expect(await desktop.execute('get_transport_state', {}, 'manual')).toMatchObject({ ok: true });
    expect((await running).status).toBe('done');
    expect((await desktop.status()).busy).toBeNull();
  });

  it('shows an effect being added as a device load, and ends idle', async () => {
    const track = (await watcher.listTracks(0, 50, signal())).tracks.find(
      (entry) => entry.name === 'Piano lento',
    );
    const found = await watcher.searchLibrary('audio_effects', 'reverb', 10, signal());
    const reverb = found.matches.find((match) => match.name === 'Reverb');
    const plan = await desktop.proposePlan(
      'Reverb',
      [
        {
          id: 'fx',
          operation: 'insert_effect',
          args: {
            trackId: track?.id,
            category: 'audio_effects',
            path: reverb?.path,
            itemName: 'Reverb',
          },
        },
      ],
      'assistant',
    );
    const running = desktop.approvePlan(plan.id, plan.fingerprint);
    expect((await statusWhileBusy()).busy).toMatchObject({ kind: 'device' });
    expect((await running).status).toBe('done');
    expect((await desktop.status()).busy).toBeNull();
  });
});

describe('clients, disconnection and restart', () => {
  it('answers through the MCP server and the CLI', async () => {
    const env = { STUDIOMATE_HOME: home };
    const { client, call } = await connect([], [], env, 'ableton');
    const tracks = JSON.parse((await call('list_tracks')).text) as unknown;
    expect(tracks).toMatchObject({ simulated: false, data: { total: 2 } });
    await client.close();

    const { stdout } = await run(
      process.execPath,
      [
        fromRoot('packages/cli/dist/main.js'),
        'call',
        'get_transport_state',
        '--adapter',
        'ableton',
      ],
      { env: { ...process.env, ...env } },
    );
    expect(JSON.parse(stdout)).toMatchObject({ data: { tempo: 93.5 } });
  });

  it('recovers when Live replaces the script instance', async () => {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive('--swap-instances');
    await expect
      .poll(async () => (await executor.execute('get_transport_state', {})).ok, { timeout: 5_000 })
      .toBe(true);
  });

  it('fails clearly without Live and recovers after a restart', async () => {
    await stop(fake, 'SIGKILL'); // leaves a stale socket behind, like a crash
    expect(await executor.execute('get_transport_state', {})).toMatchObject({
      ok: false,
      simulated: false,
      error: { code: 'DISCONNECTED' },
    });
    fake = await startFakeLive();
    expect(await executor.execute('get_transport_state', {})).toMatchObject({ ok: true });
  });
});
