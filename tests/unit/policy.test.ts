import { decide, policyForMode, presetPolicy, type Policy } from '@studiomate/core';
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
