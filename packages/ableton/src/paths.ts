import { homedir } from 'node:os';
import { join } from 'node:path';

/** Private StudioMate data: token, socket, journal, approvals, backups. */
export function stateDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.STUDIOMATE_HOME ?? join(homedir(), 'Library', 'Application Support', 'StudioMate');
}

export const socketPath = (directory: string): string => join(directory, 'run', 'bridge.sock');
export const tokenPath = (directory: string): string => join(directory, 'token');
/** Where StudioMate Desktop listens for external clients (MCP), only for this user. */
export const desktopSocketPath = (directory: string): string =>
  join(directory, 'run', 'desktop.sock');
