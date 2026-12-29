import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { OPERATIONS } from '@studiomate/contracts';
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

  it('never loads external plugins, in the contract or in the Remote Script', async () => {
    for (const operation of ['load_instrument', 'insert_effect'] as const) {
      const parsed = OPERATIONS[operation].input.safeParse({
        requestId: 'plugin-check-1',
        trackId: 'live-1',
        category: 'plugins',
        path: ['Plugins', 'Any'],
        itemName: 'Any',
      });
      expect(parsed.success).toBe(false);
    }
    const script = await readFile(
      fromRoot('packages/ableton/remote-script/StudioMateProbe/changes.py'),
      'utf8',
    );
    expect(script).toMatch(/LOADABLE_CATEGORIES = \([^)]*\)/);
    expect(/LOADABLE_CATEGORIES = \([^)]*plugins/.test(script)).toBe(false);
  });

  it('reaches the network only from the chat, and only to the chosen providers', async () => {
    const pattern = /node:(http|https|http2|dgram|tls)\b|\bfetch\s*\(|WebSocket/;
    const users = (await productionSources()).filter(({ code }) => pattern.test(code));
    expect(users.map(({ file }) => file)).toEqual(['desktop-host/provider-http.ts']);
    const code = users[0]?.code ?? '';
    expect(code.match(/fetch\(/g)).toHaveLength(1);
    expect(code).toContain("ollama: 'http://127.0.0.1:11434'");
    expect(code).toContain("openai: 'https://api.openai.com/v1'");
    expect(code).toContain("anthropic: 'https://api.anthropic.com/v1'");
    expect(code).toContain("redirect: 'error'");
    expect(code).toContain('if (!isAllowedBaseUrl(base))');
    // Models are used, never downloaded or deleted.
    const all = (await productionSources()).map((source) => source.code).join('\n');
    expect(all).not.toMatch(/api\/pull|api\/create|api\/delete/);
  });

  it('opens Unix sockets only, never a port', async () => {
    const users = (await productionSources()).filter(({ code }) => /node:net/.test(code));
    expect(users.map(({ file }) => file).sort()).toEqual([
      'ableton/bridge-client.ts',
      'desktop-host/external-server.ts',
      'mcp-server/desktop-link.ts',
    ]);
    for (const { code } of users) {
      expect(code).toMatch(/createConnection\(\{ path|listen\(\{ path \}/);
      expect(code).not.toMatch(/\bport\s*:|\bhost\s*:/);
    }
    const server = users.find(({ file }) => file === 'desktop-host/external-server.ts');
    expect(server?.code).toContain('chmodSync(path, 0o600)');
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
      'desktop-host/external-server.ts',
      'desktop-host/history.ts',
      'desktop-host/integrations.ts',
      'desktop-host/performance.ts',
      'desktop-host/policy-store.ts',
      'desktop-host/provider-settings.ts',
      'desktop-host/script-service.ts',
      'desktop-host/synthmate-import.ts',
    ]);
  });

  it('limits the Remote Script to local reads and its named changes', async () => {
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
    // Each one is a reviewed change in changes.py; a new one must be added here on purpose.
    expect([...new Set(assignments)].sort()).toEqual([
      'created_clip.name',
      'created_clip.warping',
      'created_scene.name',
      'created_track.name',
      'song.clip_trigger_quantization',
      'song.current_song_time',
      'song.loop',
      'song.loop_length',
      'song.loop_start',
      'song.metronome',
      'song.midi_recording_quantization',
      'song.signature_denominator',
      'song.signature_numerator',
      'song.tempo',
      'song.view.selected_track',
      'target_clip.loop_end',
      'target_clip.loop_start',
      'target_cue.name',
      'target_parameter.value',
      'target_scene.name',
      'target_track.arm',
      'target_track.color',
      'target_track.current_monitoring_state',
      'target_track.mute',
      'target_track.name',
      'target_track.solo',
    ]);

    // Calls that change Live: only these, and only in changes.py (installed with writes).
    const mutators =
      /\.(create_\w+|delete_\w+|duplicate_\w+|fire|undo|redo|load_item|set_data|move_\w+|stop_\w+|start_\w+|jump_\w+|tap_tempo|capture_\w+|add_new_notes|set_notes|remove_notes\w*|apply_note_modifications|set_or_delete_cue)\(/g;
    for (const { file, code: source } of sources) {
      const calls = [...new Set([...source.matchAll(mutators)].map((match) => match[1]))];
      expect(calls.sort()).toEqual(
        file === 'changes_live.py'
          ? ['capture_midi', 'set_or_delete_cue', 'stop_all_clips', 'stop_playing']
          : file === 'changes_import.py'
            ? ['add_new_notes', 'create_audio_clip', 'create_midi_clip', 'set_notes']
            : file === 'changes.py'
              ? [
                  'add_new_notes',
                  'create_audio_track',
                  'create_clip',
                  'create_midi_track',
                  'create_scene',
                  'duplicate_clip_to',
                  'duplicate_scene',
                  'fire',
                  'load_item',
                  'set_notes',
                  'start_playing',
                  'stop_playing',
                ]
              : [],
      );
    }
    // Nothing deletes, undoes or removes material.
    expect(code).not.toMatch(/\.(delete_\w+|remove_notes\w*|undo|redo|set_data)\(/);

    for (const forbidden of [
      /\bsetattr\b|\b(track|clip|scene|device|parameter)\.\w+\s*=[^=]/,
      /\beval\(|\bexec\(|__import__|subprocess|os\.system|importlib/,
      /AF_INET|urllib|http\.client|threading/,
    ]) {
      expect(code).not.toMatch(forbidden);
    }
  });
});
