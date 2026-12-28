import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const KEPT = 200;

export interface HistoryEntry {
  time: string;
  origin: 'manual' | 'assistant' | 'system' | 'external';
  target: 'simulator' | 'live';
  operation: string;
  /** ok, proposed, approved, rejected, revoked, applied-unconfirmed... or an error code. */
  outcome: string;
  /** The result was read back from the adapter and matched. */
  verified?: boolean;
}

/**
 * Minimal local history: what happened and when. No arguments, names, codes or keys,
 * so the file can be shown or shared without exposing the user's work.
 */
export class History {
  private readonly path: string;
  private entries: HistoryEntry[];

  constructor(directory: string) {
    this.path = join(directory, 'history.jsonl');
    this.entries = this.load();
  }

  add(entry: Omit<HistoryEntry, 'time'>): HistoryEntry {
    const full = { time: new Date().toISOString(), ...entry };
    this.entries = [...this.entries, full].slice(-KEPT);
    appendFileSync(this.path, `${JSON.stringify(full)}\n`, { mode: 0o600 });
    if (this.entries.length === KEPT) this.compact();
    return full;
  }

  list(): HistoryEntry[] {
    return [...this.entries].reverse();
  }

  private load(): HistoryEntry[] {
    let text: string;
    try {
      text = readFileSync(this.path, 'utf8');
    } catch {
      return []; // first run
    }
    return text
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as HistoryEntry];
        } catch {
          return []; // a damaged line is skipped, not fatal
        }
      })
      .slice(-KEPT);
  }

  private compact(): void {
    writeFileSync(this.path, this.entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n', {
      mode: 0o600,
    });
  }
}
