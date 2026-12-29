import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MUSICAL_PROFILES, SESSION_TEMPLATES, WORKFLOWS } from '@studiomate/contracts';
import { StudioSession } from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Simulator only: which native sounds a real Live has is checked in the validation session.
let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-tpl-'));
  simulator = new SimulatedAbletonAdapter();
  session = new StudioSession({ directory, simulator: () => simulator });
  await session.connect('simulator');
  await session.setProfile('assisted');
});
afterEach(() => rm(directory, { recursive: true, force: true }));

async function propose(template: string, args: Record<string, unknown> = {}) {
  const outcome = await session.proposeWorkflow(
    'prepare_template',
    { template, ...args },
    'assistant',
  );
  if (outcome.kind !== 'plan') throw new Error('expected a plan');
  return outcome;
}

describe('session templates (Prompt 07 §12)', () => {
  it('declares eight profiles and four templates, each with a known profile', () => {
    expect(MUSICAL_PROFILES).toHaveLength(8);
    expect(SESSION_TEMPLATES.map((template) => template.id)).toEqual([
      'free-sketch',
      'organic-piano',
      'electronic-live',
      'synthmate-studio',
    ]);
    for (const template of SESSION_TEMPLATES) {
      expect(MUSICAL_PROFILES.some((profile) => profile.id === template.profile)).toBe(true);
    }
    expect(WORKFLOWS.prepare_template.kind).toBe('plan');
  });

  it.each(SESSION_TEMPLATES.map((template) => template.id))(
    '%s applies next to the existing material',
    async (id) => {
      const before = (await session.studio()).tracks.map((track) => track.name);
      const { plan, facts } = await propose(id);
      const done = await session.approvePlan(plan.id, plan.fingerprint);
      expect(done.status).toBe('done');
      const after = (await session.studio()).tracks.map((track) => track.name);
      expect(after.slice(0, before.length)).toEqual(before); // nothing removed or renamed
      const added = (facts as { tracks: { name: string }[] }).tracks.map((track) => track.name);
      expect(after.slice(before.length)).toEqual(added);
      // At most one armed audio track.
      expect(
        plan.steps.filter((step) => step.operation === 'set_track_arm').length,
      ).toBeLessThanOrEqual(1);
    },
  );

  it('fits the free tracks of Lite and says what was left out', async () => {
    const { plan: first } = await propose('electronic-live');
    await session.approvePlan(first.id, first.fingerprint);
    const { facts } = await propose('organic-piano');
    const { tracks, leftOut } = facts as { tracks: unknown[]; leftOut: string[] };
    const total = (await session.studio()).tracks.length;
    expect(total + tracks.length).toBeLessThanOrEqual(8);
    expect(leftOut.length).toBeGreaterThan(0);
  });

  it('does not add a track that is already there, and keeps the SynthMate manual steps', async () => {
    const { plan } = await propose('synthmate-studio');
    await session.approvePlan(plan.id, plan.fingerprint);
    const again = await propose('synthmate-studio');
    expect((again.facts as { tracks: unknown[] }).tracks).toHaveLength(0);
    const { facts } = await (async () => {
      const fresh = new SimulatedAbletonAdapter();
      const other = new StudioSession({ directory, simulator: () => fresh });
      await other.connect('simulator');
      const outcome = await other.proposeWorkflow(
        'prepare_template',
        { template: 'synthmate-studio' },
        'assistant',
      );
      if (outcome.kind !== 'plan') throw new Error('expected a plan');
      return outcome;
    })();
    expect((facts as { manualSteps: string[] }).manualSteps.join(' ')).toMatch(/Surge XT/);
  });
});
