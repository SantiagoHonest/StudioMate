import { StudioMateError } from '@studiomate/contracts';
import type { Journal } from './journal.js';

interface Entry {
  fingerprint: string;
  result: Promise<unknown>;
}

/**
 * Applies a requestId at most once. A new requestId is a new intention, so asking for the
 * same change twice on purpose still works. With a journal the guarantee survives restarts.
 */
export class RequestLedger {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly journal?: Journal,
    private readonly capacity = 500,
  ) {}

  async run(
    requestId: string,
    fingerprint: string,
    execute: () => Promise<unknown>,
  ): Promise<{ data: unknown; replayed: boolean }> {
    const known = this.entries.get(requestId);
    if (known) {
      assertSameChange(known.fingerprint, fingerprint);
      return { data: await known.result, replayed: true };
    }
    const past = this.journal?.find(requestId);
    if (past) return { data: replayFromJournal(past, fingerprint), replayed: true };

    const result = this.executeAndRecord(requestId, fingerprint, execute);
    this.remember(requestId, { fingerprint, result });

    try {
      return { data: await result, replayed: false };
    } catch (error) {
      // Keep uncertain outcomes so a retry cannot apply the change twice.
      if (!isUncertain(error)) this.entries.delete(requestId);
      throw error;
    }
  }

  private async executeAndRecord(
    requestId: string,
    fingerprint: string,
    execute: () => Promise<unknown>,
  ): Promise<unknown> {
    this.journal?.record(requestId, fingerprint, 'started');
    try {
      const data = await execute();
      this.journal?.record(requestId, fingerprint, 'done');
      return data;
    } catch (error) {
      this.journal?.record(requestId, fingerprint, isUncertain(error) ? 'started' : 'failed');
      throw error;
    }
  }

  private remember(requestId: string, entry: Entry): void {
    this.entries.set(requestId, entry);
    const oldest = this.entries.keys().next();
    if (this.entries.size > this.capacity && !oldest.done) this.entries.delete(oldest.value);
  }
}

const isUncertain = (error: unknown): boolean =>
  error instanceof StudioMateError && error.code === 'OUTCOME_UNKNOWN';

function assertSameChange(known: string, received: string): void {
  if (known !== received) {
    throw new StudioMateError('CONFLICT', 'requestId was already used for a different change');
  }
}

function replayFromJournal(
  past: { fingerprint: string; status: string },
  fingerprint: string,
): unknown {
  assertSameChange(past.fingerprint, fingerprint);
  if (past.status === 'done') return { alreadyApplied: true };
  throw new StudioMateError(
    'OUTCOME_UNKNOWN',
    'An earlier attempt may have been applied. Read the set before asking again.',
  );
}
