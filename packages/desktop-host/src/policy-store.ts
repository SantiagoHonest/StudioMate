import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { completeRules, PROFILES, presetPolicy, RULES, type Policy } from '@studiomate/core';
import * as z from 'zod/v4';

const rule = z.enum(RULES);
const policySchema = z.strictObject({
  profile: z.enum(PROFILES),
  // Unknown names are dropped and missing ones start blocked (see completeRules).
  rules: z.record(z.string().max(64), rule),
  lockedTracks: z
    .array(z.strictObject({ id: z.string().max(64), name: z.string().max(128) }))
    .max(64),
  writesLocked: z.boolean(),
});

/**
 * The person's choices, kept across launches. Another process could edit this file; that is
 * acceptable because real Live never runs a change without asking unless the person grants it
 * in the running app (grants are never stored), so an edit can at most cause more questions
 * or run simulator changes. Anything invalid falls back to Observer.
 */
export class PolicyStore {
  private readonly path: string;

  constructor(directory: string) {
    this.path = join(directory, 'desktop-policy.json');
  }

  load(): Policy {
    try {
      const stored = policySchema.parse(JSON.parse(readFileSync(this.path, 'utf8')));
      return { ...stored, rules: completeRules(stored.rules) };
    } catch {
      return presetPolicy('observer');
    }
  }

  save(policy: Policy): void {
    const { grants: _grants, ...stored } = policy; // grants live only in memory
    writeFileSync(this.path, JSON.stringify(policySchema.parse(stored), null, 2), { mode: 0o600 });
  }
}
