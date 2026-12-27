import { randomUUID } from 'node:crypto';
import {
  AbletonLiveAdapter,
  destinationOf,
  findUserLibrary,
  inspectInstall,
  install,
  installedWithWrites,
  restoreLatestBackup,
  stateDir,
  uninstall,
  type InstallTarget,
} from '@studiomate/ableton';
import { OPERATIONS, StudioMateError, type AbletonAdapter } from '@studiomate/contracts';
import {
  decide,
  Executor,
  FUTURE_OPERATIONS,
  isLocked,
  MemoryProposalStore,
  presetPolicy,
  previewChange,
  WRITE_OPERATIONS,
  type LockedTrack,
  type OperationResult,
  type Policy,
  type Profile,
  type Rule,
  type WriteOperation,
} from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { History, type HistoryEntry } from './history.js';
import { PolicyStore } from './policy-store.js';

export type Target = 'simulator' | 'ableton';
export type Origin = HistoryEntry['origin'];

const APPROVAL_HINT =
  'Nothing was changed. The change waits for the user to accept it in StudioMate Desktop.';
const timeout = () => AbortSignal.timeout(5_000);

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
}

/**
 * Everything StudioMate Desktop does goes through here: one adapter chosen explicitly,
 * one policy, proposals kept in memory, and the Executor from the core for every call.
 * The interface and the assistant are clients of this class; neither can approve by itself
 * except through `approve`, which only the interface exposes.
 */
export class StudioSession {
  private readonly directory: string;
  private readonly policyStore: PolicyStore;
  private readonly history: History;
  private readonly proposals = new MemoryProposalStore();
  private policy: Policy;
  private connection: Connection | null = null;
  private lastError: string | null = null;

  constructor(private readonly options: SessionOptions = {}) {
    this.directory = options.directory ?? stateDir();
    this.policyStore = new PolicyStore(this.directory);
    this.history = new History(this.directory);
    // The kill switch never survives a restart switched off by accident: it is kept as saved.
    this.policy = this.policyStore.load();
  }

  // --- Connection: explicit, never a silent fallback to the simulator ---

  async connect(target: Target): Promise<ReturnType<StudioSession['status']>> {
    await this.disconnect();
    const live = target === 'ableton' ? new AbletonLiveAdapter(this.directory) : null;
    const adapter: AbletonAdapter =
      live ?? this.options.simulator?.() ?? new SimulatedAbletonAdapter();
    const executor = new Executor({
      adapter,
      policy: () => this.policy,
      proposals: this.proposals,
      allowLiveWrites: live !== null,
      singlePendingProposal: true,
      approvalHint: APPROVAL_HINT,
    });
    this.connection = { target, adapter, live, executor };
    return this.status();
  }

  async disconnect(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    this.revokeProposals('system');
    if (connection?.live) {
      await connection.live.lockWrites(timeout()).catch(() => undefined); // Live may be closed
      connection.live.close();
    }
  }

  async status() {
    const connection = this.connection;
    if (!connection) return { target: null, connected: false, simulated: false, error: null };
    try {
      const capabilities = await connection.adapter.getCapabilities(timeout());
      this.lastError = null;
      return {
        target: connection.target,
        connected: capabilities.connected,
        simulated: connection.adapter.info.kind === 'simulator',
        edition: capabilities.edition,
        liveVersion: capabilities.liveVersion,
        canWrite: capabilities.canWrite,
        paired: connection.live?.isPaired ?? false,
        error: null,
      };
    } catch (error) {
      this.lastError = messageOf(error);
      return {
        target: connection.target,
        connected: false,
        simulated: connection.adapter.info.kind === 'simulator',
        error: this.lastError,
      };
    }
  }

