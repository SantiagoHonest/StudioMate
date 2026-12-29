import { isSea } from 'node:sea';
import { fileURLToPath } from 'node:url';

export interface McpLaunch {
  command: string;
  args: string[];
}

/**
 * How an external client starts StudioMate's MCP server. Packaged: this same binary with
 * --mcp. Development: Node and the built server in the repository. In "desktop" mode the
 * server reads Live and sends change requests to StudioMate Desktop, named after the client.
 */
export function mcpLaunch(
  adapter: 'ableton' | 'simulator' | 'desktop',
  client?: string,
): McpLaunch {
  const options = ['--adapter', adapter, ...(client ? ['--client', client] : [])];
  if (isSea()) return { command: process.execPath, args: ['--mcp', ...options] };
  const server = fileURLToPath(new URL('../../mcp-server/dist/main.js', import.meta.url));
  return { command: process.execPath, args: [server, ...options] };
}

const serverFor = (client: string) => {
  const { command, args } = mcpLaunch('desktop', client);
  return { studiomate: { command, args } };
};

const toml = (value: string): string => JSON.stringify(value);
/** Single quotes for a POSIX shell; paths with spaces (Application Support) stay one word. */
const shellQuote = (value: string): string =>
  /^[\w./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;

/** Examples to copy. StudioMate never edits another application's configuration. */
export function clientExamples() {
  const codex = mcpLaunch('desktop', 'Codex');
  const claudeCode = mcpLaunch('desktop', 'Claude Code');
  return {
    launch: mcpLaunch('desktop'),
    clients: [
      {
        id: 'claude-code',
        name: 'Claude Code',
        file: '.mcp.json (en la carpeta del proyecto)',
        snippet: JSON.stringify({ mcpServers: serverFor('Claude Code') }, null, 2),
        check: 'claude mcp list',
        // The same, added from a terminal instead of the file.
        command: [
          'claude mcp add studiomate --',
          ...[claudeCode.command, ...claudeCode.args].map(shellQuote),
        ].join(' '),
        verified: false,
      },
      {
        id: 'claude-desktop',
        name: 'Claude Desktop',
        file: '~/Library/Application Support/Claude/claude_desktop_config.json',
        snippet: JSON.stringify({ mcpServers: serverFor('Claude Desktop') }, null, 2),
        check: 'Reinicia Claude Desktop y busca «studiomate» en las herramientas',
        verified: false,
      },
      {
        id: 'codex',
        name: 'Codex',
        file: '~/.codex/config.toml',
        snippet: [
          '[mcp_servers.studiomate]',
          `command = ${toml(codex.command)}`,
          `args = [${codex.args.map(toml).join(', ')}]`,
        ].join('\n'),
        check: 'codex mcp list',
        verified: false,
      },
    ],
    // What these clients can do with StudioMate today.
    access: 'read Live; change requests wait for approval in StudioMate Desktop',
  };
}
