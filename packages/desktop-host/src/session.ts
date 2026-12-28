import { randomUUID } from 'node:crypto';
import { AbletonLiveAdapter, stateDir } from '@studiomate/ableton';
import {
  CATEGORIES,
  OPERATIONS,
  StudioMateError,
  type AbletonAdapter,
} from '@studiomate/contracts';
import {
  allowedRules,
  buildPlan,
  canGrant,
  categoryOf,
  decide,
  editPlan,
  Executor,
  isLocked,
  isWriteOperation,
  LIVE_AUTO_ELIGIBLE,
  MemoryProposalStore,
  presetPolicy,
  runPlan,
  validatePlan,
  WRITE_OPERATIONS,
  type ChangePreview,
  type Grant,
  type LockedTrack,
  type OperationResult,
  type Plan,
  type PlanStepInput,
  type Policy,
  type Profile,
  type Rule,
  type WriteOperation,
} from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { HostEventBus } from './events.js';
import { History, type HistoryEntry } from './history.js';
import { PolicyStore } from './policy-store.js';
import { ScriptService } from './script-service.js';
import { verifyResult } from './verify.js';

/**
 * Locking already took effect here (proposals revoked, policy locked). If Live did not confirm
 * (closed, or not responding), its key dies with the Live session anyway; say so in the log.
 */
function reportUnconfirmedLock(error: unknown): void {
  const reason = error instanceof Error ? error.message : 'no answer';
  process.stderr.write(`Live did not confirm the write lock: ${reason}\n`);
}
export type Target = 'simulator' | 'ableton';
export type Origin = HistoryEntry['origin'];

const APPROVAL_HINT =
  'Nothing was changed. The change waits for the user to accept it in StudioMate Desktop.';
const timeout = () => AbortSignal.timeout(5_000);
const KEPT_CARDS = 40;
const KEPT_PLANS = 10;
const MAX_GRANT_MINUTES = 240;

/** What the interface shows for each change that needed the person, from start to end. */
export type CardStatus =
  | 'pending'
  | 'executing'
  | 'applied'
  | 'rejected'
  | 'expired'
  | 'revoked'
  | 'conflict'
  | 'failed'
  | 'unknown';

export interface ProposalCard {
  requestId: string;
  operation: string;
  origin: string;
  preview: ChangePreview[];
  /** What was asked, so the person can change a value and propose it again. */
  input: Record<string, unknown>;
  createdAt: number;
  expiresAt: number;
  status: CardStatus;
  verified?: boolean | undefined;
  error?: { code: string; message: string } | undefined;
}

interface Connection {
  target: Target;
  adapter: AbletonAdapter;
  live: AbletonLiveAdapter | null;
  executor: Executor;
}

export interface SessionOptions {
  directory?: string;
  /** Folder holding the Remote Script files (the app's resources once packaged). */
  scriptSource?: string | undefined;
  /** Tests inject a simulator to drive it (play, disconnect). */
  simulator?: () => SimulatedAbletonAdapter;
  now?: () => number;
}

/**
 * Everything StudioMate Desktop does goes through here: one adapter chosen explicitly,
 * one policy, proposals and plans kept in memory, and the Executor from the core for every
 * call. The interface, the assistant and external clients are clients of this class; only
 * the interface reaches `approve`, `approvePlan` and `grant`.
 */
export class StudioSession {
  readonly events = new HostEventBus();
  readonly scripts: ScriptService;
  readonly directory: string;
  private readonly policyStore: PolicyStore;
  private readonly history: History;
  private readonly proposals: MemoryProposalStore;
  private readonly cards = new Map<string, ProposalCard>();
  private readonly plans = new Map<string, Plan>();
  private grants: Grant[] = [];
  private policy: Policy;
  private connection: Connection | null = null;
  private readonly now: () => number;

  constructor(private readonly options: SessionOptions = {}) {
    this.directory = options.directory ?? stateDir();
    this.now = options.now ?? Date.now;
    this.policyStore = new PolicyStore(this.directory);
    this.history = new History(this.directory);
    this.proposals = new MemoryProposalStore(this.now);
    this.scripts = new ScriptService(this.directory, options.scriptSource);
    // The kill switch never survives a restart switched off by accident: it is kept as saved.
    this.policy = this.policyStore.load();
  }

