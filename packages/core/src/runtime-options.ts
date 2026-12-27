import {
  EDITIONS,
  PERMISSION_MODES,
  StudioMateError,
  type Edition,
  type PermissionMode,
} from '@studiomate/contracts';

export const ADAPTERS = ['simulator', 'ableton'] as const;

export interface RuntimeOptions {
  adapter: (typeof ADAPTERS)[number];
  mode: PermissionMode;
  /** Only meaningful for the simulator. */
  edition: Edition;
}

/**
 * The adapter must be chosen explicitly: there is no default and no fallback.
 * Otherwise safest values: read-only, and the most restricted edition.
 */
export function parseRuntimeOptions(values: {
  adapter?: string | undefined;
  mode?: string | undefined;
  edition?: string | undefined;
}): RuntimeOptions {
  const adapter = oneOf(ADAPTERS, values.adapter ?? '', '--adapter');
  if (adapter === 'ableton' && values.edition !== undefined) {
    throw new StudioMateError('INVALID_ARGUMENTS', '--edition only applies to the simulator');
  }
  const mode = oneOf(PERMISSION_MODES, values.mode ?? 'read-only', '--mode');
  // Rejected here, before anything is created on disk.
  // Only StudioMate Desktop, paired with Live, can change it; CLI and MCP read.
  if (adapter === 'ableton' && mode !== 'read-only') {
    throw new StudioMateError('PERMISSION_DENIED', 'Real Ableton Live only allows read-only');
  }
  return {
    adapter,
    mode,
    edition: oneOf(EDITIONS, values.edition ?? 'lite', '--edition'),
  };
}

function oneOf<T extends string>(allowed: readonly T[], value: string, flag: string): T {
  const match = allowed.find((candidate) => candidate === value);
  if (!match) {
    throw new StudioMateError('INVALID_ARGUMENTS', `${flag} must be one of: ${allowed.join(', ')}`);
  }
  return match;
}
