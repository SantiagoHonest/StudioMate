import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AbletonLiveAdapter, install, socketPath, tokenPath } from '@studiomate/ableton';
import { Executor } from '@studiomate/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, fromRoot } from '../integration/helpers.js';

const run = promisify(execFile);
let home: string;
let fake: ChildProcess;
let adapter: AbletonLiveAdapter;
let executor: Executor;

async function startFakeLive(...flags: string[]) {
  const child = spawn('python3', [fromRoot('tests/live-bridge/fake_live.py'), ...flags], {
    env: { ...process.env, STUDIOMATE_HOME: home },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(child.stdout, 'data');
  return child;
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
    expect(
      await executor.execute('set_tempo', { requestId: 'request-1', tempo: 90 }),
    ).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });
    await expect(adapter.setTempo()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});

describe('transport defences', () => {
  const request = async (changes: Record<string, unknown>) => {
    const token = (await readFile(tokenPath(home), 'utf8')).trim();
    return `${JSON.stringify({ v: 1, id: 'a', token, method: 'hello', ...changes })}\n`;
  };

  it.each([
    [{ token: 'wrong' }, 'UNAUTHORIZED'],
    [{ v: 99 }, 'VERSION'],
    [{ method: '__class__' }, 'UNSUPPORTED'],
    [{ method: 'set_tempo', params: { tempo: 1 } }, 'UNSUPPORTED'],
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