  /** What the Studio view shows. */
  async studio() {
    const { adapter } = this.requireConnection();
    const signal = timeout();
    const [transport, liveSet, page] = await Promise.all([
      adapter.getTransport(signal),
      adapter.getLiveSet(signal),
      adapter.listTracks(0, 50, signal),
    ]);
    return {
      transport,
      liveSet,
      tracks: page.tracks.map((track) => ({ ...track, locked: this.isTrackLocked(track) })),
    };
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

  // --- Policy: only the interface calls these ---

  getPolicy() {
    return {
      policy: this.policy,
      operations: WRITE_OPERATIONS.map((operation) => ({
        operation,
        rule: this.policy.rules[operation],
        // What actually happens today on each target, after every cap.
        effective: {
          simulator: decide(this.policy, { operation, target: 'simulator' }).rule,
          live: decide(this.policy, { operation, target: 'live' }).rule,
        },
      })),
      future: FUTURE_OPERATIONS,
    };
  }

  setProfile(profile: Profile) {
    const { lockedTracks, writesLocked } = this.policy;
    this.updatePolicy({ ...presetPolicy(profile), lockedTracks, writesLocked });
    return this.getPolicy();
  }

  setRule(operation: WriteOperation, rule: Rule) {
    this.updatePolicy({
      ...this.policy,
      profile: 'custom',
      rules: { ...this.policy.rules, [operation]: rule },
    });
    return this.getPolicy();
  }

  setTrackLock(track: LockedTrack, locked: boolean) {
    const others = this.policy.lockedTracks.filter((entry) => entry.id !== track.id);
    this.updatePolicy({ ...this.policy, lockedTracks: locked ? [...others, track] : others });
    return this.getPolicy();
  }

  /** Immediate: revokes what waits, and makes Live forget the key. */
  async lockWrites() {
    this.updatePolicy({ ...this.policy, writesLocked: true });
    this.revokeProposals('manual');
    const live = this.connection?.live;
    if (live) await live.lockWrites(timeout()).catch(() => undefined);
    this.history.add({ origin: 'manual', target: this.kind(), operation: 'lock', outcome: 'ok' });
    return this.getPolicy();
  }

  unlockWrites() {
    this.updatePolicy({ ...this.policy, writesLocked: false });
    return this.getPolicy();
  }

  // --- Operations ---

  async execute(operation: string, args: Record<string, unknown>, origin: Origin) {
    const { executor } = this.requireConnection();
    const isWrite = isWriteOperation(operation);
    // People and models do not have to invent ids; a fresh one per request.
    const input = isWrite ? { ...args, requestId: randomUUID() } : args;
    const result = await executor.execute(operation, input);
    if (!isWrite) return result;

    const proposed = !result.ok && result.error.code === 'APPROVAL_REQUIRED';
    this.history.add({
      origin,
      target: this.kind(),
      operation,
      outcome: proposed ? 'proposed' : result.ok ? 'ok' : result.error.code,
    });
    if (result.ok) return { ...result, verified: await this.verify(operation, input, result) };
    if (!proposed) return this.reconcile(operation, input, result);
    return result;
  }

  listProposals() {
    return this.proposals.list().map(({ requestId, operation, input, preview, expiresAt }) => ({
      requestId,
      operation,
      input,
      preview,
      expiresAt,
    }));
  }

  /** The only path that applies a change to real Live. Works once per proposal. */
  async approve(requestId: string) {
    const proposal = this.proposals.get(requestId);
    if (!proposal) throw new StudioMateError('NOT_FOUND', 'That proposal expired or was revoked');
    const { executor } = this.requireConnection();
    this.proposals.approve(requestId);
    const result = await executor.execute(proposal.operation, proposal.input);
    this.proposals.remove(requestId); // whatever happened, it cannot be applied again
    this.history.add({
      origin: 'manual',
      target: this.kind(),
      operation: proposal.operation,
      outcome: result.ok ? 'approved' : result.error.code,
    });
    if (!result.ok) return this.reconcile(proposal.operation, proposal.input, result);
    return {
      ...result,
      verified: await this.verify(proposal.operation, proposal.input, result),
    };
  }

  reject(requestId: string): void {
    const proposal = this.proposals.get(requestId);
    this.proposals.remove(requestId);
    if (proposal) {
      this.history.add({
        origin: 'manual',
        target: this.kind(),
        operation: proposal.operation,
        outcome: 'rejected',
      });
    }
  }

  /**
   * Preview of a grouped plan: each step with its rule and before/after.
   * Nothing is applied: batches are not enabled in this phase.
   */
  async previewPlan(steps: { operation: string; args: Record<string, unknown> }[]) {
    const { adapter } = this.requireConnection();
    return {
      batchEnabled: false,
      steps: await Promise.all(
        steps.slice(0, 10).map(async ({ operation, args }) => {
          if (!isWriteOperation(operation)) return { operation, rule: 'block', preview: [] };
          const rule = decide(this.policy, { operation, target: adapter.info.kind }).rule;
          const preview = await previewChange(operation, args, adapter, timeout()).catch(() => []);
          return { operation, rule, preview };
        }),
      ),
    };
  }

  getHistory(): HistoryEntry[] {
    return this.history.list();
  }

  // --- Remote Script installation (read-only from the app in this phase) ---

  async scriptStatus() {
    const target = await this.installTarget();
    return {
      destination: destinationOf(target),
      state: await inspectInstall(target),
      withWrites: await installedWithWrites(target),
    };
  }

  async installReadOnlyScript() {
    const target = { ...(await this.installTarget()), withWrites: false };
    await install(target);
    return this.scriptStatus();
  }

  async uninstallScript() {
    await uninstall(await this.installTarget());
    return this.scriptStatus();
  }

  async restoreScript() {
    await restoreLatestBackup(await this.installTarget());
    return this.scriptStatus();
  }

  // --- Internals ---

  /** Reads the result back: the adapter's answer alone is not proof. */
  private async verify(
    operation: string,
    input: Record<string, unknown>,
    result: OperationResult,
  ): Promise<boolean> {
    if (!result.ok) return false;
    const { adapter } = this.requireConnection();
    const signal = timeout();
    try {
      if (operation === 'set_tempo') {
        return Math.abs((await adapter.getTransport(signal)).tempo - Number(input.tempo)) < 0.001;
      }
      if (operation === 'create_midi_track') {
        const { id } = result.data as { id: string };
        return (await adapter.getTrack(id, signal)).type === 'midi';
      }
      if (operation === 'create_empty_midi_clip') {
        const track = await adapter.getTrack(String(input.trackId), signal);
        return track.clips.some((clip) => clip.slotIndex === Number(input.slotIndex));
      }
    } catch {
      return false;
    }
    return false;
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

  private revokeProposals(origin: Origin): void {
    for (const proposal of this.proposals.list()) {
      this.history.add({
        origin,
        target: this.kind(),
        operation: proposal.operation,
        outcome: 'revoked',
      });
    }
    this.proposals.clear();
  }

  private updatePolicy(policy: Policy): void {
    this.policy = policy;
    this.policyStore.save(policy);
  }

  private isTrackLocked(track: LockedTrack): boolean {
    return isLocked(this.policy, track);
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

  private async installTarget(): Promise<InstallTarget> {
    return {
      userLibrary: await findUserLibrary(),
      stateDir: this.directory,
      scriptSource: this.options.scriptSource,
    };
  }
}

const isWriteOperation = (operation: string): operation is WriteOperation =>
  (WRITE_OPERATIONS as readonly string[]).includes(operation) &&
  Object.hasOwn(OPERATIONS, operation);

function messageOf(error: unknown): string {
  return error instanceof StudioMateError ? error.message : 'Unexpected error';
}
