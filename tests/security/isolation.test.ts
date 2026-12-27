import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { connect, fromRoot } from '../integration/helpers.js';

const run = promisify(execFile);
const GUARD = fromRoot('tests/security/no-network.mjs');

async function productionSources() {
  // Hidden folders are tool scratch space, not packages.
  const packages = (await readdir(fromRoot('packages'))).filter((name) => !name.startsWith('.'));
  const files = await Promise.all(
    packages.map(async (name) => {
      const dir = fromRoot(`packages/${name}/src`);
      const entries = (await readdir(dir)).filter((file) => file.endsWith('.ts'));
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
    ['dynamic imports', /\bimport\s*\(/],
    ['AI vendor SDKs', /@anthropic-ai|from 'openai'|from 'ollama'/],
  ])('production code has no %s', async (_label, pattern) => {
    const offenders = (await productionSources()).filter(({ code }) => pattern.test(code));
    expect(offenders.map(({ file }) => file)).toEqual([]);
  });

  it('reaches the network only for Ollama on this computer', async () => {
    const pattern = /node:(http|https|http2|dgram|tls)\b|\bfetch\s*\(|WebSocket/;
    const users = (await productionSources()).filter(({ code }) => pattern.test(code));
    expect(users.map(({ file }) => file)).toEqual(['desktop-host/ollama.ts']);
    expect(users[0]?.code).toContain("const OLLAMA = 'http://127.0.0.1:11434';");
    expect(users[0]?.code.match(/fetch\(/g)).toHaveLength(1);
    expect(users[0]?.code).toContain('fetch(`${OLLAMA}${path}`');
    expect(users[0]?.code).not.toMatch(/api\/pull|api\/create|api\/delete/);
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
      'desktop-host/history.ts',
      'desktop-host/policy-store.ts',
    ]);
  });

  it('limits the Remote Script to local reads and three named changes', async () => {
    const directory = fromRoot('packages/ableton/remote-script/StudioMateProbe');
    const files = (await readdir(directory)).filter((file) => file.endsWith('.py'));
    const sources = await Promise.all(
      files.map(async (file) => ({ file, code: await readFile(`${directory}/${file}`, 'utf8') })),
    );
    const code = sources.map((source) => source.code).join('\n');

    // Every assignment to something outside the script's own objects is a change to Live.
    const assignments = [...code.matchAll(/^\s*([\w()]+(?:\.[\w()]+)+)\s*=(?!=)/gm)]
      .map((match) => match[1] ?? '')
      .filter((target) => !/^(self|client|_Client)\./.test(target));
    expect(assignments.sort()).toEqual(['created_clip.name', 'created_track.name', 'song.tempo']);

    // Calls that change Live: only these, and only in writer.py.
    const mutators =
      /\.(create_\w+|delete_\w+|duplicate_\w+|fire|undo|redo|load_item|set_data|move_\w+|stop_\w+|start_\w+|jump_\w+|tap_tempo|capture_\w+)\(/g;
    for (const { file, code: source } of sources) {
      const calls = [...source.matchAll(mutators)].map((match) => match[1]);
      expect(calls.sort()).toEqual(
        file === 'writer.py' ? ['create_clip', 'create_midi_track'] : [],
      );
    }

    for (const forbidden of [
      /\bsetattr\b|\b(track|clip|scene|device|parameter)\.\w+\s*=[^=]/,
      /\beval\(|\bexec\(|__import__|subprocess|os\.system|importlib/,
      /AF_INET|urllib|http\.client|threading/,
    ]) {
      expect(code).not.toMatch(forbidden);
    }
  });
});
