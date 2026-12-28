import {
  allowedRules,
  canGrant,
  completeRules,
  decide,
  policyForMode,
  presetPolicy,
  type Policy,
  type WriteOperation,
} from '@studiomate/core';
import { describe, expect, it } from 'vitest';

const custom = (changes: Partial<Policy>): Policy => ({ ...presetPolicy('custom'), ...changes });

describe('shared permission policy', () => {
  it('blocks every change by default and always allows reading', () => {
    const observer = presetPolicy('observer');
    expect(decide(observer, { operation: 'set_tempo', target: 'simulator' }).rule).toBe('block');
    expect(decide(observer, { operation: 'list_tracks', target: 'live' }).rule).toBe('auto');
    expect(policyForMode('read-only')).toEqual(observer);
    expect(policyForMode('administration')).toEqual(observer);
  });

  it('caps real Live at asking, and keeps creative for the simulator', () => {
    const creative = presetPolicy('creative');
    expect(decide(creative, { operation: 'set_tempo', target: 'simulator' }).rule).toBe('auto');
    expect(decide(creative, { operation: 'set_tempo', target: 'live' }).rule).toBe('block');

    const allAuto = custom({ rules: creative.rules });
    expect(decide(allAuto, { operation: 'create_midi_track', target: 'live' }).rule).toBe('ask');
  });

  it('lets a lock and protected tracks win over any rule', () => {
    const rules = presetPolicy('creative').rules;
    const locked = custom({ rules, writesLocked: true });
    expect(decide(locked, { operation: 'set_tempo', target: 'simulator' }).rule).toBe('block');

    const protectedBass = custom({ rules, lockedTracks: [{ id: 'track-1', name: 'Bass' }] });
    const clip = { operation: 'create_empty_midi_clip', target: 'simulator' } as const;
    expect(decide(protectedBass, { ...clip, track: { id: 'track-1', name: 'Renamed' } }).rule).toBe(
      'block',
    );
    // A new id with the protected name is ambiguous: still protected.
    expect(decide(protectedBass, { ...clip, track: { id: 'track-9', name: 'Bass' } }).rule).toBe(
      'block',
    );
    expect(decide(protectedBass, { ...clip, track: { id: 'track-2', name: 'Keys' } }).rule).toBe(
      'auto',
    );
  });
});

describe('temporary authorizations', () => {
  const assisted = presetPolicy('assisted');
  const now = 1_000_000;
  const grant = (
    operations: WriteOperation[],
    target: 'live' | 'simulator',
    expiresAt: number | null,
  ) => ({
    id: 'g1',
    operations,
    target,
    identity: 'session-1:set-1:key-1',
    expiresAt,
    createdAt: now,
  });
  const ask = (policy: Policy, operation: WriteOperation, extra = {}) =>
    decide(policy, {
      operation,
      target: 'live',
      identity: 'session-1:set-1:key-1',
      now,
      ...extra,
    }).rule;

  it('make verified operations automatic on Live, only while valid and for this set', () => {
    const policy = {
      ...assisted,
      grants: [grant(['set_tempo', 'rename_track'], 'live', now + 60_000)],
    };
    expect(ask(policy, 'set_tempo')).toBe('auto');
    expect(ask(policy, 'rename_track')).toBe('ask'); // not yet verified for autonomy in Live
    expect(ask(policy, 'set_tempo', { now: now + 61_000 })).toBe('ask'); // expired
    expect(ask(policy, 'set_tempo', { identity: 'session-2:set-1:key-1' })).toBe('ask'); // new set
    expect(ask(policy, 'set_tempo', { origin: 'external' })).toBe('ask');
    expect(ask({ ...policy, writesLocked: true }, 'set_tempo')).toBe('block');
    expect(ask({ ...policy, rules: { ...policy.rules, set_tempo: 'block' } }, 'set_tempo')).toBe(
      'block',
    );
  });

  it('only offer the rules that can apply on each target', () => {
    expect(allowedRules('live')).toEqual(['ask', 'block']);
    expect(allowedRules('simulator')).toEqual(['auto', 'ask', 'block']);
    expect(canGrant('rename_track', 'live')).toBe(false);
    expect(canGrant('create_midi_track', 'live')).toBe(true);
  });

  it('start every new operation blocked when stored rules miss it', () => {
    expect(completeRules({ set_tempo: 'ask' })).toMatchObject({
      set_tempo: 'ask',
      load_instrument: 'block',
    });
  });
});
