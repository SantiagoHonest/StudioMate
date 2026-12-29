/**
 * Plans: several changes reviewed and approved together.
 *
 * A plan is data. Building it reads Live but changes nothing; validating it simulates the
 * steps in order (tracks and scenes it creates, slots it fills, edition limits) so conflicts
 * show before approval. Approval covers one exact version: any edit gives a new fingerprint
 * and needs a new approval. Running it applies each step as its own change (one undo step
 * each in Live) and stops at the first failure: Live's undo history is not atomic, so a
 * partial result is reported, never hidden or undone automatically.
 */
import { randomUUID } from 'node:crypto';
import { OPERATIONS, StudioMateError, type AbletonAdapter } from '@studiomate/contracts';
import type { ChangePreview } from './approvals.js';
import { hashFingerprint } from './journal.js';
import { barsToBeats, toPitch, validateNotes } from './music.js';
import { decide, isWriteOperation, type Policy, type Rule, type WriteOperation } from './policy.js';
import { checkWrite, previewWrite, tracksOf } from './write-specs.js';

export const MAX_PLAN_STEPS = 24;

/** `{ "$ref": "step-id.trackId" }`: the value another step produces. */
export interface StepRef {
  $ref: string;
}

const REF_OUTPUTS: Partial<Record<WriteOperation, string[]>> = {
  create_midi_track: ['trackId'],
  create_audio_track: ['trackId'],
  create_scene: ['sceneIndex'],
};

export interface PlanStepInput {
  id: string;
  operation: string;
  args: Record<string, unknown>;
  dependsOn?: string[] | undefined;
}

export type StepStatus = 'pending' | 'skipped' | 'running' | 'done' | 'failed' | 'not-run';

export interface PlanStep {
  id: string;
  operation: WriteOperation;
  args: Record<string, unknown>;
  dependsOn: string[];
  excluded: boolean;
  rule: Rule;
  preview: ChangePreview[];
  /** Why this step cannot run as planned. Empty when it is ready. */
  issues: string[];
  status: StepStatus;
  error?: { code: string; message: string } | undefined;
  /** What the set held after the step, read back. */
  result?: unknown;
  /** The exact arguments the step ran with (references resolved), to check it later. */
  applied?: Record<string, unknown> | undefined;
  /**
   * A step whose answer never came: true if Live confirmed it was applied, false if not,
   * null if nobody could tell. Never repeated blindly.
   */
  reconciled?: boolean | null | undefined;
}

export type PlanStatus =
  'draft' | 'approved' | 'running' | 'done' | 'partial' | 'failed' | 'cancelled';

export interface Plan {
  id: string;
  goal: string;
  createdAt: number;
  origin: string;
  steps: PlanStep[];
  /** Hash of goal and included steps: the version the person approves. */
  fingerprint: string;
  status: PlanStatus;
  /** Every step runs in order; the first failure stops the rest. */
  failureStrategy: 'stop';
  resources: { newTracks: number; newScenes: number; newClips: number; trackLimit: number | null };
  /** True when no included step has issues and none is blocked. */
  ready: boolean;
  /** The Live session and set this version was checked against: part of the fingerprint. */
  identity: string | null;
  /** Something outside the steps that stops the whole plan now (no pairing, lock...). */
  blocker: PlanBlocker | null;
  /** Set when the plan was checked again for a new Live session: what changed since. */
  review?: PlanReview | undefined;
  /** Set when this plan continues one that stopped part way. */
  resumedFrom?: { planId: string; confirmed: string[]; repeated: string[] } | undefined;
  /**
   * What the workflow that built it computed (chords, patterns, variations…), for the card.
   * Descriptive only: not part of the fingerprint, never read back as steps.
   */
  facts?: Record<string, unknown> | undefined;
}

/** Why a whole plan cannot run right now, as data: the app chooses the words and the action. */
export interface PlanBlocker {
  code: 'NOT_PAIRED' | 'WRITES_LOCKED' | 'DISCONNECTED' | 'READ_ONLY';
  /** More detail for the words: 'set-changed', 'live-restarted', 'never', 'script-outdated'. */
  reason: string | null;
}

