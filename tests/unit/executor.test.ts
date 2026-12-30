import { describe, expect, it } from 'vitest';
import {
  assertConfirmed,
  Executor,
  type AuditRecord,
  type ExecutorOptions,
} from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';

function setup(options: Partial<ExecutorOptions> = {}) {
  const adapter = new SimulatedAbletonAdapter({ edition: 'lite' });
  const executor = new Executor({ adapter, mode: 'creative', ...options });
  return { adapter, executor };
}

const id = (suffix: string) => `request-${suffix}`;

describe('reading the simulated set', () => {
  it('flags every result as simulated', async () => {
    const { executor } = setup();
    const result = await executor.execute('get_studio_state', {});
    expect(result).toMatchObject({
      ok: true,
      simulated: true,
      source: { kind: 'simulator' },
      data: { edition: 'lite', liveVersion: null, liveSet: { trackCount: 2 } },
    });
  });

  it('paginates tracks and returns track details', async () => {
    const { executor } = setup();
    expect(await executor.execute('list_tracks', { limit: 1, offset: 1 })).toMatchObject({
      data: { total: 2, tracks: [{ id: 'track-2', type: 'audio' }] },
    });
    expect(await executor.execute('get_track_details', { trackId: 'track-1' })).toMatchObject({
      data: { name: '1-MIDI', clips: [] },
    });
  });
});

describe('writing', () => {
  it('creates a track, a clip and changes tempo', async () => {
    const { executor } = setup();
    await executor.execute('create_midi_track', { requestId: id('track'), name: 'Bass' });
    await executor.execute('create_empty_midi_clip', {
      requestId: id('clip1'),
      trackId: 'track-3',
      slotIndex: 0,
      lengthBars: 1,
    });
    await executor.execute('set_tempo', { requestId: id('tempo'), tempo: 96 });

    expect(await executor.execute('get_track_details', { trackId: 'track-3' })).toMatchObject({
      data: { name: 'Bass', clips: [{ slotIndex: 0, lengthBeats: 4 }] },
    });
    expect(await executor.execute('get_transport_state', {})).toMatchObject({
      data: { tempo: 96 },
    });
  });

  it('refuses occupied slots, audio tracks and missing scenes', async () => {
    const { executor } = setup();
    const clip = (suffix: string, trackId: string, slotIndex: number) =>
      executor.execute('create_empty_midi_clip', {
        requestId: id(suffix),
        trackId,
        slotIndex,
        lengthBars: 1,
      });

    await clip('first', 'track-1', 0);
    expect(await clip('again', 'track-1', 0)).toMatchObject({ error: { code: 'CONFLICT' } });
    expect(await clip('audio', 'track-2', 0)).toMatchObject({ error: { code: 'CONFLICT' } });
    expect(await clip('scene', 'track-1', 99)).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it.each([
    ['lite', 8],
    ['intro', 16],
    ['standard', 20],
  ] as const)('applies the %s track limit', async (edition, expected) => {
    const executor = new Executor({
      adapter: new SimulatedAbletonAdapter({ edition }),
      mode: 'creative',
    });
    let created = 0;
    while (created + 2 < 20) {
      const result = await executor.execute('create_midi_track', {
        requestId: id(`limit-${created}`),
      });
      if (!result.ok) {
        expect(result.error.code).toBe('LIMIT_EXCEEDED');
        break;
      }
      created++;
    }
    expect(created + 2).toBe(Math.min(expected, 20));
  });
});

describe('rejections', () => {
  it.each([
    ['set_tempo', { requestId: 'request-1', tempo: 5 }],
    ['set_tempo', { requestId: 'request-1', tempo: '120' }],
    ['set_tempo', { tempo: 120 }],
    ['create_midi_track', { requestId: 'request-1', name: 'a\u202Eb' }],
    ['create_midi_track', { requestId: 'request-1', path: '/etc/passwd' }],
    ['get_track_details', { trackId: '../x' }],
    ['list_tracks', { limit: 1000 }],
  ])('rejects invalid arguments for %s: %o', async (operation, args) => {
    const { executor } = setup();
    expect(await executor.execute(operation, args)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENTS' },
    });
  });

  it.each(['delete_track', 'run_shell', '__proto__', 'toString'])(
    'rejects the unknown operation %s',
    async (operation) => {
      const { executor } = setup();
      expect(await executor.execute(operation, {})).toMatchObject({
        error: { code: 'UNKNOWN_OPERATION' },
      });
    },
  );

  it.each([undefined, 'read-only', 'administration'] as const)(
    'refuses writes in mode %s and leaves the set untouched',
    async (mode) => {
      const adapter = new SimulatedAbletonAdapter();
      const executor = new Executor({ adapter, ...(mode && { mode }) });
      for (const [operation, args] of [
        ['create_midi_track', { requestId: 'request-1' }],
        ['create_empty_midi_clip', { requestId: 'request-2', trackId: 'track-1', slotIndex: 0 }],
        ['set_tempo', { requestId: 'request-3', tempo: 90 }],
      ] as const) {
        expect(await executor.execute(operation, args)).toMatchObject({
          error: { code: 'PERMISSION_DENIED' },
        });
      }
      expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 2 });
      expect(await adapter.getTransport()).toMatchObject({ tempo: 120 });
    },
  );

  it('limits the number of changes per minute', async () => {
    const { executor } = setup({ maxWritesPerMinute: 1 });
    await executor.execute('set_tempo', { requestId: id('one'), tempo: 90 });
    expect(await executor.execute('set_tempo', { requestId: id('two'), tempo: 91 })).toMatchObject({
      error: { code: 'RATE_LIMITED' },
    });
  });

  it('lets a whole approved import through, and nothing else, past that limit', async () => {
    const { executor } = setup({ maxWritesPerMinute: 1 });
    const approved = { preApproved: true, approvedImport: true };
    for (const [suffix, tempo] of [
      ['imp-1', 90],
      ['imp-2', 91],
    ] as const) {
      expect(
        await executor.execute('set_tempo', { requestId: id(suffix), tempo }, undefined, approved),
      ).toMatchObject({ ok: true });
    }
    await executor.execute('set_tempo', { requestId: id('plain-1'), tempo: 92 });
    expect(
      await executor.execute('set_tempo', { requestId: id('plain-2'), tempo: 93 }, undefined, {
        approvedImport: true, // without the person's approval it counts
      }),
    ).toMatchObject({ error: { code: 'RATE_LIMITED' } });
  });
});

