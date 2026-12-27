import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type JournalStatus = 'started' | 'done' | 'failed';

export interface Journal {
  find(requestId: string): { fingerprint: string; status: JournalStatus } | undefined;
  record(requestId: string, fingerprint: string, status: JournalStatus): void;
}

export const hashFingerprint = (fingerprint: string): string =>
  createHash('sha256').update(fingerprint).digest('hex');

/** Append-only file holding ids and hashes only: no names or musical content. */
export function openFileJournal(directory: string): Journal {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'journal.jsonl');
  const known = new Map<string, { fingerprint: string; status: JournalStatus }>();

  for (const line of readLines(path)) {
    const { requestId, fingerprint, status } = JSON.parse(line) as {
      requestId: string;
      fingerprint: string;
      status: JournalStatus;
    };
    if (status === 'failed') known.delete(requestId);
    else known.set(requestId, { fingerprint, status });
  }

  return {
    find(requestId) {
      return known.get(requestId);
    },
    record(requestId, fingerprint, status) {
      if (status === 'failed') known.delete(requestId);
      else known.set(requestId, { fingerprint, status });
      const line = JSON.stringify({ requestId, fingerprint, status });
      appendFileSync(path, `${line}\n`, { mode: 0o600 });
    },
  };
}

function readLines(path: string): string[] {
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