/** A value the plan relies on that is different in the set now. */
export interface PlanDifference {
  stepId: string;
  field: string;
  was: ChangePreview['before'];
  now: ChangePreview['before'];
}

export interface PlanReview {
  reason: 'session-changed';
  differences: PlanDifference[];
  /** Problems the new set has that the reviewed one did not. */
  newIssues: { stepId: string; issue: string }[];
}

interface PlanContext {
  adapter: AbletonAdapter;
  policy: Policy;
  signal: AbortSignal;
  origin?: 'app' | 'external';
  /** The adapter's current identity (Live session, set and pairing). */
  identity?: string | null;
  blocker?: PlanBlocker | null;
}

const isRef = (value: unknown): value is StepRef =>
  typeof value === 'object' && value !== null && typeof (value as StepRef).$ref === 'string';

function refsOf(args: Record<string, unknown>): { key: string; step: string; output: string }[] {
  return Object.entries(args).flatMap(([key, value]) => {
    if (!isRef(value)) return [];
    const [step = '', output = ''] = value.$ref.split('.');
    return [{ key, step, output }];
  });
}

/**
 * Placeholder values let a step with references pass its schema before the reference exists:
 * a planned track id, or the index the planned scene will have (new scenes go at the end).
 */
const placeholder = (output: string, step: string, plannedScenes: Map<string, number>) =>
  output === 'trackId' ? `planned-${step}`.slice(0, 64) : (plannedScenes.get(step) ?? 0);

export async function buildPlan(
  goal: string,
  inputs: PlanStepInput[],
  context: PlanContext,
  origin = 'app',
  /** Only StudioMate Desktop's own features (the importer) pass a larger limit. */
  maxSteps = MAX_PLAN_STEPS,
): Promise<Plan> {
  const limit = Math.max(maxSteps, MAX_PLAN_STEPS);
  if (inputs.length === 0 || inputs.length > limit) {
    throw new StudioMateError('INVALID_ARGUMENTS', `A plan has 1-${String(limit)} steps`);
  }
  const ids = new Set<string>();
  const steps: PlanStep[] = inputs.map((input) => {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(input.id) || ids.has(input.id)) {
      throw new StudioMateError(
        'INVALID_ARGUMENTS',
        `Step ids must be unique and simple: ${input.id}`,
      );
    }
    ids.add(input.id);
    if (!isWriteOperation(input.operation)) {
      throw new StudioMateError(
        'INVALID_ARGUMENTS',
        `${input.operation} is not a change StudioMate can plan`,
      );
    }
    const { requestId: _ignored, ...args } = input.args;
    const implied = refsOf(args).map((ref) => ref.step);
    return {
      id: input.id,
      operation: input.operation,
      args,
      dependsOn: [...new Set([...(input.dependsOn ?? []), ...implied])],
      excluded: false,
      rule: 'ask',
      preview: [],
      issues: [],
      status: 'pending',
    };
  });
  const plan: Plan = {
    id: randomUUID(),
    goal: goal.trim().slice(0, 200) || 'Plan',
    createdAt: Date.now(),
    origin,
    steps,
    fingerprint: '',
    status: 'draft',
    failureStrategy: 'stop',
    resources: { newTracks: 0, newScenes: 0, newClips: 0, trackLimit: null },
    ready: false,
    identity: null,
    blocker: null,
  };
  return validatePlan(plan, context);
}

/** Changes one step's arguments or inclusion. The approval of any earlier version is void. */
export async function editPlan(
  plan: Plan,
  edit: { stepId: string; args?: Record<string, unknown>; excluded?: boolean },
  context: PlanContext,
): Promise<Plan> {
  if (plan.status !== 'draft' && plan.status !== 'approved') {
    throw new StudioMateError('CONFLICT', 'This plan already ran or was cancelled');
  }
  const step = plan.steps.find((candidate) => candidate.id === edit.stepId);
  if (!step) throw new StudioMateError('NOT_FOUND', 'Step not found');
  if (edit.excluded === true) {
    const needed = plan.steps.find((other) => !other.excluded && other.dependsOn.includes(step.id));
    if (needed) {
      throw new StudioMateError(
        'CONFLICT',
        `Step "${needed.id}" depends on it: exclude that one first`,
      );
    }
  }
  if (edit.excluded === false) {
    const missing = step.dependsOn.find((id) => plan.steps.find((s) => s.id === id)?.excluded);
    if (missing)
      throw new StudioMateError('CONFLICT', `It needs step "${missing}": include that one first`);
  }
  const steps = plan.steps.map((candidate) =>
    candidate.id === step.id
      ? {
          ...candidate,
          args: edit.args ? keepRefs(candidate.args, edit.args) : candidate.args,
          excluded: edit.excluded ?? candidate.excluded,
        }
      : candidate,
  );
  return validatePlan({ ...plan, steps, status: 'draft' }, context);
}

