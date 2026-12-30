import { randomUUID } from 'node:crypto';
import {
  OPERATIONS,
  StudioMateError,
  TIMINGS,
  timingOf,
  type AbletonAdapter,
  type ErrorCode,
  type OperationDefinition,
  type OperationName,
  type PermissionMode,
} from '@studiomate/contracts';
import { handlers, type HandlerContext } from './handlers.js';
import { RequestLedger } from './idempotency.js';
import { PROPOSAL_LIFETIME_MS, type ProposalRepository } from './approvals.js';
import { hashFingerprint, type Journal } from './journal.js';
import { assertConfirmed, type ConfirmDestructive } from './permissions.js';
import { decide, isWriteOperation, policyForMode, type Decision, type Policy } from './policy.js';
import { tracksOf } from './write-specs.js';
import { previewChange, checkPreconditions } from './preview.js';
import { RateLimiter } from './rate-limiter.js';

/** Minimal local log record: no arguments, names or musical content. */
export interface AuditRecord {
  time: string;
  operationId: string;
  operation: string;
  requestId: string | null;
  outcome: 'ok' | 'replayed' | ErrorCode;
}

export interface ExecutorOptions {
  adapter: AbletonAdapter;
  mode?: PermissionMode;
  confirmDestructive?: ConfirmDestructive;
  audit?: (record: AuditRecord) => void;
  /** Overrides the time each kind of operation gets (see TIMINGS); for tests. */
  timeoutMs?: number;
  maxWritesPerMinute?: number;
  /** Persists applied request ids across restarts. */
  journal?: Journal;
  /** Required whenever a change can be asked for. */
  proposals?: ProposalRepository;
  /**
   * Live policy of StudioMate Desktop, read on every request so a lock applies at once.
   * When absent, the fixed policy of `mode` applies (CLI and MCP).
   */
  policy?: () => Policy;
  /** Only StudioMate Desktop, paired with Live, may send changes to real Live. */
  allowLiveWrites?: boolean;
  /** At most one proposal waiting at a time (StudioMate Desktop). */
  singlePendingProposal?: boolean;
  /** Where the person approves, told to the caller when a change waits. */
  approvalHint?: string;
  now?: () => number;
}

/** Who asks, as known by the trusted caller (never by the model). */
export interface ExecuteContext {
  /** External clients (MCP through StudioMate Desktop) are never automatic on real Live. */
  origin?: 'app' | 'external';
  /**
   * The person already approved this exact change as part of a plan in StudioMate Desktop.
   * Only the desktop session sets it; "block" rules and locks still apply.
   */
  preApproved?: boolean;
  /**
   * A step of a package import the person approved as a whole. Imports are many small changes,
   * bounded by the plan, so the per-minute limit would leave them half done.
   */
  approvedImport?: boolean;
}

export interface Envelope {
  operationId: string;
  operation: string;
  source: { kind: 'simulator' | 'live'; name: string };
  simulated: boolean;
}

export type OperationResult = Envelope &
  (
    | { ok: true; replayed: boolean; data: unknown }
    | { ok: false; error: { code: ErrorCode; message: string } }
  );

/**
 * Single entry point for every client (MCP, CLI). Order of checks:
 * known operation → permission → arguments → duplicate → rate limit → execution.
 */
