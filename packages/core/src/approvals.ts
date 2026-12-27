import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LIFETIME_MS = 10 * 60_000;

export interface Proposal {
  requestId: string;
  operation: string;
  /** Exactly what will be applied, for the person to review. */
  input: Record<string, unknown>;
  fingerprint: string;
  /** State of the set when proposed; applying requires it to be unchanged. */
  baseState: string;
  createdAt: number;
  approved: boolean;
}

/**
 * Proposals shared between the server (which creates them) and the CLI (where a person
 * approves them). Nothing a model sends through MCP can set `approved`.
 */
export class ProposalStore {
  private readonly directory: string;

  constructor(
    stateDirectory: string,
    private readonly now: () => number = Date.now,
  ) {
    this.directory = join(stateDirectory, 'proposals');
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  get(requestId: string): Proposal | undefined {
    let proposal: Proposal;
    try {
      proposal = JSON.parse(readFileSync(this.path(requestId), 'utf8')) as Proposal;
    } catch {
      return undefined;
    }
    if (this.now() - proposal.createdAt <= LIFETIME_MS) return proposal;
    this.remove(requestId);
    return undefined;
  }

  list(): Proposal[] {
    return readdirSync(this.directory)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => this.get(file.slice(0, -'.json'.length)) ?? []);
  }

  save(proposal: Proposal): void {
    writeFileSync(this.path(proposal.requestId), JSON.stringify(proposal), { mode: 0o600 });
  }

  approve(requestId: string): boolean {
    const proposal = this.get(requestId);
    if (!proposal) return false;
    this.save({ ...proposal, approved: true });
    return true;
  }

  remove(requestId: string): void {
    rmSync(this.path(requestId), { force: true });
  }

  private path(requestId: string): string {
    // Ids are validated by the operation schema; this guards direct CLI input.
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestId)) throw new Error('Invalid proposal id');
    return join(this.directory, `${requestId}.json`);
  }
}
