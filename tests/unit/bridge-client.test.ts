import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { BridgeClient, socketPath, tokenPath } from '@studiomate/ableton';
import { OPERATIONS, TIMINGS, timingOf, isBlockingTiming } from '@studiomate/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

interface Request {
  id: string;
  method: string;
}

/** A script that answers every request; "load" takes `loadMs`, like a heavy instrument. */
function fakeScript(path: string, loadMs: number): Promise<{ server: Server; order: string[] }> {
  const order: string[] = [];
  const server = createServer((socket) => {
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const request = JSON.parse(line) as Request;
        order.push(request.method);
        const answer = () => {
          socket.write(`${JSON.stringify({ v: 1, id: request.id, ok: true, result: {} })}\n`);
        };
        if (request.method === 'load') setTimeout(answer, loadMs);
        else answer();
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(path, () => {
      resolve({ server, order });
    });
  });
}

describe('bridge client: long changes', () => {
  let home: string;
  let server: Server;
  let order: string[];
  let client: BridgeClient;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'sm-bridge-'));
    await mkdir(dirname(socketPath(home)), { recursive: true });
    await writeFile(tokenPath(home), 'test-token');
    ({ server, order } = await fakeScript(socketPath(home), 300));
    client = new BridgeClient(home);
  });

  afterEach(async () => {
    client.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(home, { recursive: true, force: true });
  });

  const any = OPERATIONS.get_transport_state.input; // accepts the empty answers of this fake

  it('holds reads while Live loads and sends them after, in order', async () => {
    const load = client.request('load', {}, any, AbortSignal.timeout(5_000), {
      blocking: 'loading an instrument',
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(client.busyWith).toMatchObject({ label: 'loading an instrument' });
    const read = client.request('song', {}, any, AbortSignal.timeout(5_000));
    await Promise.all([load, read]);
    expect(order).toEqual(['load', 'song']); // the read never queued inside Live
    expect(client.busyWith).toBeNull();
  });

  it('a read that cannot wait any longer fails with LIVE_BUSY, not TIMEOUT', async () => {
    const load = client.request('load', {}, any, AbortSignal.timeout(5_000), {
      blocking: 'loading an instrument',
    });
    await expect(client.request('song', {}, any, AbortSignal.timeout(50))).rejects.toMatchObject({
      code: 'LIVE_BUSY',
    });
    await load;
    expect(order).toEqual(['load']);
    await expect(client.request('song', {}, any, AbortSignal.timeout(500))).resolves.toEqual({});
  });
});

describe('time allowed per kind of operation', () => {
  it('gives reads little time and heavy loads much more', () => {
    expect(timingOf('get_transport_state')).toBe('query');
    expect(timingOf('set_tempo', { tempo: 90 })).toBe('musical');
    expect(timingOf('create_midi_track', {})).toBe('structure');
    expect(timingOf('insert_effect', {})).toBe('device-create');
    expect(timingOf('load_instrument', { category: 'instruments' })).toBe('instrument-load');
    expect(timingOf('load_instrument', { category: 'sounds' })).toBe('preset-load');
    expect(TIMINGS.query).toBeLessThan(TIMINGS['instrument-load']);
    expect(isBlockingTiming('query')).toBe(false);
    expect(isBlockingTiming('instrument-load')).toBe(true);
  });
});
