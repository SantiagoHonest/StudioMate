import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DesktopLink } from '@studiomate/mcp-server';
import { mcpLaunch, type McpLaunch } from './connections.js';

/**
 * Help for connecting external clients, without ever changing their settings:
 * - where a client is configured, read-only, from its fixed settings file (never another path,
 *   never its content back to the app: only whether StudioMate is there and up to date);
 * - a connection test that talks to this app exactly as the MCP server does.
 */

const MAX_CONFIG_BYTES = 1024 * 1024;
const TEST_CLIENT = 'Prueba de conexión';

export type ConfigState = 'not-found' | 'not-configured' | 'up-to-date' | 'outdated' | 'unreadable';

export interface ClientConfigStatus {
  id: 'claude-desktop' | 'codex';
  state: ConfigState;
}

/** The fixed settings files of clients whose configuration lives in one known place. */
const CONFIG_FILES: Record<ClientConfigStatus['id'], () => string> = {
  'claude-desktop': () =>
    join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
  codex: () => join(homedir(), '.codex', 'config.toml'),
};

function readSmall(path: string): string | null {
  if (!existsSync(path)) return null;
  if (statSync(path).size > MAX_CONFIG_BYTES) throw new Error('too large');
  return readFileSync(path, 'utf8');
}

/** The launch written in Claude Desktop's JSON settings, if StudioMate is there. */
function claudeDesktopLaunch(text: string): McpLaunch | null {
  const parsed = JSON.parse(text) as { mcpServers?: Record<string, unknown> };
  const entry = parsed.mcpServers?.studiomate;
  if (typeof entry !== 'object' || entry === null) return null;
  const { command, args } = entry as { command?: unknown; args?: unknown };
  return {
    command: typeof command === 'string' ? command : '',
    args: Array.isArray(args) ? args.filter((arg): arg is string => typeof arg === 'string') : [],
  };
}

/** The launch in Codex's TOML settings: only the [mcp_servers.studiomate] table is read. */
function codexLaunch(text: string): McpLaunch | null {
  const table = /^\[mcp_servers\.studiomate\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(text)?.[1];
  if (table === undefined) return null;
  const command = /^command\s*=\s*(".*")\s*$/m.exec(table)?.[1];
  const args = /^args\s*=\s*(\[.*\])\s*$/m.exec(table)?.[1];
  // A table without a readable command is broken settings, not an old path.
  if (command === undefined) throw new SyntaxError('No command in [mcp_servers.studiomate]');
  return {
    command: JSON.parse(command) as string,
    args: args ? (JSON.parse(args) as string[]) : [],
  };
}

const sameLaunch = (written: McpLaunch, wanted: McpLaunch): boolean =>
  written.command === wanted.command &&
  written.args.length === wanted.args.length &&
  written.args.every((arg, index) => arg === wanted.args[index]);

/** Where each client stands. A path that moved (the app was moved or updated) is "outdated". */
export function detectClientConfigs(): ClientConfigStatus[] {
  const readers = { 'claude-desktop': claudeDesktopLaunch, codex: codexLaunch } as const;
  const names = { 'claude-desktop': 'Claude Desktop', codex: 'Codex' } as const;
  return (Object.keys(CONFIG_FILES) as ClientConfigStatus['id'][]).map((id) => {
    try {
      const text = readSmall(CONFIG_FILES[id]());
      if (text === null) return { id, state: 'not-found' };
      const written = readers[id](text);
      if (!written) return { id, state: 'not-configured' };
      return {
        id,
        state: sameLaunch(written, mcpLaunch('desktop', names[id])) ? 'up-to-date' : 'outdated',
      };
    } catch (error) {
      // Broken JSON or TOML in another app's settings: say so, never repair it.
      process.stderr.write(`Could not read ${id} settings: ${(error as Error).name}\n`);
      return { id, state: 'unreadable' };
    }
  });
}

export interface LinkTestResult {
  read: { ok: boolean; simulated: boolean | null; error: string | null };
  proposal: { ok: boolean; planId: string | null; error: string | null };
  milliseconds: number;
}

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'INTERNAL';

/**
 * Talks to this app as an external client would: a read, then a proposal the person sees as a
 * card named «Prueba de conexión» and can reject. Nothing is ever approved here.
 */
export async function testExternalLink(directory: string): Promise<LinkTestResult> {
  const started = Date.now();
  const link = new DesktopLink(TEST_CLIENT, directory, 10_000);
  const result: LinkTestResult = {
    read: { ok: false, simulated: null, error: null },
    proposal: { ok: false, planId: null, error: null },
    milliseconds: 0,
  };
  let tempo: number | null = null;
  try {
    const answer = (await link.request({
      kind: 'operation',
      operation: 'get_studio_state',
      args: {},
    })) as { ok?: boolean; simulated?: boolean; data?: { transport?: { tempo?: number } } };
    result.read = { ok: answer.ok === true, simulated: answer.simulated ?? null, error: null };
    tempo = answer.data?.transport?.tempo ?? null;
  } catch (error) {
    result.read.error = codeOf(error);
  }
  if (result.read.ok && tempo !== null) {
    try {
      const plan = (await link.request({
        kind: 'plan',
        goal: 'Prueba de conexión: recházala, no cambia nada',
        // The tempo it already has: even if approved, the set stays as it is.
        steps: [{ id: 'tempo', operation: 'set_tempo', args: { tempo } }],
      })) as { planId?: string };
      result.proposal = {
        ok: typeof plan.planId === 'string',
        planId: plan.planId ?? null,
        error: null,
      };
    } catch (error) {
      result.proposal.error = codeOf(error);
    }
  }
  result.milliseconds = Date.now() - started;
  return result;
}
