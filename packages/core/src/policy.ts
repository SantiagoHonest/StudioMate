import {
  OPERATIONS,
  type AdapterInfo,
  type Effect,
  type OperationName,
  type PermissionMode,
} from '@studiomate/contracts';

/** What happens when an operation is requested. */
export type Rule = 'auto' | 'ask' | 'block';
export const RULES = ['auto', 'ask', 'block'] as const;

export const PROFILES = ['observer', 'assisted', 'custom', 'creative'] as const;
export type Profile = (typeof PROFILES)[number];

export const WRITE_OPERATIONS = [
  'set_tempo',
  'create_midi_track',
  'create_empty_midi_clip',
] as const;
export type WriteOperation = (typeof WRITE_OPERATIONS)[number];

/** Shown to the person as disabled: they do not exist yet in any adapter. */
export const FUTURE_OPERATIONS = [
  'write_clip_notes',
  'load_instrument',
  'set_device_parameter',
  'delete_track',
  'save_live_set',
] as const;

export interface LockedTrack {
  id: string;
  name: string;
}

export interface Policy {
  profile: Profile;
  rules: Record<WriteOperation, Rule>;
  /** A track is protected if its id OR its name matches: renames and new ids never unlock it. */
  lockedTracks: LockedTrack[];
  /** Kill switch: blocks every change, whatever the rules say. */
  writesLocked: boolean;
}

export interface DecisionRequest {
  operation: OperationName;
  target: AdapterInfo['kind'];
  /** The track the operation changes, if any. */
  track?: LockedTrack | undefined;
}

export interface Decision {
  rule: Rule;
  reason: string;
}

const allRules = (rule: Rule): Record<WriteOperation, Rule> => ({
  set_tempo: rule,
  create_midi_track: rule,
  create_empty_midi_clip: rule,
});

export function presetPolicy(profile: Profile): Policy {
  const rule: Rule = profile === 'creative' ? 'auto' : profile === 'assisted' ? 'ask' : 'block';
  return { profile, rules: allRules(rule), lockedTracks: [], writesLocked: false };
}

/** CLI and MCP modes are fixed profiles of the same policy. */
export function policyForMode(mode: PermissionMode): Policy {
  if (mode === 'assisted') return presetPolicy('assisted');
  if (mode === 'creative') return presetPolicy('creative');
  return presetPolicy('observer');
}

const isWriteOperation = (operation: string): operation is WriteOperation =>
  (WRITE_OPERATIONS as readonly string[]).includes(operation);

/**
 * The single permission decision for every client. Order matters: anything that blocks
 * wins, and real Live can never go beyond asking in this phase.
 */
export function decide(policy: Policy, request: DecisionRequest): Decision {
  const effect: Effect = OPERATIONS[request.operation].effect;
  if (effect === 'read') return { rule: 'auto', reason: 'Reading is always allowed' };
  if (!isWriteOperation(request.operation)) {
    return { rule: 'block', reason: 'This operation is not available' };
  }
  if (policy.writesLocked) return { rule: 'block', reason: 'Writing is locked' };
  if (request.track && isLocked(policy, request.track)) {
    return { rule: 'block', reason: 'That track is protected' };
  }
  if (request.target === 'live' && policy.profile === 'creative') {
    return { rule: 'block', reason: 'The creative profile only applies to the simulator' };
  }

  const rule = policy.rules[request.operation];
  if (request.target === 'live' && rule === 'auto') {
    return { rule: 'ask', reason: 'Changes to real Live are approved one by one in this phase' };
  }
  return { rule, reason: `Rule for ${request.operation}: ${rule}` };
}

export function isLocked(policy: Policy, track: LockedTrack): boolean {
  return policy.lockedTracks.some(
    (locked) => locked.id === track.id || (locked.name !== '' && locked.name === track.name),
  );
}
