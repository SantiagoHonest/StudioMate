import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PROPOSAL_LIFETIME_MS = 10 * 60_000;

/** One value the change modifies, for the person to compare. */
export interface ChangePreview {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

export interface Proposal {
  requestId: string;
  operation: string;
  /** Exactly what will be applied, for the person to review. */
  input: Record<string, unknown>;
  preview: ChangePreview[];
  fingerprint: string;
  /** Set identity and state when proposed; applying requires both to be unchanged. */
  baseState: string;
  createdAt: number;
  expiresAt: number;
  approved: boolean;
}

/** Where proposals wait for a person. Nothing a model sends can set `approved`. */
export interface ProposalRepository {
  get(requestId: string): Proposal | undefined;
  list(): Proposal[];
  save(proposal: Proposal): void;
  approve(requestId: string): boolean;
  remove(requestId: string): void;
  clear(): void;
}

const isValidId = (requestId: string): boolean => /^[A-Za-z0-9_-]{8,128}$/.test(requestId);

/** Kept in the memory of a trusted process (StudioMate Desktop). Entries are frozen. */
export class MemoryProposalStore implements ProposalRepository {
  private readonly proposals = new Map<string, Readonly<Proposal>>();

  constructor(private readonly now: () => number = Date.now) {}

  get(requestId: string): Proposal | undefined {
    const proposal = this.proposals.get(requestId);
    if (proposal && this.now() <= proposal.expiresAt) return proposal;
    this.proposals.delete(requestId);
    return undefined;
  }

  list(): Proposal[] {
    return [...this.proposals.keys()].flatMap((id) => this.get(id) ?? []);
  }

  save(proposal: Proposal): void {
    if (!isValidId(proposal.requestId)) throw new Error('Invalid proposal id');
    this.proposals.set(proposal.requestId, deepFreeze(structuredClone(proposal)));
  }

  approve(requestId: string): boolean {
    const proposal = this.get(requestId);
    if (!proposal) return false;
    this.save({ ...proposal, approved: true });
    return true;
  }

  remove(requestId: string): void {
    this.proposals.delete(requestId);
  }

  clear(): void {
    this.proposals.clear();
  }
}

/**
 * Proposals shared between the server (which creates them) and the CLI (where a person
 * approves them). Only for the simulator: any process of the user can edit these files.
 */
export class ProposalStore implements ProposalRepository {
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
    if (this.now() <= proposal.expiresAt) return proposal;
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

  clear(): void {
    for (const proposal of this.list()) this.remove(proposal.requestId);
  }

  private path(requestId: string): string {
    // Ids are validated by the operation schema; this guards direct CLI input.
    if (!isValidId(requestId)) throw new Error('Invalid proposal id');
    return join(this.directory, `${requestId}.json`);
  }
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