describe('repeated requests', () => {
  const args = { requestId: id('dup'), name: 'Keys' };

  it('applies a repeated requestId once, even concurrently', async () => {
    const { adapter, executor } = setup();
    const [first, second] = await Promise.all([
      executor.execute('create_midi_track', args),
      executor.execute('create_midi_track', args),
    ]);
    expect(first).toMatchObject({ ok: true, replayed: false });
    expect(second).toMatchObject({ ok: true, replayed: true });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 3 });
  });

  it('rejects the same requestId for a different change', async () => {
    const { executor } = setup();
    await executor.execute('create_midi_track', args);
    expect(await executor.execute('create_midi_track', { ...args, name: 'Other' })).toMatchObject({
      error: { code: 'CONFLICT' },
    });
  });
});

describe('disconnections and cancellation', () => {
  it('reports a disconnection and allows retrying once reconnected', async () => {
    const { adapter, executor } = setup();
    const args = { requestId: id('retry') };
    adapter.disconnect();
    expect(await executor.execute('create_midi_track', args)).toMatchObject({
      error: { code: 'DISCONNECTED' },
    });
    expect(await executor.execute('list_tracks', {})).toMatchObject({
      error: { code: 'DISCONNECTED' },
    });
    adapter.reconnect();
    expect(await executor.execute('create_midi_track', args)).toMatchObject({ ok: true });
  });

  it('never re-applies a change whose outcome is unknown', async () => {
    const { adapter, executor } = setup();
    const args = { requestId: id('lost') };
    adapter.loseNextWriteConfirmation();
    expect(await executor.execute('create_midi_track', args)).toMatchObject({
      error: { code: 'OUTCOME_UNKNOWN' },
    });
    adapter.reconnect();
    expect(await executor.execute('create_midi_track', args)).toMatchObject({
      error: { code: 'OUTCOME_UNKNOWN' },
    });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 3 });
  });

  it('does not start a cancelled operation', async () => {
    const { adapter, executor } = setup();
    const result = await executor.execute(
      'create_midi_track',
      { requestId: id('cancel') },
      AbortSignal.abort(),
    );
    expect(result).toMatchObject({ error: { code: 'CANCELLED' } });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 2 });
  });

  it('times out an adapter that never answers', async () => {
    const adapter = new SimulatedAbletonAdapter();
    adapter.getTransport = () => new Promise(() => undefined);
    const executor = new Executor({ adapter, timeoutMs: 20 });
    expect(await executor.execute('get_transport_state', {})).toMatchObject({
      error: { code: 'TIMEOUT' },
    });
  });
});

describe('audit log', () => {
  it('records identifiers and outcome, never names or arguments', async () => {
    const records: AuditRecord[] = [];
    const { executor } = setup({ audit: (record) => records.push(record) });
    await executor.execute('create_midi_track', { requestId: id('audit'), name: 'SecretSong' });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ operation: 'create_midi_track', outcome: 'ok' });
    expect(JSON.stringify(records)).not.toContain('SecretSong');
  });
});

describe('destructive confirmation gate', () => {
  const approve = () => Promise.resolve(true);

  it('denies by default and outside creative mode', async () => {
    await expect(assertConfirmed('creative', 'delete')).rejects.toThrow('did not confirm');
    await expect(assertConfirmed('read-only', 'delete', approve)).rejects.toThrow();
  });

  it('passes only with human approval', async () => {
    await expect(assertConfirmed('creative', 'delete', approve)).resolves.toBeUndefined();
  });
});