/** References stay as they were: an edit changes values, not how steps connect. */
function keepRefs(current: Record<string, unknown>, edited: Record<string, unknown>) {
  const { requestId: _ignored, ...values } = edited;
  const refs = Object.fromEntries(Object.entries(current).filter(([, value]) => isRef(value)));
  return { ...values, ...refs };
}

/** Recomputes previews, rules, issues and the fingerprint. Reads only. */
export async function validatePlan(plan: Plan, context: PlanContext): Promise<Plan> {
  const { adapter, signal } = context;
  const [capabilities, liveSet, transport] = await Promise.all([
    adapter.getCapabilities(signal),
    adapter.getLiveSet(signal),
    adapter.getTransport(signal),
  ]);
  const state = {
    trackCount: liveSet.trackCount,
    sceneCount: liveSet.sceneCount,
    /** Slots this plan fills, per track id (existing or planned). */
    usedSlots: new Map<string, Set<number>>(),
    plannedTracks: new Map<string, { type: 'midi' | 'audio'; hasInstrument: boolean }>(),
    plannedClips: new Map<string, PlannedClip>(),
    /** Index each create_scene step will give its scene. */
    plannedScenes: new Map<string, number>(),
  };
  const resources = {
    newTracks: 0,
    newScenes: 0,
    newClips: 0,
    trackLimit: capabilities.limits.maxTracks,
  };
  const seen = new Set<string>();

  const steps: PlanStep[] = [];
  for (const step of plan.steps) {
    const issues: string[] = [];
    for (const dependency of step.dependsOn) {
      if (!seen.has(dependency)) issues.push(`Depends on "${dependency}", which must come earlier`);
    }
    seen.add(step.id);
    const refs = refsOf(step.args);
    for (const ref of refs) {
      const source = plan.steps.find((candidate) => candidate.id === ref.step);
      if (!source || !(REF_OUTPUTS[source.operation] ?? []).includes(ref.output)) {
        issues.push(`"${ref.step}.${ref.output}" is not something an earlier step creates`);
      }
    }
    const resolved = {
      ...step.args,
      ...Object.fromEntries(
        refs.map((ref) => [ref.key, placeholder(ref.output, ref.step, state.plannedScenes)]),
      ),
      requestId: 'plan-validation-0000',
    };
    const parsed = OPERATIONS[step.operation].input.safeParse(resolved);
    if (!parsed.success) {
      issues.push(
        ...parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`),
      );
    }
    const input = parsed.success ? (parsed.data as Record<string, unknown>) : resolved;

    let rule: Rule = 'block';
    let preview: ChangePreview[] = [];
    if (!step.excluded && parsed.success) {
      simulateStep(step, input, state, resources, issues);
      const existingTracks = tracksOf(step.operation, input).filter(
        (id) => !state.plannedTracks.has(id),
      );
      rule = await ruleFor(step.operation, existingTracks, context);
      if (rule === 'block') issues.push('Blocked by your permissions or a protected track');
      const plannedClip = clipStepKey(step.operation, input);
      const created = plannedClip ? state.plannedClips.get(plannedClip) : undefined;
      if (created) {
        // A clip an earlier step creates: checked against the plan, since Live has none yet.
        checkPlannedClip(step.operation, input, created, transport.timeSignature, issues);
        preview = plannedPreview(step, input);
      } else if (refs.length === 0) {
        // Steps on what already exists are checked against Live now, exactly as when applied.
        await checkWrite(step.operation, input, context).catch((error: unknown) => {
          issues.push(error instanceof StudioMateError ? error.message : 'Cannot be checked now');
        });
        preview = await previewWrite(step.operation, input, context).catch(() => []);
      } else {
        preview = plannedPreview(step, input);
      }
    }
    steps.push({
      ...step,
      rule,
      preview,
      issues: step.excluded ? [] : issues,
      status: step.excluded ? 'skipped' : 'pending',
    });
  }

  const included = steps.filter((step) => !step.excluded);
  const identity = context.identity ?? null;
  return {
    ...plan,
    steps,
    resources,
    ready: included.length > 0 && included.every((step) => step.issues.length === 0),
    identity,
    blocker: context.blocker ?? null,
    // Bound to the session: an approval never carries over to another set or pairing.
    fingerprint: hashFingerprint(
      JSON.stringify([
        plan.goal,
        identity,
        included.map((s) => [s.id, s.operation, s.args, s.dependsOn]),
      ]),
    ),
  };
}

/**
 * What differs between the version the person reviewed and the same plan checked against the
 * set as it is now: values Live holds ("before") and new problems.
 */
export function planReview(previous: Plan, next: Plan): PlanReview {
  const differences: PlanDifference[] = [];
  const newIssues: { stepId: string; issue: string }[] = [];
  for (const step of next.steps) {
    const old = previous.steps.find((candidate) => candidate.id === step.id);
    if (!old || step.excluded) continue;
    for (const row of step.preview) {
      const before = old.preview.find((candidate) => candidate.field === row.field)?.before;
      if (before !== undefined && before !== row.before) {
        differences.push({ stepId: step.id, field: row.field, was: before, now: row.before });
      }
    }
    for (const issue of step.issues) {
      if (!old.issues.includes(issue)) newIssues.push({ stepId: step.id, issue });
    }
  }
  return { reason: 'session-changed', differences, newIssues };
}

/**
 * The steps still to do after a plan stopped part way. Steps confirmed in the set now are left
 * out and what they produced replaces the references to them; a step that ran but cannot be
 * found any more (another set, undone) is planned again.
 */
export function remainingSteps(plan: Plan, confirmed: ReadonlySet<string>): PlanStepInput[] {
  const outputs = new Map<string, Record<string, unknown>>();
  for (const step of plan.steps) {
    if (confirmed.has(step.id)) outputs.set(step.id, outputsOf(step.result));
  }
  return plan.steps
    .filter((step) => !step.excluded && !confirmed.has(step.id))
    .map((step) => ({
      id: step.id,
      operation: step.operation,
      args: Object.fromEntries(
        Object.entries(step.args).map(([key, value]) => {
          if (!isRef(value)) return [key, value];
          const [source = '', output = ''] = value.$ref.split('.');
          const produced = outputs.get(source)?.[output];
          return [key, produced ?? value];
        }),
      ),
      dependsOn: step.dependsOn.filter((id) => !confirmed.has(id)),
    }));
}

async function ruleFor(
  operation: WriteOperation,
  trackIds: string[],
  context: PlanContext,
): Promise<Rule> {
  const { adapter, policy, signal, origin = 'app' } = context;
  const identity = policy.grants?.length ? await adapter.identity(signal) : null;
  const base = { operation, target: adapter.info.kind, origin, identity };
  const rule = decide(policy, base).rule;
  for (const id of trackIds) {
    const track = await adapter.getTrack(id, signal).catch(() => null);
    if (!track) return 'block'; // an unknown target is ambiguous
    const forTrack = decide(policy, { ...base, track: { id: track.id, name: track.name } }).rule;
    if (forTrack === 'block') return 'block';
  }
  return rule;
}

/** Tracks the plan's own effect on the set, so later steps are judged against it. */
function simulateStep(
  step: PlanStep,
  input: Record<string, unknown>,
  state: {
    trackCount: number;
    sceneCount: number;
    usedSlots: Map<string, Set<number>>;
    plannedTracks: Map<string, { type: 'midi' | 'audio'; hasInstrument: boolean }>;
    plannedClips: Map<string, PlannedClip>;
    plannedScenes: Map<string, number>;
  },
  resources: Plan['resources'],
  issues: string[],
) {
  const trackId = typeof input.trackId === 'string' ? input.trackId : null;
  const planned = trackId ? state.plannedTracks.get(trackId) : undefined;
  switch (step.operation) {
    case 'create_midi_track':
    case 'create_audio_track':
      state.trackCount++;
      resources.newTracks++;
      if (resources.trackLimit !== null && state.trackCount > resources.trackLimit) {
        issues.push(
          `Live allows ${resources.trackLimit} tracks; this would be number ${state.trackCount}`,
        );
      }
      state.plannedTracks.set(`planned-${step.id}`, {
        type: step.operation === 'create_midi_track' ? 'midi' : 'audio',
        hasInstrument: false,
      });
      break;
    case 'create_scene':
      state.plannedScenes.set(step.id, state.sceneCount);
      state.sceneCount++;
      resources.newScenes++;
      break;
    case 'create_empty_midi_clip':
    case 'duplicate_clip':
    case 'transform_clip_copy': {
      const target = typeof input.targetTrackId === 'string' ? input.targetTrackId : trackId;
      const slot = Number(input.targetSlotIndex ?? input.slotIndex);
      if (!target) break;
      const used = state.usedSlots.get(target) ?? new Set<number>();
      if (used.has(slot))
        issues.push(`Scene ${slot + 1} of that track is already used by this plan`);
      if (slot >= state.sceneCount) issues.push(`The set has ${state.sceneCount} scenes`);
      if (step.operation === 'create_empty_midi_clip' && planned?.type === 'audio') {
        issues.push('MIDI clips need a MIDI track');
      }
      used.add(slot);
      state.usedSlots.set(target, used);
      resources.newClips++;
      const lengthBars =
        step.operation === 'create_empty_midi_clip' ? Number(input.lengthBars) : null;
      state.plannedClips.set(`${target}:${String(slot)}`, { lengthBars, hasNotes: false });
      break;
    }
    case 'import_midi_clip':
    case 'import_audio_clip':
      if (planned && planned.type !== (step.operation === 'import_midi_clip' ? 'midi' : 'audio')) {
        issues.push(
          step.operation === 'import_midi_clip'
            ? 'MIDI parts go on a MIDI track'
            : 'Audio files go on an audio track',
        );
      }
      resources.newClips++;
      break;
    case 'load_instrument':
      if (planned) {
        if (planned.type !== 'midi') issues.push('Instruments go on MIDI tracks');
        if (planned.hasInstrument)
          issues.push('That track gets an instrument earlier in this plan');
        planned.hasInstrument = true;
      }
      break;
    default:
      break;
  }
}

/** A clip an earlier step of the plan creates (length unknown for copies). */
interface PlannedClip {
  lengthBars: number | null;
  hasNotes: boolean;
}

/** Steps that act on one existing clip, keyed as "track:slot". */
function clipStepKey(operation: WriteOperation, input: Record<string, unknown>): string | null {
  if (!['add_notes_to_clip', 'fire_clip', 'set_clip_loop'].includes(operation)) return null;
  return typeof input.trackId === 'string' ? `${input.trackId}:${String(input.slotIndex)}` : null;
}

function checkPlannedClip(
  operation: WriteOperation,
  input: Record<string, unknown>,
  clip: PlannedClip,
  signature: { numerator: number; denominator: number },
  issues: string[],
) {
  if (operation !== 'add_notes_to_clip') return;
  if (clip.hasNotes) {
    issues.push('That clip gets notes earlier in this plan');
    return;
  }
  clip.hasNotes = true;
  if (clip.lengthBars === null) return;
  const notes = (
    input.notes as { pitch: number | string; start: number; duration: number; velocity: number }[]
  ).map((note) => ({ ...note, pitch: toPitch(note.pitch), muted: false }));
  try {
    validateNotes(notes, barsToBeats(clip.lengthBars, signature));
  } catch (error) {
    issues.push(error instanceof StudioMateError ? error.message : 'Invalid notes');
  }
}

/** What a step on something the plan creates will do, from its own arguments. */
function plannedPreview(step: PlanStep, input: Record<string, unknown>): ChangePreview[] {
  const created = (key: string) =>
    isRef(step.args[key]) ? `(${step.args[key].$ref.split('.')[0]})` : String(input[key]);
  switch (step.operation) {
    case 'create_empty_midi_clip':
      return [
        { field: 'track', before: null, after: created('trackId') },
        { field: 'scene', before: 'empty', after: Number(input.slotIndex) + 1 },
        { field: 'lengthBars', before: null, after: Number(input.lengthBars) },
      ];
    case 'load_instrument':
      return [
        { field: 'track', before: null, after: created('trackId') },
        { field: 'instrument', before: null, after: String(input.itemName) },
      ];
    case 'add_notes_to_clip':
      return [
        { field: 'track', before: null, after: created('trackId') },
        { field: 'scene', before: null, after: Number(input.slotIndex) + 1 },
        { field: 'noteCount', before: 0, after: (input.notes as unknown[]).length },
      ];
    case 'fire_clip':
      return [
        { field: 'track', before: null, after: created('trackId') },
        { field: 'scene', before: null, after: Number(input.slotIndex) + 1 },
        { field: 'clip', before: null, after: 'launched' },
      ];
    default:
      return Object.entries(step.args).map(([field, value]) => ({
        field,
        before: null,
        after: isRef(value) ? `(${value.$ref.split('.')[0]})` : JSON.stringify(value).slice(0, 60),
      }));
  }
}

export interface PlanRunner {
  /** Applies one step already covered by the plan approval; returns its read-back. */
  apply(
    operation: WriteOperation,
    input: Record<string, unknown>,
  ): Promise<
    | { ok: true; data: unknown }
    | {
        ok: false;
        error: { code: string; message: string };
        /** For an uncertain outcome: what Live said afterwards (null when it could not tell). */
        reconciled?: boolean | null | undefined;
      }
  >;
}

/** Runs an approved plan in order. The first failure stops the rest; nothing is undone. */
export async function runPlan(
  plan: Plan,
  runner: PlanRunner,
  onStep: (plan: Plan) => void = () => undefined,
): Promise<Plan> {
  const outputs = new Map<string, Record<string, unknown>>();
  let current: Plan = { ...plan, status: 'running' };
  let failed = false;
  for (const step of plan.steps) {
    if (step.excluded) continue;
    if (failed) {
      current = withStep(current, step.id, { status: 'not-run' });
      continue;
    }
    const input = resolveRefs(step.args, outputs);
    current = withStep(current, step.id, { status: 'running' });
    onStep(current);
    const result = await runner.apply(step.operation, input);
    if (result.ok) {
      outputs.set(step.id, outputsOf(result.data));
      current = withStep(current, step.id, {
        status: 'done',
        result: result.data,
        applied: input,
      });
    } else {
      failed = true;
      current = withStep(current, step.id, {
        status: 'failed',
        error: result.error,
        applied: input,
        reconciled: result.reconciled,
      });
    }
    onStep(current);
  }
  const done = current.steps.filter((step) => step.status === 'done').length;
  const status: PlanStatus = !failed ? 'done' : done > 0 ? 'partial' : 'failed';
  return { ...current, status };
}

function resolveRefs(args: Record<string, unknown>, outputs: Map<string, Record<string, unknown>>) {
  return Object.fromEntries(
    Object.entries(args).map(([key, value]) => {
      if (!isRef(value)) return [key, value];
      const [step = '', output = ''] = value.$ref.split('.');
      const produced = outputs.get(step)?.[output];
      if (produced === undefined) {
        throw new StudioMateError('INTERNAL', `Step "${step}" did not produce ${output}`);
      }
      return [key, produced];
    }),
  );
}

/** Values later steps may reference, from what a step read back. */
function outputsOf(data: unknown): Record<string, unknown> {
  if (typeof data !== 'object' || data === null) return {};
  const record = data as Record<string, unknown>;
  return {
    ...(typeof record.id === 'string' ? { trackId: record.id } : {}),
    ...(typeof record.sceneIndex === 'number' ? { sceneIndex: record.sceneIndex } : {}),
  };
}

const withStep = (plan: Plan, id: string, change: Partial<PlanStep>): Plan => ({
  ...plan,
  steps: plan.steps.map((step) => (step.id === id ? { ...step, ...change } : step)),
});
