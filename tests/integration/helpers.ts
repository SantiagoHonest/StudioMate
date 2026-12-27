import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/client/stdio';

export const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

export const SERVER = fromRoot('packages/mcp-server/dist/main.js');

export async function connect(
  serverArgs: string[] = [],
  nodeArgs: string[] = [],
  env: Record<string, string> = {},
  adapter = 'simulator',
) {
  const client = new Client({ name: 'studiomate-tests', version: '0.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [...nodeArgs, SERVER, '--adapter', adapter, ...serverArgs],
    env: { ...getDefaultEnvironment(), ...env },
    stderr: 'pipe',
  });
  await client.connect(transport);

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await client.callTool({ name, arguments: args });
    const [content] = response.content;
    const text = content?.type === 'text' ? content.text : '';
    return { isError: response.isError === true, text };
  };

  return { client, call };
}