  // --- Connection: explicit, never a silent fallback to the simulator ---

  async connect(target: Target): Promise<Awaited<ReturnType<StudioSession['status']>>> {
    await this.disconnect();
    const live = target === 'ableton' ? new AbletonLiveAdapter(this.directory) : null;
    const adapter: AbletonAdapter =
      live ?? this.options.simulator?.() ?? new SimulatedAbletonAdapter();
    const executor = new Executor({
      adapter,
      policy: () => this.effectivePolicy(),
      proposals: this.proposals,
      allowLiveWrites: live !== null,
      singlePendingProposal: true,
      approvalHint: APPROVAL_HINT,
      timeoutMs: 8_000,
      now: this.now,
    });
    this.connection = { target, adapter, live, executor };
    return this.status();
  }

  async disconnect(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    this.revokeAll('system');
    if (connection?.live) {
      await connection.live.lockWrites(timeout()).catch(reportUnconfirmedLock);
      connection.live.close();
    }
  }

  async status() {
    const connection = this.connection;
    if (!connection) {
      return {
        target: null,
        connected: false,
        simulated: false,
        error: null,
        writes: 'none' as const,
      };
    }
    try {
      const capabilities = await connection.adapter.getCapabilities(timeout());
      return {
        target: connection.target,
        connected: capabilities.connected,
        simulated: connection.adapter.info.kind === 'simulator',
        edition: capabilities.edition,
        liveVersion: capabilities.liveVersion,
        canWrite: capabilities.canWrite,
        paired: connection.live?.isPaired ?? false,
        writes: this.writeState(capabilities.canWrite),
        error: null,
      };
    } catch (error) {
      return {
        target: connection.target,
        connected: false,
        simulated: connection.adapter.info.kind === 'simulator',
        writes: 'none' as const,
        error: messageOf(error),
      };
    }
  }

  /** One phrase for the header: what changes can happen right now. */
  private writeState(canWrite: boolean) {
    if (this.policy.writesLocked) return 'locked' as const;
    if (!canWrite) return 'read-only' as const;
    if (WRITE_OPERATIONS.every((operation) => this.policy.rules[operation] === 'block')) {
      return 'read-only' as const;
    }
    return this.activeGrants().length > 0 ? ('autonomy' as const) : ('ask' as const);
  }

  /** What the Studio view shows. */
  async studio() {
    const { adapter } = this.requireConnection();
    const signal = timeout();
    const [transport, liveSet, page, selected] = await Promise.all([
      adapter.getTransport(signal),
      adapter.getLiveSet(signal),
      adapter.listTracks(0, 50, signal),
      adapter.selectedTrackId?.(signal) ?? Promise.resolve(null),
    ]);
    return {
      transport,
      liveSet,
      selectedTrackId: selected,
      tracks: page.tracks.map((track) => ({ ...track, locked: isLocked(this.policy, track) })),
    };
  }

  async trackDetails(trackId: string) {
    const { adapter } = this.requireConnection();
    const track = await adapter.getTrack(trackId, timeout());
    return { ...track, locked: isLocked(this.policy, track) };
  }

  // --- Pairing with Live ---

  async pairBegin() {
    return this.requireLive().beginPairing(timeout());
  }

