import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boundedValue, classifyParameter } from '@studiomate/core';
import { StudioSession } from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Simulator only: what StudioMate would propose, not how a real device sounds.
let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-sd-'));
  simulator = new SimulatedAbletonAdapter();
  session = new StudioSession({ directory, simulator: () => simulator });
  await session.connect('simulator');
  await session.setProfile('assisted');
});
afterEach(() => rm(directory, { recursive: true, force: true }));

async function approved(name: string, args: Record<string, unknown>) {
  const outcome = await session.proposeWorkflow(name, args, 'assistant');
  if (outcome.kind !== 'plan') throw new Error('expected a plan');
  const done = await session.approvePlan(outcome.plan.id, outcome.plan.fingerprint);
  expect(done.status).toBe('done');
  return { plan: done, facts: outcome.facts };
}

async function leadWithReverb() {
  await approved('prepare_instrument_track', { newTrack: 'Lead', instrument: 'Drift', arm: false });
  const lead = (await session.studio()).tracks.find((track) => track.name === 'Lead');
  if (!lead) throw new Error('no Lead');
  const [reverb] = (await simulator.searchLibrary('audio_effects', 'Reverb', 5)).matches;
  if (!reverb) throw new Error('no Reverb');
  const plan = await session.proposePlan(
    'Reverb',
    [
      {
        id: 'reverb',
        operation: 'insert_effect',
        args: {
          trackId: lead.id,
          category: reverb.category,
          path: reverb.path,
          itemName: reverb.name,
        },
      },
    ],
    'manual',
  );
  await session.approvePlan(plan.id, plan.fingerprint);
  return lead.id;
}

describe('sound design: intents become bounded parameter changes (M2.5)', () => {
  it('classifies parameters by name and never moves switches or quantized ones', () => {
    expect(classifyParameter('Filter Freq')).toBe('filter-cutoff');
    expect(classifyParameter('Dry/Wet')).toBe('mix');
    expect(classifyParameter('Device On')).toBe('switch');
    expect(classifyParameter('Voices')).toBe('other');
    const base = { index: 0, name: 'Filter Freq', min: 0, max: 1 };
    expect(boundedValue({ ...base, value: 0.7 }, 1, 0.05)).toBe(0.75);
    expect(boundedValue({ ...base, value: 1 }, 1, 0.05)).toBeNull(); // already at its limit
    expect(boundedValue({ ...base, value: 0.98 }, 1, 0.2)).toBe(1); // clamped to the range
    expect(boundedValue({ ...base, value: 1, isQuantized: true }, -1, 0.2)).toBeNull();
  });

  it('"brighter" opens the filter a little and shows the values to restore', async () => {
    const trackId = await leadWithReverb();
    const { plan, facts } = await approved('shape_sound', { track: 'Lead', intent: 'brighter' });
    expect(plan.steps.map((step) => step.args.parameterName)).toEqual(['Filter Freq']);
    expect(facts.changes).toEqual([
      expect.objectContaining({ deviceName: 'Drift', from: 0.7, to: 0.75 }) as unknown,
    ]);
    expect(facts.snapshots).toEqual([expect.objectContaining({ complete: false }) as unknown]);
    const page = await simulator.getDeviceParameters(trackId, 0, 0, 10);
    expect(page.parameters.find((p) => p.name === 'Filter Freq')?.value).toBe(0.75);
  });

  it('"more space" only makes effects wetter, never the instrument', async () => {
    await leadWithReverb();
    const { plan } = await approved('shape_sound', {
      track: 'Lead',
      intent: 'more-space',
      amount: 'clear',
    });
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]?.args).toMatchObject({
      deviceIndex: 1,
      parameterName: 'Dry/Wet',
      value: 0.7,
    });
  });

  it('says when no device can do it instead of guessing', async () => {
    await expect(
      session.proposeWorkflow('shape_sound', { track: '1-MIDI', intent: 'brighter' }, 'manual'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await leadWithReverb();
    await expect(
      session.proposeWorkflow('shape_sound', { track: 'Lead', intent: 'more-drive' }, 'manual'),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});
