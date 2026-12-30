import {
  parameterValue,
  SoundMemory,
  stepsToSide,
  type ParameterChange,
  type Side,
  type SoundEntry,
} from './sound-memory.js';
import { APP_ONLY_OPERATIONS } from '@studiomate/contracts';
import { randomUUID } from 'node:crypto';
import { AbletonLiveAdapter, stateDir, type LiveSessionInfo } from '@studiomate/ableton';
import {
  CATEGORIES,
  OPERATIONS,
  StudioMateError,
  isOperationAvailable,
  type AbletonAdapter,
  type AdapterCapabilities,
  type OperationName,
} from '@studiomate/contracts';
import {
  allowedRules,
  buildPlan,
  canGrant,
  categoryOf,
  runWorkflow,
  decide,
  editPlan,
  Executor,
  isLocked,
  isWriteOperation,
  LIVE_AUTO_ELIGIBLE,
  MemoryProposalStore,
  planReview,
  presetPolicy,
  remainingSteps,
  runPlan,
  validatePlan,
  WRITE_OPERATIONS,
  type ChangePreview,
  type Grant,
  type LockedTrack,
  type OperationResult,
  type Plan,
  type PlanBlocker,
  type PlanStepInput,
  type Policy,
  type Profile,
  type Rule,
  type WriteOperation,
  type WorkflowResult,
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

/** One word for what StudioMate can do with Live right now. */
export type LinkState =
  | 'none' // nothing chosen yet
  | 'disconnected' // Live (or the simulator) does not answer
  | 'read-only' // the installed script cannot write (installed read-only, or too old)
  | 'needs-pairing' // writing is installed but this app is not paired with this Live session
  | 'ready' // changes can be proposed and applied
  | 'locked'; // the person switched writing off

/** Why a pairing that existed stopped working, when the app saw it happen. */
export type PairingLoss = 'set-changed' | 'live-restarted' | 'live-forgot' | 'locked';

interface ConnectedStatus {
  target: Target;
  connected: boolean;
  simulated: boolean;
  edition: AdapterCapabilities['edition'];
  liveVersion: string | null;
  canWrite: boolean;
  paired: boolean;
  writes: 'locked' | 'read-only' | 'autonomy' | 'ask';
  link: LinkState;
  pairingLost: PairingLoss | null;
  readOnlyReason: 'script-read-only' | 'script-outdated' | null;
  error: null;
  busy: LiveBusy | null;
}

const APPROVAL_HINT =
  'Nothing was changed. The change waits for the user to accept it in StudioMate Desktop.';
const timeout = () => AbortSignal.timeout(5_000);
const KEPT_CARDS = 40;
const KEPT_PLANS = 10;
/** Longer without Live than this, and a new session means Live restarted, not a new set. */
const RESTART_MS = 8_000;

interface LiveSeen {
  sessionId: string | null;
  setId: string | null;
  /** When Live stopped answering, while it is away. */
  unreachableSince: number | null;
}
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
  private readonly sound = new SoundMemory();
  private grants: Grant[] = [];
  private policy: Policy;
  private connection: Connection | null = null;
  private readonly now: () => number;
  /** The last Live session seen, to notice another set, a reload or a restart. */
  private seen: LiveSeen = { sessionId: null, setId: null, unreachableSince: null };
  private pairingLost: PairingLoss | null = null;
  /** The last status read from Live, shown while Live is busy with a long change. */
  private lastStatus: ConnectedStatus | null = null;
  /** Plans waiting for approval must be checked against the new set before anything else. */
  private draftsToReview = false;
  private reviewing: Promise<void> | null = null;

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
      now: this.now,
    });
    this.connection = { target, adapter, live, executor };
    return this.status();
  }

  async disconnect(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    this.seen = { sessionId: null, setId: null, unreachableSince: null };
    this.sound.clear(); // A/B values belong to the set that was connected
    this.pairingLost = null;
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
        link: 'none' as LinkState,
        pairingLost: null,
        readOnlyReason: null,
      };
    }
    // While Live loads an instrument its main thread does nothing else: show that, do not ask.
    const busy = busyOf(connection.live);
    if (busy && this.lastStatus) return { ...this.lastStatus, busy };
    try {
      const capabilities = await connection.adapter.getCapabilities(timeout());
      const info = connection.live ? await this.refreshLive() : null;
      const paired = info?.paired ?? false;
      return (this.lastStatus = {
        target: connection.target,
        connected: capabilities.connected,
        simulated: connection.adapter.info.kind === 'simulator',
        edition: capabilities.edition,
        liveVersion: capabilities.liveVersion,
        canWrite: capabilities.canWrite,
        // What Live confirms now, never what this process remembers.
        paired,
        writes: this.writeState(capabilities.canWrite),
        link: this.linkState(capabilities.connected, info),
        pairingLost: paired ? null : this.pairingLost,
        readOnlyReason: readOnlyReason(info),
        error: null,
        busy: null,
      });
    } catch (error) {
      this.lastStatus = null;
      this.markUnreachable();
      return {
        target: connection.target,
        connected: false,
        simulated: connection.adapter.info.kind === 'simulator',
        writes: 'none' as const,
        link: 'disconnected' as LinkState,
        pairingLost: this.pairingLost,
        readOnlyReason: null,
        error: messageOf(error),
        busy: null,
      };
    }
  }

  private linkState(connected: boolean, info: LiveSessionInfo | null): LinkState {
    if (!connected) return 'disconnected';
    if (this.policy.writesLocked) return 'locked';
    if (!info) return 'ready'; // the simulator needs no pairing
    if (!info.writesInstalled || !info.scriptUpToDate) return 'read-only';
    return info.paired ? 'ready' : 'needs-pairing';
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
    const signal = await this.readSignal();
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

  /** Whether Live is playing now; false when unknown (not connected, busy). Reads only. */
  async isPlaying(): Promise<boolean> {
    const connection = this.connection;
    if (!connection || busyOf(connection.live)) return false;
    try {
      return (await connection.adapter.getTransport(AbortSignal.timeout(2_000))).isPlaying;
    } catch {
      return false; // unknown: the caller decides as if stopped
    }
  }

  async trackDetails(trackId: string) {
    const { adapter } = this.requireConnection();
    const track = await adapter.getTrack(trackId, await this.readSignal());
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
    this.pairingLost = null;
    await this.syncLive();
    // Plans waiting for approval are checked again: the pairing is part of what they rely on.
    await this.reviewDrafts(false);
    this.events.emit('connection');
  }

  // --- Live's life cycle: another set, a reload, a restart, a lost pairing ---

  /** Reads Live's session and, if it changed, invalidates what belonged to the old one. */
  private async refreshLive(): Promise<LiveSessionInfo | null> {
    const info = await this.syncLive();
    if (this.draftsToReview) {
      // One review at a time: a second one would compare against the already reviewed plan.
      this.reviewing ??= this.reviewDrafts(true)
        .then(() => {
          this.draftsToReview = false;
        })
        .finally(() => {
          this.reviewing = null;
        });
      await this.reviewing;
    }
    return info;
  }

  private async syncLive(): Promise<LiveSessionInfo | null> {
    const live = this.connection?.live;
    if (!live) return null;
    let info: LiveSessionInfo;
    try {
      info = await live.sessionInfo(timeout());
    } catch (error) {
      this.markUnreachable();
      throw error;
    }
    const { sessionId, setId, unreachableSince } = this.seen;
    const changed = sessionId !== null && (sessionId !== info.sessionId || setId !== info.setId);
    if (changed) {
      // Opening a set drops the connection for about a second; a restart takes much longer.
      const away = unreachableSince === null ? 0 : this.now() - unreachableSince;
      // A script that keeps its trust across sets only loses it when Live restarts (or the
      // script stayed off): a lost key then means a restart, however quick it was.
      const restarted = away > RESTART_MS || (info.keepsTrustAcrossSets && !info.sameKeyNewSession);
      this.liveSessionChanged(live, info, restarted ? 'live-restarted' : 'set-changed');
    } else if (live.isPaired && !info.paired) {
      // Same session, but Live no longer holds this key (locked from Live or another app).
      live.forgetPairing();
      this.pairingLost = 'live-forgot';
      this.events.emit('connection');
    }
    this.seen = { sessionId: info.sessionId, setId: info.setId, unreachableSince: null };
    return info.sameKeyNewSession ? { ...info, paired: true, sameKeyNewSession: false } : info;
  }

  /** A query's time starts once Live is free: waiting for a long change is not a failure. */
  private async readSignal(): Promise<AbortSignal> {
    await this.connection?.live?.whenIdle();
    return timeout();
  }

  private markUnreachable(): void {
    if (this.seen.sessionId !== null) this.seen.unreachableSince ??= this.now();
  }

  /**
   * Another set, a script reload or a restart. Approvals, grants and proposals belonged to the
   * old set: they go. Plans waiting for approval stay, to be checked against the new set and
   * approved again; nothing old ever runs on the new set.
   */
  private liveSessionChanged(
    live: AbletonLiveAdapter,
    info: LiveSessionInfo,
    reason: 'set-changed' | 'live-restarted',
  ): void {
    if (info.sameKeyNewSession) {
      live.rebindSession(info.sessionId); // Live kept its trust in this app (see PAIRING_RESEARCH)
    } else if (live.isPaired) {
      live.forgetPairing();
      this.pairingLost = reason;
    }
    this.revokeBound();
    this.draftsToReview = true;
    this.history.add({ origin: 'system', target: 'live', operation: 'session', outcome: reason });
    this.events.emit('connection');
  }

  /** Each plan waiting for approval, checked against the set as it is now. */
  private async reviewDrafts(sessionChanged: boolean): Promise<void> {
    for (const plan of this.listPlans()) {
      if (plan.status !== 'draft') continue;
      const next = await validatePlan(plan, await this.planContext(originOf(plan)));
      const review = sessionChanged ? planReview(plan, next) : plan.review;
      this.plans.set(plan.id, { ...next, review });
    }
    this.events.emit('plans');
  }

  /** What stops any change right now, before a step is even looked at. */
  private async blocker(): Promise<PlanBlocker | null> {
    if (this.policy.writesLocked) return { code: 'WRITES_LOCKED', reason: null };
    if (!this.connection?.live) return null;
    const info = await this.syncLive().catch((error: unknown) => {
      if (error instanceof StudioMateError) return null; // Live does not answer
      throw error;
    });
    if (!info) return { code: 'DISCONNECTED', reason: null };
    if (!info.writesInstalled) return { code: 'READ_ONLY', reason: 'script-read-only' };
    if (!info.scriptUpToDate) return { code: 'READ_ONLY', reason: 'script-outdated' };
    if (!info.paired) return { code: 'NOT_PAIRED', reason: this.pairingLost ?? 'never' };
    return null;
  }

  // --- Policy and temporary authorizations: only the interface calls these ---

  /** External clients seen since the app started: name, when, what they last asked for. */
  private readonly externalClients = new Map<string, { lastAt: number; kind: string }>();

  noteExternalClient(client: string, kind: string): void {
    this.externalClients.set(client, { lastAt: Date.now(), kind });
  }

  recentExternalClients(): { client: string; lastAt: number; kind: string }[] {
    return [...this.externalClients.entries()]
      .map(([client, seen]) => ({ client, ...seen }))
      .sort((a, b) => b.lastAt - a.lastAt);
  }

  /** Whether the connected adapter runs this operation (0.4 ones need Remote Script 0.4). */
  async supports(operation: OperationName): Promise<boolean> {
    const connection = this.connection;
    if (!connection) return false;
    const { changes } = await connection.adapter.getCapabilities(AbortSignal.timeout(2_000));
    return isOperationAvailable(operation, changes);
  }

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
    if (live?.isPaired) this.pairingLost = 'locked';
    if (live) await live.lockWrites(timeout()).catch(reportUnconfirmedLock);
    this.history.add({ origin: 'manual', target: this.kind(), operation: 'lock', outcome: 'ok' });
    return this.getPolicy();
  }

  /**
   * The person pressed «Parar todo» in the app: that press is the approval. Stops every clip and
   * the transport (Remote Script 0.4) or, with an older script, the transport, which also stops
   * the clips. The write lock and "block" rules still apply.
   */
  async emergencyStop() {
    const { executor } = this.requireConnection();
    const operation = (await this.supports('stop_all_clips')) ? 'stop_all_clips' : 'stop_playback';
    const result = await executor.execute(operation, { requestId: randomUUID() }, undefined, {
      origin: 'app',
      preApproved: true,
    });
    this.history.add({
      origin: 'manual',
      target: this.kind(),
      operation,
      outcome: result.ok ? 'ok' : result.error.code,
    });
    if (!result.ok) throw new StudioMateError(result.error.code, result.error.message);
    return { stopped: true, operation };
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
    const { executor, live } = this.requireConnection();
    const isWrite = isWriteOperation(operation);
    if (isWrite)
      await this.refreshLive(); // a change never goes to a set the app has not seen
    else await live?.whenIdle(); // a read waits for a long change instead of timing out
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
    // Marked before any wait, so a double click never applies twice.
    if (card) this.setCard(card, { status: 'executing' });
    await this.refreshLive();
    // Another set revokes what was proposed for the old one.
    if (!this.proposals.get(requestId)) {
      if (card) this.setCard(card, { status: 'revoked' });
      throw new StudioMateError('SESSION_CHANGED', 'Live opened another set: propose it again');
    }
    this.proposals.approve(requestId);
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

  /**
   * A declared workflow, computed from what Live holds now: reads only. A plan workflow gives
   * steps to propose like any other plan; a read workflow gives its answer.
   */
  async workflow(name: string, args: unknown): Promise<WorkflowResult> {
    const { adapter, live } = this.requireConnection();
    await live?.whenIdle();
    return runWorkflow(name, args, adapter, AbortSignal.timeout(20_000));
  }

  /** Sounds StudioMate changed in this Live session, with their A (before) and B (after). */
  soundEntries(): SoundEntry[] {
    return this.sound.list();
  }

  /**
   * Takes one remembered change to A or B. The press in the app is the approval, as with
   * «Parar todo»; permissions and the write lock still apply. A parameter the person moved
   * since is left as it is and reported.
   */
  async soundSwitch(entryId: string, side: Side) {
    const entry = this.sound.get(entryId);
    if (!entry) throw new StudioMateError('NOT_FOUND', 'That sound change is no longer remembered');
    const { adapter } = this.requireConnection();
    const now = new Map<ParameterChange, number | null>();
    for (const change of entry.changes) now.set(change, await this.parameterNow(adapter, change));
    const { steps, kept, already } = stepsToSide(entry, side, (change) => now.get(change) ?? null);
    if (steps.length === 0) {
      if (kept.length === 0) this.sound.setSide(entryId, side);
      return { side, applied: 0, kept, already };
    }
    const goal = `${side === 'A' ? 'Sonido anterior' : 'Sonido nuevo'}: ${entry.goal}`.slice(
      0,
      200,
    );
    const plan = await this.proposePlan(goal, steps, 'manual', undefined, {
      kind: 'sound-ab',
      side,
      entry: entryId,
      kept,
    });
    const done = await this.approvePlan(plan.id, plan.fingerprint);
    if (done.status === 'done' && kept.length === 0) this.sound.setSide(entryId, side);
    return { side, applied: steps.length, kept, already, status: done.status };
  }

  /** A parameter's value now; null (said in the log) when Live cannot answer it. */
  private async parameterNow(
    adapter: AbletonAdapter,
    change: ParameterTarget,
  ): Promise<number | null> {
    try {
      return await parameterValue(
        adapter,
        change.trackId,
        change.deviceIndex,
        change.parameterIndex,
        AbortSignal.timeout(5_000),
      );
    } catch (error) {
      console.error(
        '[studiomate] parameter not readable for A/B:',
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  }

  /** Reads Live for one of the app's own features (the importer). Callers only read. */
  async readLive<T>(
    read: (adapter: AbletonAdapter, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const { adapter, live } = this.requireConnection();
    await live?.whenIdle();
    return read(adapter, AbortSignal.timeout(20_000));
  }

  /** For external clients: the plan is proposed here and waits for the person, as always. */
  async proposeWorkflow(name: string, args: unknown, origin: Origin, client?: string) {
    const outcome = await this.workflow(name, args);
    if (outcome.kind === 'read') return { kind: 'read' as const, result: outcome.result };
    const { goal, steps, facts } = outcome.plan;
    const plan = await this.proposePlan(goal, steps, origin, client, facts);
    return { kind: 'plan' as const, plan, facts };
  }

  async proposePlan(
    goal: string,
    steps: PlanStepInput[],
    origin: Origin,
    client?: string,
    facts?: Record<string, unknown>,
    /** Only StudioMate's own importer plans longer than an assistant may. */
    maxSteps?: number,
  ) {
    const fromApp = origin === 'manual' || origin === 'system';
    if (
      !fromApp &&
      steps.some((step) => (APP_ONLY_OPERATIONS as readonly string[]).includes(step.operation))
    ) {
      throw new StudioMateError(
        'PERMISSION_DENIED',
        'Imports are only prepared by StudioMate Desktop itself',
      );
    }
    await this.refreshLive();
    const built = await buildPlan(
      goal,
      steps,
      await this.planContext(origin),
      client ?? origin,
      fromApp ? maxSteps : undefined,
    );
    const plan: Plan = facts ? { ...built, facts } : built;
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
    const plan = await editPlan(current, edit, await this.planContext(originOf(current)));
    this.plans.set(id, { ...plan, review: current.review });
    this.events.emit('plans');
    return plan;
  }

  /** Re-reads Live: the plan's checks reflect the set as it is now. */
  async refreshPlan(id: string) {
    await this.refreshLive();
    const current = this.getPlan(id);
    if (current.status !== 'draft') return current;
    const plan = await validatePlan(current, await this.planContext(originOf(current)));
    this.plans.set(id, { ...plan, review: current.review });
    this.events.emit('plans');
    return this.getPlan(id);
  }

  /**
   * One approval for the exact version the person reviewed (its fingerprint). The plan is
   * checked again against Live first; any difference cancels the approval. Nothing runs if
   * something outside the steps stops it (pairing, lock) or Live is now another session.
   */
  async approvePlan(id: string, fingerprint: string) {
    const reviewed = this.getPlan(id);
    if (reviewed.status !== 'draft') {
      throw new StudioMateError('CONFLICT', 'This plan is not waiting for approval');
    }
    await this.refreshLive();
    const current = this.getPlan(id);
    const plan = await validatePlan(current, await this.planContext(originOf(current)));
    this.plans.set(id, { ...plan, review: current.review });
    this.events.emit('plans');
    if (plan.blocker) throw blockerError(plan.blocker);
    if (reviewed.identity !== plan.identity) {
      if (!current.review) this.plans.set(id, { ...plan, review: planReview(reviewed, plan) });
      throw new StudioMateError(
        'SESSION_CHANGED',
        'Live changed since you reviewed it: review it again',
      );
    }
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
    const { executor, adapter } = this.requireConnection();
    // Parameter changes are remembered (before and after) so the person can go back: A/B.
    const remember = plan.facts?.kind !== 'sound-ab';
    const changes: ParameterChange[] = [];
    const started: Plan = { ...plan, status: 'running' };
    this.plans.set(id, started);
    this.events.emit('plans');
    const finished = await runPlan(
      started,
      {
        apply: async (operation, input) => {
          const requestId = randomUUID();
          const parameter =
            remember && operation === 'set_device_parameter' ? parameterOf(input) : null;
          const before = parameter ? await this.parameterNow(adapter, parameter) : null;
          const result = await executor.execute(
            operation,
            { ...input, requestId },
            undefined,
            // Covered by this approval: "block" rules and the write lock still stop it.
            {
              origin: 'app',
              preApproved: true,
              // Only StudioMate's importer writes these facts.
              approvedImport: plan.facts?.kind === 'synthmate-import',
            },
          );
          this.history.add({
            origin: 'manual',
            target: this.kind(),
            operation,
            outcome: result.ok ? 'ok' : result.error.code,
          });
          if (result.ok && parameter && before !== null) {
            const after = await this.parameterNow(adapter, parameter);
            if (after !== null) changes.push({ ...parameter, before, after });
          }
          if (result.ok) return { ok: true, data: result.data };
          // No answer is not "not applied": ask Live before anyone repeats it.
          const checked = await this.reconcile(operation, { ...input, requestId }, result);
          return {
            ok: false,
            error: result.error,
            reconciled: 'reconciled' in checked ? checked.reconciled : undefined,
          };
        },
      },
      (progress) => {
        this.plans.set(id, progress);
        this.events.emit('plans');
      },
    );
    this.plans.set(id, finished);
    if (changes.length > 0) {
      this.sound.record({ planId: id, goal: plan.goal, at: Date.now(), changes });
    }
    this.history.add({
      origin: 'system',
      target: this.kind(),
      operation: 'plan',
      outcome: finished.status,
    });
    this.events.emit('plans');
    return finished;
  }

  /**
   * After a plan stopped part way: checks in the set which steps really happened and proposes
   * the rest as a new plan, to be approved again. Nothing runs here.
   */
  async resumePlan(id: string) {
    const previous = this.getPlan(id);
    if (previous.status !== 'partial' && previous.status !== 'failed') {
      throw new StudioMateError('CONFLICT', 'Only a plan that stopped can continue');
    }
    await this.refreshLive();
    const { adapter } = this.requireConnection();
    const confirmed = new Set<string>();
    const repeated: string[] = [];
    for (const step of previous.steps) {
      if (step.status === 'failed' && step.reconciled === true) {
        confirmed.add(step.id); // Live applied it even though the answer was lost
        continue;
      }
      if (step.status === 'failed' && step.reconciled === null) {
        throw new StudioMateError(
          'CONFLICT',
          `Live could not tell whether "${step.operation}" was applied: check the set before continuing`,
        );
      }
      if (step.status !== 'done') continue;
      const input = step.applied ?? step.args;
      const found = await verifyResult(step.operation, input, step.result, adapter, timeout())
        // Unreadable now (another set, deleted): treated as not done, so it is planned again.
        .catch(() => false);
      if (found) confirmed.add(step.id);
      else repeated.push(step.id);
    }
    const steps = remainingSteps(previous, confirmed);
    if (steps.length === 0) {
      throw new StudioMateError('CONFLICT', 'Everything in this plan is already in the set');
    }
    const origin = originOf(previous);
    const built = await buildPlan(
      previous.goal,
      steps,
      await this.planContext(origin),
      previous.origin,
    );
    const plan: Plan = {
      ...built,
      facts: previous.facts,
      resumedFrom: { planId: previous.id, confirmed: [...confirmed], repeated },
    };
    this.plans.set(plan.id, plan);
    this.trimPlans();
    this.history.add({
      origin: 'manual',
      target: this.kind(),
      operation: 'plan',
      outcome: 'proposed',
    });
    this.events.emit('plans');
    return plan;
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

  private async planContext(origin: Origin) {
    const { adapter } = this.requireConnection();
    return {
      adapter,
      policy: this.effectivePolicy(),
      signal: AbortSignal.timeout(15_000),
      origin: origin === 'external' ? ('external' as const) : ('app' as const),
      blocker: await this.blocker(),
      identity: await this.identity(),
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

  /** What was bound to the old set: proposals and grants. Plans are checked again instead. */
  private revokeBound(): void {
    for (const proposal of this.proposals.list()) {
      this.history.add({
        origin: 'system',
        target: this.kind(),
        operation: proposal.operation,
        outcome: 'revoked',
      });
      const card = this.cards.get(proposal.requestId);
      if (card) {
        card.status = 'revoked';
        card.error = { code: 'SESSION_CHANGED', message: 'Live opened another set' };
      }
    }
    this.proposals.clear();
    this.grants = [];
    this.events.emit('proposals');
    this.events.emit('policy');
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

/** Plain text for clients that only read messages; the app uses the code. */
const BLOCKER_TEXT: Record<PlanBlocker['code'], string> = {
  NOT_PAIRED: 'StudioMate Desktop is not paired with this Live session',
  WRITES_LOCKED: 'Writing is locked',
  DISCONNECTED: 'Live does not answer',
  READ_ONLY: 'The installed Remote Script can only read',
};

function blockerError({ code }: PlanBlocker): StudioMateError {
  return new StudioMateError(code === 'READ_ONLY' ? 'UNSUPPORTED' : code, BLOCKER_TEXT[code]);
}

function readOnlyReason(info: LiveSessionInfo | null) {
  if (!info) return null;
  if (!info.writesInstalled) return 'script-read-only' as const;
  if (!info.scriptUpToDate) return 'script-outdated' as const;
  return null;
}

/** What Live is busy with, for the header: the kind of long change and since when. */
export interface LiveBusy {
  kind: 'instrument' | 'device';
  since: number;
}

function busyOf(live: AbletonLiveAdapter | null): LiveBusy | null {
  const busy = live?.busyWith;
  if (!busy) return null;
  return { kind: busy.label.includes('instrument') ? 'instrument' : 'device', since: busy.since };
}

function messageOf(error: unknown): string {
  return error instanceof StudioMateError ? error.message : 'Unexpected error';
}

type ParameterTarget = Pick<ParameterChange, 'trackId' | 'deviceIndex' | 'parameterIndex'>;

/** The parameter a set_device_parameter step changes. */
function parameterOf(input: Record<string, unknown>): (ParameterTarget & { name: string }) | null {
  const { trackId, deviceIndex, parameterIndex, parameterName } = input;
  if (
    typeof trackId !== 'string' ||
    typeof deviceIndex !== 'number' ||
    typeof parameterIndex !== 'number'
  )
    return null;
  return {
    trackId,
    deviceIndex,
    parameterIndex,
    name: typeof parameterName === 'string' ? parameterName : `#${String(parameterIndex)}`,
  };
}
