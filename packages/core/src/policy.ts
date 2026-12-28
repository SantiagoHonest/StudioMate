import {
  OPERATIONS,
  type AdapterInfo,
  type Category,
  type OperationName,
  type PermissionMode,
} from '@studiomate/contracts';

/** What happens when an operation is requested. */
export type Rule = 'auto' | 'ask' | 'block';
export const RULES = ['auto', 'ask', 'block'] as const;

export const PROFILES = ['observer', 'assisted', 'custom', 'creative'] as const;
export type Profile = (typeof PROFILES)[number];

type WriteNames<N extends OperationName> = N extends OperationName
  ? (typeof OPERATIONS)[N]['effect'] extends 'read'
    ? never
    : N
  : never;
export type WriteOperation = WriteNames<OperationName>;

export const WRITE_OPERATIONS = (Object.keys(OPERATIONS) as OperationName[]).filter(
  (name) => OPERATIONS[name].effect !== 'read',
) as WriteOperation[];

export const isWriteOperation = (operation: string): operation is WriteOperation =>
  (WRITE_OPERATIONS as readonly string[]).includes(operation);

export const categoryOf = (operation: OperationName): Category => OPERATIONS[operation].category;

/**
 * Operations real Live may run without asking, when the person selects them: each was
 * verified in Ableton Live and none removes or overwrites material. Everything else asks.
 */
export const LIVE_AUTO_ELIGIBLE: readonly WriteOperation[] = [
  'set_tempo',
  'create_midi_track',
  'create_empty_midi_clip',
];

export interface LockedTrack {
  id: string;
  name: string;
}

/**
 * A temporary authorization: these operations run without asking until it expires, the set
 * or the pairing changes (identity), or writing is locked. Lives only in memory.
 */
export interface Grant {
  id: string;
  operations: WriteOperation[];
  target: AdapterInfo['kind'];
  /** Adapter identity when granted: another set, Live session or pairing ends it. */
  identity: string;
  /** `null` for "this session". */
  expiresAt: number | null;
  createdAt: number;
}

export interface Policy {
  profile: Profile;
  rules: Record<WriteOperation, Rule>;
  /** A track is protected if its id OR its name matches: renames and new ids never unlock it. */
  lockedTracks: LockedTrack[];
  /** Kill switch: blocks every change, whatever the rules say. */
  writesLocked: boolean;
  grants?: Grant[] | undefined;
}

export interface DecisionRequest {
  operation: OperationName;
  target: AdapterInfo['kind'];
  /** The track the operation changes, if any. */
  track?: LockedTrack | undefined;
  /** External clients (MCP) never get automatic changes on real Live. */
  origin?: 'app' | 'external' | undefined;
  /** Current adapter identity, to match grants. */
  identity?: string | null | undefined;
  now?: number | undefined;
}

export interface Decision {
  rule: Rule;
  reason: string;
  /** The grant that made it automatic, if any. */
  grantId?: string | undefined;
  /** Set when the block comes from the write lock, so callers can say so without parsing text. */
  locked?: true | undefined;
}

const allRules = (rule: Rule): Record<WriteOperation, Rule> =>
  Object.fromEntries(WRITE_OPERATIONS.map((operation) => [operation, rule])) as Record<
    WriteOperation,
    Rule
  >;

export function presetPolicy(profile: Profile): Policy {
  const rule: Rule = profile === 'creative' ? 'auto' : profile === 'assisted' ? 'ask' : 'block';
  return { profile, rules: allRules(rule), lockedTracks: [], writesLocked: false };
}

/** Operations a stored policy does not mention start blocked. */
export function completeRules(rules: Partial<Record<string, Rule>>): Record<WriteOperation, Rule> {
  const complete = allRules('block');
  for (const operation of WRITE_OPERATIONS) {
    const stored = rules[operation];
    if (stored) complete[operation] = stored;
  }
  return complete;
}

/** CLI and MCP modes are fixed profiles of the same policy. */
export function policyForMode(mode: PermissionMode): Policy {
  if (mode === 'assisted') return presetPolicy('assisted');
  if (mode === 'creative') return presetPolicy('creative');
  return presetPolicy('observer');
}

export function activeGrant(
  policy: Policy,
  request: DecisionRequest,
  now = Date.now(),
): Grant | undefined {
  return policy.grants?.find(
    (grant) =>
      grant.target === request.target &&
      (grant.operations as string[]).includes(request.operation) &&
      grant.identity === request.identity &&
      (grant.expiresAt === null || grant.expiresAt > now),
  );
}

/**
 * The single permission decision for every client. Order matters: anything that blocks wins,
 * and real Live runs a change without asking only when the person chose it, the operation
 * was verified in Live and the request comes from StudioMate Desktop itself.
 */
export function decide(policy: Policy, request: DecisionRequest): Decision {
  const { operation, target } = request;
  if (OPERATIONS[operation].effect === 'read') {
    return { rule: 'auto', reason: 'Reading is always allowed' };
  }
  if (!isWriteOperation(operation)) {
    return { rule: 'block', reason: 'This operation is not available' };
  }
  if (policy.writesLocked) return { rule: 'block', reason: 'Writing is locked', locked: true };
  if (request.track && isLocked(policy, request.track)) {
    return { rule: 'block', reason: 'That track is protected' };
  }
  if (target === 'live' && policy.profile === 'creative') {
    return { rule: 'block', reason: 'The creative profile only applies to the simulator' };
  }

  const rule = policy.rules[operation];
  if (rule === 'block') return { rule, reason: `Rule for ${operation}: block` };
  // Temporary authorizations are for the person's own conversation, never for other clients.
  const grant = request.origin === 'external' ? null : activeGrant(policy, request, request.now);

  if (target === 'simulator') {
    if (rule === 'auto') return { rule, reason: `Rule for ${operation}: automatic` };
    return grant
      ? { rule: 'auto', reason: 'Allowed by a temporary authorization', grantId: grant.id }
      : { rule, reason: `Rule for ${operation}: ask` };
  }

  // Real Live: autonomy is never a stored setting, only a temporary authorization the person
  // gives in the app, for verified operations, and never for external clients.
  if (!grant) return { rule: 'ask', reason: 'Changes to real Live are approved in the app' };
  // (external requests never reach here with a grant: they always ask)
  if (!LIVE_AUTO_ELIGIBLE.includes(operation)) {
    return { rule: 'ask', reason: 'This change is not yet verified for automatic use in Live' };
  }
  return { rule: 'auto', reason: 'Allowed by a temporary authorization', grantId: grant.id };
}

/** The stored rules the person can choose for an operation on a target. */
export function allowedRules(target: AdapterInfo['kind']): Rule[] {
  return target === 'live' ? ['ask', 'block'] : ['auto', 'ask', 'block'];
}

/** Whether a temporary authorization can make this operation automatic on a target. */
export const canGrant = (operation: WriteOperation, target: AdapterInfo['kind']): boolean =>
  target === 'simulator' || LIVE_AUTO_ELIGIBLE.includes(operation);

export function isLocked(policy: Policy, track: LockedTrack): boolean {
  return policy.lockedTracks.some(
    (locked) => locked.id === track.id || (locked.name !== '' && locked.name === track.name),
  );
}
