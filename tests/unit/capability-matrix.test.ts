import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { OPERATIONS } from '@studiomate/contracts';
import { LIVE_AUTO_ELIGIBLE } from '@studiomate/core';
import { describe, expect, it } from 'vitest';

interface Capability {
  id: string;
  status: string;
  class: string;
  sources: string[];
  studiomateOperations: string[];
}

interface Matrix {
  capabilities: Capability[];
  sources: Record<string, unknown>;
}

const root = fileURLToPath(new URL('../..', import.meta.url));
const matrix = JSON.parse(
  readFileSync(`${root}docs/professional/capability-matrix.json`, 'utf8'),
) as Matrix;
const operationsIn = (status?: string) =>
  new Set(
    matrix.capabilities
      .filter((capability) => !status || capability.status === status)
      .flatMap((capability) => capability.studiomateOperations),
  );

describe('Professional capability matrix', () => {
  it('maps every StudioMate operation, and only real ones', () => {
    const mapped = operationsIn();
    expect([...mapped].filter((name) => !(name in OPERATIONS))).toEqual([]);
    expect(Object.keys(OPERATIONS).filter((name) => !mapped.has(name))).toEqual([]);
  });

  it('only lets Live run alone what the matrix shows verified in Live', () => {
    const verified = operationsIn('verified-live');
    expect(LIVE_AUTO_ELIGIBLE.filter((name) => !verified.has(name))).toEqual([]);
  });

  it('cites only known sources', () => {
    const unknown = matrix.capabilities.flatMap((capability) =>
      capability.sources.filter((source) => !(source in matrix.sources)),
    );
    expect(unknown).toEqual([]);
  });

  it('matches its source data (run scripts/professional/build-matrix.mjs)', () => {
    expect(() =>
      execFileSync(process.execPath, ['scripts/professional/build-matrix.mjs', '--check'], {
        cwd: root,
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });
});