export class Executor {
  private readonly mode: PermissionMode;
  private readonly ledger: RequestLedger;
  private readonly limiter: RateLimiter;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ExecutorOptions) {
    this.mode = options.mode ?? 'read-only';
    const isLive = options.adapter.info.kind === 'live';
    if (isLive && this.mode !== 'read-only') {
      throw new StudioMateError('PERMISSION_DENIED', 'Real Ableton Live only allows read-only');
    }
    if (isLive && options.allowLiveWrites && !options.proposals) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'Changes to real Live need a proposal store');
    }
    if ((this.mode === 'assisted' || options.policy) && !options.proposals) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'Assisted mode needs a proposal store');
    }
    this.ledger = new RequestLedger(options.journal);
    this.limiter = new RateLimiter(options.maxWritesPerMinute ?? 60);
  }

  async execute(
    operation: string,
    args: unknown,
    signal?: AbortSignal,
    request: ExecuteContext = {},
  ): Promise<OperationResult> {
    const { kind, name } = this.options.adapter.info;
    const envelope: Envelope = {
      operationId: randomUUID(),
      operation: operation.slice(0, 64),
      source: { kind, name },
      simulated: kind === 'simulator',
    };
    let requestId: string | null = null;

    try {
      const definition = this.findOperation(operation);
      const name = operation as OperationName;
      // Blocked operations stop before their arguments are even read.
      this.assertAllowed(await this.decision(name, null, signal, request));
      const input = this.parseInput(definition, args);
      requestId = typeof input.requestId === 'string' ? input.requestId : null;

      const run = (): Promise<unknown> => this.invoke(name, input, signal);
      let result: { data: unknown; replayed: boolean };
      if (definition.effect === 'read' || requestId === null) {
        result = { data: await run(), replayed: false };
      } else {
        // Checked again with the target track, now that the arguments are known.
        const { rule } = this.assertAllowed(await this.decision(name, input, signal, request));
        result = await this.ledger.run(requestId, fingerprintOf(operation, input), () =>
          this.write(name, definition, input, rule, run, signal, request),
        );
      }
      const { data, replayed } = result;

      this.record(envelope, requestId, replayed ? 'replayed' : 'ok');
      return { ...envelope, ok: true, replayed, data };
    } catch (error) {
      const failure = toFailure(error);
      this.record(envelope, requestId, failure.code);
      return { ...envelope, ok: false, error: failure };
    }
  }

  private findOperation(operation: string): OperationDefinition {
    if (!Object.hasOwn(OPERATIONS, operation)) {
      throw new StudioMateError('UNKNOWN_OPERATION', 'Unknown operation');
    }
    return OPERATIONS[operation as OperationName];
  }

  /** The policy decision for this request; reading the target track never changes it. */
  private async decision(
    operation: OperationName,
    input: Record<string, unknown> | null,
    clientSignal: AbortSignal | undefined,
    { origin = 'app' }: ExecuteContext,
  ): Promise<Decision> {
    const { adapter } = this.options;
    if (!isWriteOperation(operation)) return { rule: 'auto', reason: 'read' };
    if (adapter.info.kind === 'live' && !this.options.allowLiveWrites) {
      return { rule: 'block', reason: 'This client can only read real Live' };
    }
    const signal = clientSignal ?? AbortSignal.timeout(5_000);
    const policy = this.policy();
    const identity = policy.grants?.length ? await adapter.identity(signal) : null;
    const base = { operation, target: adapter.info.kind, origin, identity };
    let decision = decide(policy, base);
    // Every track the change touches is checked: the strictest answer wins.
    for (const trackId of input ? tracksOf(operation, input) : []) {
      // An unknown or unreadable target is ambiguous: getTrack throws and the change stops.
      const found = await adapter.getTrack(trackId, signal);
      const forTrack = decide(policy, { ...base, track: { id: found.id, name: found.name } });
      if (forTrack.rule === 'block' || (forTrack.rule === 'ask' && decision.rule === 'auto')) {
        decision = forTrack;
      }
    }
    return decision;
  }

  private assertAllowed(decision: Decision): Decision {
    if (decision.rule === 'block') {
      if (decision.locked) throw new StudioMateError('WRITES_LOCKED', decision.reason);
      throw new StudioMateError(
        'PERMISSION_DENIED',
        `${decision.reason}. Only the user can change permissions.`,
      );
    }
    return decision;
  }

  private policy(): Policy {
    return this.options.policy?.() ?? policyForMode(this.mode);
  }

  private parseInput(definition: OperationDefinition, args: unknown): Record<string, unknown> {
    const parsed = definition.input.safeParse(args ?? {});
    if (parsed.success) return parsed.data;

    const issues = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'arguments'}: ${issue.message}`);
    throw new StudioMateError('INVALID_ARGUMENTS', issues.join('; ').slice(0, 500));
  }

  /** Changes run one at a time, so the adapter never receives concurrent writes. */
  private write(
    operation: OperationName,
    definition: OperationDefinition,
    input: Record<string, unknown>,
    rule: Decision['rule'],
    run: () => Promise<unknown>,
    signal: AbortSignal | undefined,
    request: ExecuteContext,
  ): Promise<unknown> {
    if (!(request.preApproved && request.approvedImport)) this.limiter.consume();
    const task = this.writeQueue.then(async () => {
      if (rule === 'ask' && !request.preApproved) await this.requireApproval(operation, input);
      if (definition.effect === 'destructive') {
        await assertConfirmed(this.mode, operation, this.options.confirmDestructive);
      }
      // A lock or a new rule set while this change waited applies before it reaches Live.
      this.assertAllowed(await this.decision(operation, input, signal, request));
      // Live checks again when applying; this gives a clear reason first.
      await checkPreconditions(
        operation,
        input,
        this.options.adapter,
        AbortSignal.timeout(this.options.timeoutMs ?? 5_000),
      );
      return run();
    });
    this.writeQueue = task.catch(() => undefined); // the caller receives the error through `task`
    return task;
  }

  /**
   * First call: stores a proposal and stops. A later identical call applies it, but only if a
   * person approved it and the set has not changed meanwhile. Each approval works once.
   */
  private async requireApproval(
    operation: OperationName,
    input: Record<string, unknown>,
  ): Promise<void> {
    const { adapter, proposals: store } = this.options;
    if (!store) throw new StudioMateError('INTERNAL', 'No proposal store');
    const requestId = String(input.requestId);
    const fingerprint = fingerprintOf(operation, input);
    const signal = AbortSignal.timeout(this.options.timeoutMs ?? 5_000);

    // Checked first so a proposal is never created for a change Live would reject.
    if (!(await adapter.getCapabilities(signal)).canWrite) {
      throw new StudioMateError(
        'NOT_PAIRED',
        'StudioMate is not paired with Live. Ask the user to pair it in StudioMate Desktop.',
      );
    }
    await checkPreconditions(operation, input, adapter, signal);
    // Set identity and structure. Values the change reads (tempo, names, mixer) are compared
    // through the preview's "before"; the playing position, always moving, is not part of it.
    const baseState = JSON.stringify([
      await adapter.identity(signal),
      await adapter.getLiveSet(signal),
    ]);

    const proposal = store.get(requestId);
    if (proposal && proposal.fingerprint !== fingerprint) {
      throw new StudioMateError('CONFLICT', 'requestId was already used for a different change');
    }
    if (proposal && proposal.baseState !== baseState) {
      store.remove(requestId);
      throw new StudioMateError('CONFLICT', 'The set changed since the proposal. Propose again.');
    }
    if (proposal?.approved) {
      store.remove(requestId);
      // What the person saw as "before" must still be true, or they approved something else.
      const now = await previewChange(operation, input, adapter, signal);
      const changed = proposal.preview.find(
        (field, index) => JSON.stringify(field.before) !== JSON.stringify(now[index]?.before),
      );
      if (changed) {
        throw new StudioMateError(
          'CONFLICT',
          `${changed.field} changed in Live since the proposal. Propose again.`,
        );
      }
      return;
    }
    if (!proposal && this.options.singlePendingProposal && store.list().length > 0) {
      throw new StudioMateError('BUSY', 'Another change is waiting for the user. Try later.');
    }
    if (!proposal) {
      const now = this.options.now?.() ?? Date.now();
      store.save({
        requestId,
        operation,
        input,
        preview: await previewChange(operation, input, adapter, signal),
        fingerprint,
        baseState,
        createdAt: now,
        expiresAt: now + PROPOSAL_LIFETIME_MS,
        approved: false,
      });
    }
    throw new StudioMateError(
      'APPROVAL_REQUIRED',
      this.options.approvalHint ??
        `Nothing was changed. Ask the user to run "studiomate approvals approve ${requestId}" in their terminal, then repeat this exact call.`,
    );
  }

  private async invoke(
    operation: OperationName,
    input: Record<string, unknown>,
    clientSignal: AbortSignal | undefined,
  ): Promise<unknown> {
    // Each kind of work gets its own time: loading a preset is not a lost connection.
    const timeout = AbortSignal.timeout(
      this.options.timeoutMs ?? TIMINGS[timingOf(operation, input)],
    );
    const signal = clientSignal ? AbortSignal.any([clientSignal, timeout]) : timeout;
    if (signal.aborted) throw new StudioMateError('CANCELLED', 'Cancelled before execution');

    const isWrite = OPERATIONS[operation].effect !== 'read';
    // The input was already validated against this operation's schema.
    const handler = handlers[operation] as (
      input: unknown,
      context: HandlerContext,
    ) => Promise<unknown>;
    const context = {
      adapter: this.options.adapter,
      mode: this.options.policy ? this.policy().profile : this.mode,
      policy: this.policy(),
      allowLiveWrites: this.options.allowLiveWrites ?? false,
      signal,
    };
    const work = handler(input, context);

    let onAbort = (): void => undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => {
        // A write that was already sent may still land, so do not report it as not applied.
        const code = isWrite ? 'OUTCOME_UNKNOWN' : timeout.aborted ? 'TIMEOUT' : 'CANCELLED';
        reject(new StudioMateError(code, 'Stopped before the adapter answered'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });

    try {
      return await Promise.race([work, aborted]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  private record(
    { operationId, operation }: Envelope,
    requestId: string | null,
    outcome: AuditRecord['outcome'],
  ): void {
    this.options.audit?.({
      time: new Date().toISOString(),
      operationId,
      operation,
      requestId,
      outcome,
    });
  }
}

const fingerprintOf = (operation: string, input: Record<string, unknown>): string =>
  hashFingerprint(JSON.stringify([operation, input]));

function toFailure(error: unknown): { code: ErrorCode; message: string } {
  if (error instanceof StudioMateError) return { code: error.code, message: error.message };
  // Unexpected errors may contain paths or internals: do not forward them to the model.
  return { code: 'INTERNAL', message: 'Unexpected internal error' };
}
