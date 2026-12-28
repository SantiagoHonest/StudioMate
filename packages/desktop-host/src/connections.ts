import { isSea } from 'node:sea';
import { fileURLToPath } from 'node:url';

export interface McpLaunch {
  command: string;
  args: string[];
}

/**
 * How an external client starts StudioMate's MCP server. Packaged: this same binary with
 * --mcp. Development: Node and the built server in the repository.
 */
export function mcpLaunch(adapter: 'ableton' | 'simulator'): McpLaunch {
  if (isSea()) return { command: process.execPath, args: ['--mcp', '--adapter', adapter] };
  const server = fileURLToPath(new URL('../../mcp-server/dist/main.js', import.meta.url));
  return { command: process.execPath, args: [server, '--adapter', adapter] };
}

const toml = (value: string): string => JSON.stringify(value);

/** Examples to copy. StudioMate never edits another application's configuration. */
export function clientExamples() {
  const live = mcpLaunch('ableton');
  const server = { studiomate: { command: live.command, args: live.args } };
  return {
    launch: live,
    clients: [
      {
        id: 'claude-code',
        name: 'Claude Code',
        file: '.mcp.json (en la carpeta del proyecto)',
        snippet: JSON.stringify({ mcpServers: server }, null, 2),
        check: 'claude mcp list',
      },
      {
        id: 'claude-desktop',
        name: 'Claude Desktop',
        file: '~/Library/Application Support/Claude/claude_desktop_config.json',
        snippet: JSON.stringify({ mcpServers: server }, null, 2),
        check: 'Reinicia Claude Desktop y busca «studiomate» en las herramientas',
      },
      {
        id: 'codex',
        name: 'Codex',
        file: '~/.codex/config.toml',
        snippet: [
          '[mcp_servers.studiomate]',
          `command = ${toml(live.command)}`,
          `args = [${live.args.map(toml).join(', ')}]`,
        ].join('\n'),
        check: 'codex mcp list',
      },
    ],
    // What these clients can do with StudioMate today.
    access: 'read-only on real Live; changes only from StudioMate Desktop after approval',
  };
}
