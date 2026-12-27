import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { connect, fromRoot } from '../integration/helpers.js';

const run = promisify(execFile);
const GUARD = fromRoot('tests/security/no-network.mjs');

async function productionSources() {
  const packages = await readdir(fromRoot('packages'));
  const files = await Promise.all(
    packages.map(async (name) => {
      const dir = fromRoot(`packages/${name}/src`);
      const entries = await readdir(dir);
      return Promise.all(
        entries.map(async (file) => ({
          file: `${name}/${file}`,
          code: await readFile(`${dir}/${file}`, 'utf8'),
        })),
      );
    }),
  );
  return files.flat();
}

describe('offline and credential-free operation', () => {
  it('proves the network guard actually blocks', async () => {
    await expect(
      run(process.execPath, ['--import', GUARD, '-e', 'fetch("http://127.0.0.1")']),
    ).rejects.toMatchObject({ code: 70 });
  });

  it('serves a full session with network blocked and an empty environment', async () => {
    // The MCP stdio transport only passes a minimal environment (no API keys or tokens).
    const { client, call } = await connect(['--mode', 'creative'], ['--import', GUARD]);
    expect((await call('get_studio_state')).isError).toBe(false);
    expect((await call('create_midi_track', { requestId: 'request-offline' })).isError).toBe(false);
    await client.close();
  });
});

describe('forbidden capabilities', () => {
  it.each([
    ['process execution', /child_process|node:worker_threads/],
    ['dynamic code', /\beval\s*\(|new Function|node:vm/],
    ['internet protocols', /node:(http|https|http2|dgram|tls)\b|\bfetch\s*\(|WebSocket/],
    ['dynamic imports', /\bimport\s*\(/],
    ['AI vendor SDKs', /@anthropic-ai|from 'openai'|from 'ollama'/],
  ])('production code has no %s', async (_label, pattern) => {
    const offenders = (await productionSources()).filter(({ code }) => pattern.test(code));
    expect(offenders.map(({ file }) => file)).toEqual([]);
  });

  it('only the Ableton bridge opens a socket, and only a Unix one', async () => {
    const users = (await productionSources()).filter(({ code }) => /node:net/.test(code));
    expect(users.map(({ file }) => file)).toEqual(['ableton/bridge-client.ts']);
    expect(users[0]?.code).toContain('createConnection({ path:');
    expect(users[0]?.code).not.toMatch(/\bport\s*:|\bhost\s*:|createServer/);
  });

  it('limits file access to known modules', async () => {
    const users = (await productionSources()).filter(({ code }) => /node:fs/.test(code));
    expect(users.map(({ file }) => file).sort()).toEqual([
      'ableton/bridge-client.ts',
      'ableton/installer.ts',
      'cli/ableton-commands.ts',
      'cli/main.ts',
      'core/approvals.ts',
      'core/journal.ts',
    ]);
  });

  it('keeps the Remote Script read-only and local', async () => {
    const directory = fromRoot('packages/ableton/remote-script/StudioMateProbe');
    const files = (await readdir(directory)).filter((file) => file.endsWith('.py'));
    const code = (
      await Promise.all(files.map((file) => readFile(`${directory}/${file}`, 'utf8')))
    ).join('\n');

    for (const forbidden of [
      /\b(create|delete|duplicate)_(midi|audio|clip|scene|track|return|device)/,
      /\b(start|stop|continue)_playing|\.fire\(|\.undo\(|\.redo\(|load_item|set_data/,
      /\bsetattr\b|\b(song|track|clip|scene|device|parameter)\.\w+\s*=[^=]/,
      /\beval\(|\bexec\(|__import__|subprocess|os\.system|importlib/,
      /AF_INET|urllib|http\.client|threading/,
    ]) {
      expect(code).not.toMatch(forbidden);
    }
  });
});
