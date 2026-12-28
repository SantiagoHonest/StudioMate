import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AbletonLiveAdapter, install, socketPath, tokenPath } from '@studiomate/ableton';
import { Executor, MemoryProposalStore, presetPolicy, type Policy } from '@studiomate/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
    env: { ...process.env, STUDIOMATE_HOME: home, FAKE_STATUS_BAR: statusBar() },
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
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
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
    expect(await rawExchange('x'.repeat(20_000))).toBe('');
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
      code: 'PERMISSION_DENIED',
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
      code: 'PERMISSION_DENIED',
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
    ).toMatchObject({ error: { code: 'CONFLICT' } }); // one proposal at a time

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
      error: { code: 'PERMISSION_DENIED' },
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

  it('refuses pairing on a read-only installation', async () => {
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive('--read-only');
    await expect(adapter.beginPairing(signal())).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    expect((await adapter.getCapabilities(signal())).canWrite).toBe(false);
    await stop(fake, 'SIGKILL');
    fake = await startFakeLive();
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
