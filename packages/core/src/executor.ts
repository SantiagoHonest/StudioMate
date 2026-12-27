import { randomUUID } from 'node:crypto';
import {
  OPERATIONS,
  StudioMateError,
  type AbletonAdapter,
  type ErrorCode,
  type OperationDefinition,
  type OperationName,
  type PermissionMode,
} from '@studiomate/contracts';
import { handlers, type HandlerContext } from './handlers.js';
import { RequestLedger } from './idempotency.js';
import type { ProposalStore } from './approvals.js';
import { hashFingerprint, type Journal } from './journal.js';
import { assertConfirmed, isAllowed, type ConfirmDestructive } from './permissions.js';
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
  timeoutMs?: number;
  maxWritesPerMinute?: number;
  /** Persists applied request ids across restarts. */
  journal?: Journal;
  /** Required for assisted mode. */
  proposals?: ProposalStore;
}

interface Envelope {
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
    // Writing to real Live stays disabled in this phase, whatever the caller asks for.
    if (options.adapter.info.kind === 'live' && this.mode !== 'read-only') {
      throw new StudioMateError('PERMISSION_DENIED', 'Real Ableton Live only allows read-only');
    }
    if (this.mode === 'assisted' && !options.proposals) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'Assisted mode needs a proposal store');
    }
    this.ledger = new RequestLedger(options.journal);
    this.limiter = new RateLimiter(options.maxWritesPerMinute ?? 60);
  }

  async execute(operation: string, args: unknown, signal?: AbortSignal): Promise<OperationResult> {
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
      this.assertPermission(operation, definition);
      const input = this.parseInput(definition, args);
      requestId = typeof input.requestId === 'string' ? input.requestId : null;

      const run = (): Promise<unknown> => this.invoke(operation as OperationName, input, signal);
      const { data, replayed } =
        definition.effect === 'read' || requestId === null
          ? { data: await run(), replayed: false }
          : await this.ledger.run(requestId, fingerprintOf(operation, input), () =>
              this.write(operation, definition, input, run),
            );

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

  private assertPermission(operation: string, { effect }: OperationDefinition): void {
    // Destructive effects are never granted by a mode alone; see write().
    if (effect !== 'destructive' && !isAllowed(this.mode, effect)) {
      throw new StudioMateError(
        'PERMISSION_DENIED',
        `"${operation}" is not allowed in ${this.mode} mode. Only the user can change the mode.`,
      );
    }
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
    operation: string,
    definition: OperationDefinition,
    input: Record<string, unknown>,
    run: () => Promise<unknown>,
  ): Promise<unknown> {
    this.limiter.consume();
    const task = this.writeQueue.then(async () => {
      if (this.mode === 'assisted') await this.requireApproval(operation, input);
      if (definition.effect === 'destructive') {
        await assertConfirmed(this.mode, operation, this.options.confirmDestructive);
      }
      return run();
    });
    this.writeQueue = task.catch(() => undefined); // the caller receives the error through `task`
    return task;
  }

  /**
   * First call: stores a proposal and stops. A later identical call applies it, but only if a
   * person approved it and the set has not changed meanwhile. Each approval works once.
   */
  private async requireApproval(operation: string, input: Record<string, unknown>): Promise<void> {
    const store = this.options.proposals;
    const requestId = String(input.requestId);
    const fingerprint = fingerprintOf(operation, input);
    const signal = AbortSignal.timeout(this.options.timeoutMs ?? 5_000);
    const baseState = JSON.stringify([
      await this.options.adapter.getLiveSet(signal),
      await this.options.adapter.getTransport(signal),
    ]);

    const proposal = store?.get(requestId);
    if (proposal && proposal.fingerprint !== fingerprint) {
      throw new StudioMateError('CONFLICT', 'requestId was already used for a different change');
    }
    if (proposal && proposal.baseState !== baseState) {
      store?.remove(requestId);
      throw new StudioMateError('CONFLICT', 'The set changed since the proposal. Propose again.');
    }
    if (proposal?.approved) {
      store?.remove(requestId);
      return;
    }
    store?.save({
      requestId,
      operation,
      input,
      fingerprint,
      baseState,
      createdAt: proposal?.createdAt ?? Date.now(),
      approved: false,
    });
    throw new StudioMateError(
      'APPROVAL_REQUIRED',
      `Nothing was changed. Ask the user to run "studiomate approvals approve ${requestId}" in their terminal, then repeat this exact call.`,
    );
  }

  private async invoke(
    operation: OperationName,
    input: Record<string, unknown>,
    clientSignal: AbortSignal | undefined,
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 5_000);
    const signal = clientSignal ? AbortSignal.any([clientSignal, timeout]) : timeout;
    if (signal.aborted) throw new StudioMateError('CANCELLED', 'Cancelled before execution');

    const isWrite = OPERATIONS[operation].effect !== 'read';
    // The input was already validated against this operation's schema.
    const handler = handlers[operation] as (
      input: unknown,
      context: HandlerContext,
    ) => Promise<unknown>;
    const work = handler(input, { adapter: this.options.adapter, mode: this.mode, signal });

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
