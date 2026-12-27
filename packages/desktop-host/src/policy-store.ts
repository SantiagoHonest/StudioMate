import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROFILES, presetPolicy, RULES, type Policy } from '@studiomate/core';
import * as z from 'zod/v4';

const rule = z.enum(RULES);
const policySchema = z.strictObject({
  profile: z.enum(PROFILES),
  rules: z.strictObject({
    set_tempo: rule,
    create_midi_track: rule,
    create_empty_midi_clip: rule,
  }),
  lockedTracks: z
    .array(z.strictObject({ id: z.string().max(64), name: z.string().max(128) }))
    .max(64),
  writesLocked: z.boolean(),
});

/**
 * The person's choices, kept across launches. Another process could edit this file; that is
 * acceptable while real Live never goes beyond asking (decide() caps it), so an edit can at
 * most cause more questions. Anything invalid falls back to Observer.
 */
export class PolicyStore {
  private readonly path: string;

  constructor(directory: string) {
    this.path = join(directory, 'desktop-policy.json');
  }

  load(): Policy {
    try {
      return policySchema.parse(JSON.parse(readFileSync(this.path, 'utf8')));
    } catch {
      return presetPolicy('observer');
    }
  }

  save(policy: Policy): void {
    writeFileSync(this.path, JSON.stringify(policySchema.parse(policy), null, 2), { mode: 0o600 });
  }
}