  async pairFinish(code: string): Promise<void> {
    if (!/^\d{6}$/.test(code)) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'The code has 6 digits');
    }
    await this.requireLive().finishPairing(code, timeout());
    this.history.add({ origin: 'manual', target: 'live', operation: 'pair', outcome: 'ok' });
  }

  // --- Policy and temporary authorizations: only the interface calls these ---

  async getPolicy() {
    const target = this.kind();
    const identity = await this.identity();
    const policy = this.effectivePolicy();
    return {
      policy: this.policy,
      target,
      categories: CATEGORIES.filter((category) => category !== 'session'),
      operations: WRITE_OPERATIONS.map((operation) => ({
        operation,
        title: OPERATIONS[operation].title,
        category: categoryOf(operation),
        rule: this.policy.rules[operation],
        choices: allowedRules(target),
        canGrant: canGrant(operation, target),
        verifiedInLive: LIVE_AUTO_ELIGIBLE.includes(operation),
        // What actually happens now in the active environment, after every cap and grant.
        effective: decide(policy, { operation, target, identity, now: this.now() }).rule,
      })),
      grants: this.activeGrants().map(({ id, operations, expiresAt, createdAt }) => ({
        id,
        operations,
        expiresAt,
        createdAt,
      })),
    };
  }

  async setProfile(profile: Profile) {
    const { lockedTracks, writesLocked } = this.policy;
    this.updatePolicy({ ...presetPolicy(profile), lockedTracks, writesLocked });
    return this.getPolicy();
  }

  async setRule(operation: WriteOperation, rule: Rule) {
    this.updatePolicy({
      ...this.policy,
      profile: 'custom',
      rules: { ...this.policy.rules, [operation]: rule },
    });
    return this.getPolicy();
  }

  async setTrackLock(track: LockedTrack, locked: boolean) {
    const others = this.policy.lockedTracks.filter((entry) => entry.id !== track.id);
    this.updatePolicy({ ...this.policy, lockedTracks: locked ? [...others, track] : others });
    return this.getPolicy();
  }

  /**
   * Lets these operations run without asking until the time ends (null: until the set, the
   * Live session or the pairing changes). Bound to the current set; never stored on disk.
   */
  async grant(operations: WriteOperation[], minutes: number | null) {
    const target = this.kind();
    const identity = await this.identity();
    if (!identity)
      throw new StudioMateError('DISCONNECTED', 'Connect to Live or the simulator first');
    if (this.policy.writesLocked)
      throw new StudioMateError('PERMISSION_DENIED', 'Writing is locked');
    const valid = operations.filter((operation) => isWriteOperation(operation));
    if (valid.length === 0 || valid.some((operation) => !canGrant(operation, target))) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'Those operations cannot be automatic here');
    }
    if (minutes !== null && !(minutes > 0 && minutes <= MAX_GRANT_MINUTES)) {
      throw new StudioMateError('INVALID_ARGUMENTS', `From 1 to ${MAX_GRANT_MINUTES} minutes`);
    }
    const now = this.now();
    this.grants.push({
      id: randomUUID(),
      operations: valid,
      target,
      identity,
      expiresAt: minutes === null ? null : now + minutes * 60_000,
      createdAt: now,
    });
    this.history.add({
      origin: 'manual',
      target,
      operation: 'grant',
      outcome: minutes === null ? 'session' : `${minutes}min`,
    });
    this.events.emit('policy');
    return this.getPolicy();
  }

  async revokeGrant(id: string) {
    this.grants = this.grants.filter((grant) => grant.id !== id);
    this.events.emit('policy');
    return this.getPolicy();
  }

  /** Immediate: revokes what waits and every grant, and makes Live forget the key. */
  async lockWrites() {
    this.updatePolicy({ ...this.policy, writesLocked: true });
    this.revokeAll('manual');
    const live = this.connection?.live;
    if (live) await live.lockWrites(timeout()).catch(reportUnconfirmedLock);
    this.history.add({ origin: 'manual', target: this.kind(), operation: 'lock', outcome: 'ok' });
    return this.getPolicy();
  }

  async unlockWrites() {
    this.updatePolicy({ ...this.policy, writesLocked: false });
    return this.getPolicy();
  }

  // --- Operations ---

  async execute(
    operation: string,
    args: Record<string, unknown>,
    origin: Origin,
    client?: string,
  ): Promise<
    OperationResult & { verified?: boolean; reconciled?: boolean | null; requestId?: string }
  > {
    const { executor } = this.requireConnection();
    const isWrite = isWriteOperation(operation);
    // People and models do not have to invent ids; a fresh one per request.
    const input = isWrite ? { ...args, requestId: randomUUID() } : args;
    const result = await executor.execute(operation, input, undefined, {
      origin: origin === 'external' ? 'external' : 'app',
    });
    if (!isWrite) return result;

    const proposed = !result.ok && result.error.code === 'APPROVAL_REQUIRED';
    this.history.add({
      origin,
      target: this.kind(),
      operation,
      outcome: proposed ? 'proposed' : result.ok ? 'ok' : result.error.code,
    });
    if (proposed) {
      this.track(String(input.requestId), client ?? origin);
      if (origin === 'external')
        this.events.emit('external', { client: client ?? 'MCP', operation });
      return { ...result, requestId: String(input.requestId) };
    }
    if (result.ok) return { ...result, verified: await this.verify(operation, input, result) };
    return this.reconcile(operation, input, result);
  }

  /** Recent changes that needed the person, newest first, with their current state. */
  listProposals(): ProposalCard[] {
    for (const card of this.cards.values()) {
      if (card.status === 'pending' && !this.proposals.get(card.requestId)) card.status = 'expired';
    }
    return [...this.cards.values()].reverse(); // insertion order, newest first
  }

  /** The only path that applies a proposed change to real Live. Works once per proposal. */
  async approve(requestId: string) {
    const card = this.cards.get(requestId);
    if (card?.status === 'executing') {
      throw new StudioMateError('CONFLICT', 'That change is already being applied');
    }
    const proposal = this.proposals.get(requestId);
    if (!proposal) {
      if (card?.status === 'pending') this.setCard(card, { status: 'expired' });
      throw new StudioMateError('NOT_FOUND', 'That proposal expired or was revoked');
    }
    const { executor } = this.requireConnection();
    this.proposals.approve(requestId);
    if (card) this.setCard(card, { status: 'executing' });
    const result = await executor.execute(proposal.operation, proposal.input);
    this.proposals.remove(requestId); // whatever happened, it cannot be applied again
    this.history.add({
      origin: 'manual',
      target: this.kind(),
      operation: proposal.operation,
      outcome: result.ok ? 'approved' : result.error.code,
    });
    if (!result.ok) {
      const reconciled = await this.reconcile(proposal.operation, proposal.input, result);
      if (card) {
        this.setCard(card, {
          status: statusOfFailure(
            result.error.code,
            'reconciled' in reconciled ? reconciled.reconciled : undefined,
          ),
          error: result.error,
        });
      }
      return reconciled;
    }
    const verified = await this.verify(proposal.operation, proposal.input, result);
    if (card) this.setCard(card, { status: 'applied', verified });
    return { ...result, verified };
  }

  reject(requestId: string): void {
    const proposal = this.proposals.get(requestId);
    this.proposals.remove(requestId);
    const card = this.cards.get(requestId);
    if (card?.status === 'pending') this.setCard(card, { status: 'rejected' });
    if (proposal) {
      this.history.add({
        origin: 'manual',
        target: this.kind(),
        operation: proposal.operation,
        outcome: 'rejected',
      });
    }
  }

  // --- Plans ---

  async proposePlan(goal: string, steps: PlanStepInput[], origin: Origin, client?: string) {
    const plan = await buildPlan(goal, steps, this.planContext(origin), client ?? origin);
    this.plans.set(plan.id, plan);
    this.trimPlans();
    this.history.add({ origin, target: this.kind(), operation: 'plan', outcome: 'proposed' });
    if (origin === 'external')
      this.events.emit('external', { client: client ?? 'MCP', operation: 'plan' });
    this.events.emit('plans');
    return plan;
  }

  listPlans(): Plan[] {
    return [...this.plans.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  getPlan(id: string): Plan {
    const plan = this.plans.get(id);
    if (!plan) throw new StudioMateError('NOT_FOUND', 'That plan no longer exists');
    return plan;
  }

  async editPlan(
    id: string,
    edit: { stepId: string; args?: Record<string, unknown>; excluded?: boolean },
  ) {
    const current = this.getPlan(id);
    const plan = await editPlan(current, edit, this.planContext(originOf(current)));
    this.plans.set(id, plan);
    this.events.emit('plans');
    return plan;
  }

  /** Re-reads Live: the plan's checks reflect the set as it is now. */
  async refreshPlan(id: string) {
    const current = this.getPlan(id);
    if (current.status !== 'draft') return current;
    const plan = await validatePlan(current, this.planContext(originOf(current)));
    this.plans.set(id, plan);
    this.events.emit('plans');
    return plan;
  }

  /**
   * One approval for the exact version the person reviewed (its fingerprint). The plan is
   * checked again against Live first; any difference cancels the approval.
   */
  async approvePlan(id: string, fingerprint: string) {
    const current = this.getPlan(id);
    if (current.status !== 'draft') {
      throw new StudioMateError('CONFLICT', 'This plan is not waiting for approval');
    }
    const plan = await validatePlan(current, this.planContext(originOf(current)));
    this.plans.set(id, plan);
    if (plan.fingerprint !== fingerprint) {
      throw new StudioMateError(
        'CONFLICT',
        'The plan changed since you reviewed it: review it again',
      );
    }
    if (!plan.ready)
      throw new StudioMateError('CONFLICT', 'Some steps cannot run: review the plan');

    this.history.add({
      origin: 'manual',
      target: this.kind(),
      operation: 'plan',
      outcome: 'approved',
    });
    const { executor } = this.requireConnection();
    const started: Plan = { ...plan, status: 'running' };
    this.plans.set(id, started);
    this.events.emit('plans');
    const finished = await runPlan(
      started,
      {
        apply: async (operation, input) => {
          const result = await executor.execute(
            operation,
            { ...input, requestId: randomUUID() },
            undefined,
            // Covered by this approval: "block" rules and the write lock still stop it.
            { origin: 'app', preApproved: true },
          );
          this.history.add({
            origin: 'manual',
            target: this.kind(),
            operation,
            outcome: result.ok ? 'ok' : result.error.code,
          });
          return result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error };
        },
      },
      (progress) => {
        this.plans.set(id, progress);
        this.events.emit('plans');
      },
    );
    this.plans.set(id, finished);
    this.history.add({
      origin: 'system',
      target: this.kind(),
      operation: 'plan',
      outcome: finished.status,
    });
    this.events.emit('plans');
    return finished;
  }

  cancelPlan(id: string): void {
    const plan = this.getPlan(id);
    if (plan.status === 'running') {
      throw new StudioMateError('CONFLICT', 'The plan is running: use the write lock to stop it');
    }
    if (plan.status === 'draft') this.plans.set(id, { ...plan, status: 'cancelled' });
    this.events.emit('plans');
  }

  /** What an external client may know about its own request: its state, never its data. */
  requestStatus(id: string) {
    const card = this.listProposals().find((entry) => entry.requestId === id);
    if (card) return { kind: 'change', status: card.status, verified: card.verified ?? null };
    const plan = this.plans.get(id);
    if (plan) {
      return {
        kind: 'plan',
        status: plan.status,
        steps: plan.steps.map(({ id: step, status }) => ({ id: step, status })),
      };
    }
    throw new StudioMateError('NOT_FOUND', 'Unknown or expired request');
  }

  getHistory(): HistoryEntry[] {
    return this.history.list();
  }

  // --- Internals ---

  private planContext(origin: Origin) {
    const { adapter } = this.requireConnection();
    return {
      adapter,
      policy: this.effectivePolicy(),
      signal: AbortSignal.timeout(15_000),
      origin: origin === 'external' ? ('external' as const) : ('app' as const),
    };
  }

  private effectivePolicy(): Policy {
    return { ...this.policy, grants: this.activeGrants() };
  }

  private activeGrants(): Grant[] {
    const now = this.now();
    this.grants = this.grants.filter((grant) => grant.expiresAt === null || grant.expiresAt > now);
    return this.grants;
  }

  private async identity(): Promise<string | null> {
    return this.connection ? this.connection.adapter.identity(timeout()).catch(() => null) : null;
  }

  private track(requestId: string, origin: string): void {
    const proposal = this.proposals.get(requestId);
    if (!proposal) return;
    this.cards.set(requestId, {
      requestId,
      operation: proposal.operation,
      origin,
      preview: proposal.preview,
      input: Object.fromEntries(
        Object.entries(proposal.input).filter(([key]) => key !== 'requestId'),
      ),
      createdAt: proposal.createdAt,
      expiresAt: proposal.expiresAt,
      status: 'pending',
    });
    const excess = [...this.cards.keys()].slice(0, Math.max(0, this.cards.size - KEPT_CARDS));
    for (const key of excess) this.cards.delete(key);
    this.events.emit('proposals');
  }

  private setCard(card: ProposalCard, change: Partial<ProposalCard>): void {
    Object.assign(card, change);
    this.events.emit('proposals');
  }

  private trimPlans(): void {
    for (const plan of this.listPlans().slice(KEPT_PLANS)) {
      if (plan.status !== 'running') this.plans.delete(plan.id);
    }
  }

  /** Reads the result back: the adapter's answer alone is not proof. */
  private async verify(operation: string, input: Record<string, unknown>, result: OperationResult) {
    if (!result.ok) return false;
    const { adapter } = this.requireConnection();
    return verifyResult(operation, input, result.data, adapter, timeout()).catch(() => false);
  }

  /** After an uncertain outcome, find out instead of retrying blindly. */
  private async reconcile(
    operation: string,
    input: Record<string, unknown>,
    result: OperationResult,
  ) {
    if (result.ok || !['OUTCOME_UNKNOWN', 'TIMEOUT', 'DISCONNECTED'].includes(result.error.code)) {
      return result;
    }
    const adapter = this.connection?.adapter;
    const applied = await adapter
      ?.wasApplied?.(String(input.requestId), timeout())
      .catch(() => null);
    this.history.add({
      origin: 'system',
      target: this.kind(),
      operation,
      outcome:
        applied === true ? 'applied-unconfirmed' : applied === false ? 'not-applied' : 'unknown',
    });
    return { ...result, reconciled: applied ?? null };
  }

  private revokeAll(origin: Origin): void {
    for (const proposal of this.proposals.list()) {
      this.history.add({
        origin,
        target: this.kind(),
        operation: proposal.operation,
        outcome: 'revoked',
      });
      const card = this.cards.get(proposal.requestId);
      if (card) card.status = 'revoked';
    }
    this.proposals.clear();
    this.grants = [];
    for (const [id, plan] of this.plans) {
      if (plan.status === 'draft') this.plans.set(id, { ...plan, status: 'cancelled' });
    }
    this.events.emit('proposals');
    this.events.emit('plans');
    this.events.emit('policy');
  }

  private updatePolicy(policy: Policy): void {
    this.policy = policy;
    this.policyStore.save(policy);
    this.events.emit('policy');
  }

  private kind(): 'simulator' | 'live' {
    return this.connection?.adapter.info.kind ?? 'simulator';
  }

  private requireConnection(): Connection {
    if (!this.connection) {
      throw new StudioMateError('DISCONNECTED', 'Choose Ableton Live or the simulator first');
    }
    return this.connection;
  }

  private requireLive(): AbletonLiveAdapter {
    const live = this.requireConnection().live;
    if (!live) throw new StudioMateError('UNSUPPORTED', 'Pairing only applies to Ableton Live');
    return live;
  }
}

const originOf = (plan: Plan): Origin =>
  plan.origin === 'assistant' || plan.origin === 'manual' || plan.origin === 'system'
    ? plan.origin
    : plan.origin === 'app'
      ? 'manual'
      : 'external';

function statusOfFailure(code: string, reconciled: boolean | null | undefined): CardStatus {
  if (code === 'CONFLICT') return 'conflict';
  if (['OUTCOME_UNKNOWN', 'TIMEOUT', 'DISCONNECTED'].includes(code)) {
    return reconciled === true ? 'applied' : reconciled === false ? 'failed' : 'unknown';
  }
  return 'failed';
}

function messageOf(error: unknown): string {
  return error instanceof StudioMateError ? error.message : 'Unexpected error';
}
