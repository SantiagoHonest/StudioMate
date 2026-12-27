import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Executor, openFileJournal, ProposalStore } from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-'));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

function assisted(now?: () => number) {
  const adapter = new SimulatedAbletonAdapter();
  const proposals = new ProposalStore(directory, now);
  const executor = new Executor({ adapter, mode: 'assisted', proposals });
  return { adapter, proposals, executor };
}

const change = { requestId: 'request-1', tempo: 90 };

describe('assisted mode', () => {
  it('only proposes until a person approves, and each approval works once', async () => {
    const { adapter, proposals, executor } = assisted();
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await executor.execute('set_tempo', change)).toMatchObject({
        error: { code: 'APPROVAL_REQUIRED' },
      });
    }
    expect(await adapter.getTransport()).toMatchObject({ tempo: 120 });
    expect(proposals.list()).toMatchObject([{ operation: 'set_tempo', approved: false }]);

    proposals.approve(change.requestId);
    expect(await executor.execute('set_tempo', change)).toMatchObject({ ok: true });
    expect(await adapter.getTransport()).toMatchObject({ tempo: 90 });
    expect(await executor.execute('set_tempo', change)).toMatchObject({ replayed: true });
    expect(proposals.list()).toEqual([]);
  });

  it('cannot be approved through operation arguments', async () => {
    const { executor } = assisted();
    expect(await executor.execute('set_tempo', { ...change, approved: true })).toMatchObject({
      error: { code: 'INVALID_ARGUMENTS' },
    });
  });

  it('does not reuse an approval for a different change', async () => {
    const { proposals, executor } = assisted();
    await executor.execute('set_tempo', change);
    proposals.approve(change.requestId);
    expect(await executor.execute('set_tempo', { ...change, tempo: 200 })).toMatchObject({
      error: { code: 'CONFLICT' },
    });
  });

  it('discards the approval when the set changed meanwhile', async () => {
    const { adapter, proposals, executor } = assisted();
    await executor.execute('set_tempo', change);
    proposals.approve(change.requestId);
    await adapter.createMidiTrack(undefined);
    expect(await executor.execute('set_tempo', change)).toMatchObject({
      error: { code: 'CONFLICT' },
    });
    expect(await adapter.getTransport()).toMatchObject({ tempo: 120 });
  });

  it('expires proposals', async () => {
    let time = Date.now();
    const { proposals, executor } = assisted(() => time);
    await executor.execute('set_tempo', change);
    time += 11 * 60_000;
    expect(proposals.approve(change.requestId)).toBe(false);
  });
});

describe('persistent journal', () => {
  const restart = (adapter: SimulatedAbletonAdapter) =>
    new Executor({ adapter, mode: 'creative', journal: openFileJournal(directory) });

  it('does not apply an already applied request after a restart', async () => {
    const adapter = new SimulatedAbletonAdapter();
    const args = { requestId: 'request-1' };
    await restart(adapter).execute('create_midi_track', args);
    expect(await restart(adapter).execute('create_midi_track', args)).toMatchObject({
      replayed: true,
      data: { alreadyApplied: true },
    });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 3 });
    // A new id is a new intention: repeating on purpose is allowed.
    await restart(adapter).execute('create_midi_track', { requestId: 'request-2' });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 4 });
  });

  it('keeps uncertain outcomes blocked after a restart', async () => {
    const adapter = new SimulatedAbletonAdapter();
    adapter.loseNextWriteConfirmation();
    const args = { requestId: 'request-1' };
    await restart(adapter).execute('create_midi_track', args);
    adapter.reconnect();
    expect(await restart(adapter).execute('create_midi_track', args)).toMatchObject({
      error: { code: 'OUTCOME_UNKNOWN' },
    });
    expect(await adapter.getLiveSet()).toMatchObject({ trackCount: 3 });
  });
});
