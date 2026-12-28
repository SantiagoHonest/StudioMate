import { describe, expect, it } from 'vitest';
import {
  isOperationAvailable,
  SCRIPT_04_OPERATIONS,
  type AdapterCapabilities,
} from '@studiomate/contracts';
import { Executor } from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';

function setup() {
  const adapter = new SimulatedAbletonAdapter({ edition: 'lite' });
  const executor = new Executor({ adapter, mode: 'creative' });
  let n = 0;
  const run = (operation: string, args: Record<string, unknown> = {}) =>
    executor.execute(
      operation,
      operation.startsWith('get_') ? args : { requestId: `live04-${++n}-step`, ...args },
    );
  return { adapter, executor, run };
}

describe('playing live (Remote Script 0.4 operations, simulator)', () => {
  it('reads session settings and locators in bars', async () => {
    const { run } = setup();
    expect(await run('get_session_settings')).toMatchObject({
      ok: true,
      simulated: true,
      data: { timeSignature: { numerator: 4, denominator: 4 }, launchQuantization: '1 bar' },
    });
    await run('set_time_signature', { numerator: 3, denominator: 4 });
    // Bar 3 in 3/4 starts at beat 6.
    expect(await run('add_locator', { bar: 3, name: 'Verse' })).toMatchObject({
      ok: true,
      data: { locators: [{ name: 'Verse', bar: 3, timeBeats: 6 }] },
    });
    expect(await run('add_locator', { bar: 3 })).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' },
    });
  });

  it('never invents CPU or meter readings in the simulator', async () => {
    const { run } = setup();
    expect(await run('get_performance_meters')).toMatchObject({
      ok: true,
      simulated: true,
      data: { liveCpu: { average: null, peak: null } },
    });
  });

  it('sets quantization, metronome, monitoring and scene names', async () => {
    const { run } = setup();
    await run('set_launch_quantization', { value: '1/4' });
    await run('set_record_quantization', { value: '1/16' });
    await run('set_metronome', { enabled: true });
    expect(await run('get_session_settings')).toMatchObject({
      data: { launchQuantization: '1/4', recordQuantization: '1/16', metronome: true },
    });
    expect(
      await run('set_track_monitoring', { trackId: 'track-1', monitoring: 'in' }),
    ).toMatchObject({ ok: true, data: { monitoring: 'in' } });
    await run('rename_scene', { sceneIndex: 0, name: 'Intro' });
    expect(await run('get_live_set')).toMatchObject({
      data: { sceneNames: expect.arrayContaining(['Intro']) as unknown },
    });
  });

  it('refuses a time signature change while playing, but always lets everything stop', async () => {
    const { adapter, run } = setup();
    adapter.setPlaying(true);
    expect(await run('set_time_signature', { numerator: 6, denominator: 8 })).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' },
    });
    expect(await run('stop_all_clips')).toMatchObject({ ok: true });
    expect((await adapter.getTransport()).isPlaying).toBe(false);
  });

  it('says Capture MIDI has nothing to capture in the simulator', async () => {
    const { run } = setup();
    expect(await run('capture_midi')).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
  });
});

describe('an older Remote Script (before 0.4)', () => {
  it('reports the 0.4 operations as needing a script update, never as allowed', async () => {
    const adapter = new SimulatedAbletonAdapter({ edition: 'lite' });
    const older = Object.assign(Object.create(adapter) as SimulatedAbletonAdapter, {
      getCapabilities: async (): Promise<AdapterCapabilities> => ({
        ...(await adapter.getCapabilities()),
        changes: null,
      }),
    });
    const executor = new Executor({ adapter: older, mode: 'creative' });
    const result = await executor.execute('get_capabilities', {});
    const operations = (
      result as {
        data: { operations: { name: string; allowed: boolean; needsScriptUpdate?: true }[] };
      }
    ).data.operations;
    for (const name of SCRIPT_04_OPERATIONS) {
      expect(operations.find((operation) => operation.name === name)).toMatchObject({
        allowed: false,
        needsScriptUpdate: true,
      });
    }
    expect(operations.find((operation) => operation.name === 'set_tempo')?.allowed).toBe(true);
    expect(isOperationAvailable('set_tempo', null)).toBe(true);
    expect(isOperationAvailable('stop_all_clips', null)).toBe(false);
    expect(isOperationAvailable('stop_all_clips', [])).toBe(true);
  });
});
