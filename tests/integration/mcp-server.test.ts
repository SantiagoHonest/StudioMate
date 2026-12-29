import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { connect, fromRoot, SERVER } from './helpers.js';

const run = promisify(execFile);
const CLI = fromRoot('packages/cli/dist/main.js');

describe('MCP server over stdio', () => {
  it('exposes exactly the typed tools', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    // Named one by one: a new tool must be added here on purpose.
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add_locator',
      'add_notes_to_clip',
      'browse_library',
      'capture_midi',
      'create_audio_track',
      'create_empty_midi_clip',
      'create_midi_track',
      'create_scene',
      'duplicate_clip',
      'duplicate_scene',
      'fire_clip',
      'fire_scene',
      'get_arrangement_clips',
      'get_capabilities',
      'get_clip_notes',
      'get_device_parameters',
      'get_live_set',
      'get_performance_meters',
      'get_session_settings',
      'get_song_position',
      'get_studio_state',
      'get_track_details',
      'get_track_routing',
      'get_transport_state',
      'insert_effect',
      'list_tracks',
      'load_instrument',
      'rename_scene',
      'rename_track',
      'search_library',
      'select_track',
      'set_clip_loop',
      'set_device_parameter',
      'set_launch_quantization',
      'set_metronome',
      'set_record_quantization',
      'set_send_level',
      'set_song_loop',
      'set_tempo',
      'set_time_signature',
      'set_track_arm',
      'set_track_color',
      'set_track_monitoring',
      'set_track_mute',
      'set_track_pan',
      'set_track_solo',
      'set_track_volume',
      'start_playback',
      'stop_all_clips',
      'stop_playback',
      'stop_track_clips',
      'transform_clip_copy',
    ]);
    await client.close();
  });

  it('starts read-only', async () => {
    const { client, call } = await connect();
    const state = await call('get_studio_state');
    expect(JSON.parse(state.text)).toMatchObject({
      simulated: true,
      data: { permissionMode: 'read-only' },
    });
    const write = await call('set_tempo', { requestId: 'request-1', tempo: 90 });
    expect(write.isError).toBe(true);
    expect(write.text).toContain('PERMISSION_DENIED');
    await client.close();
  });

  it('writes in creative mode and deduplicates retries', async () => {
    const { client, call } = await connect(['--mode', 'creative']);
    const args = { requestId: 'request-retry', name: 'Pad' };
    await call('create_midi_track', args);
    const retry = await call('create_midi_track', args);
    expect(JSON.parse(retry.text)).toMatchObject({ ok: true, replayed: true });
    expect(JSON.parse((await call('get_live_set')).text)).toMatchObject({
      data: { trackCount: 3 },
    });
    await client.close();
  });

  it('rejects invalid arguments and unknown tools', async () => {
    const { client, call } = await connect(['--mode', 'creative']);
    const invalid = await call('set_tempo', { requestId: 'request-1', tempo: 5000 });
    expect(invalid.isError).toBe(true);
    await expect(call('run_shell', { command: 'ls' })).rejects.toThrow();
    await client.close();
  });

  it.each([
    [[]],
    [['--adapter', 'auto']],
    [['--adapter', 'simulator', '--mode', 'administration']],
    [['--adapter', 'simulator', '--mode', 'root']],
    [['--adapter', 'simulator', '--unknown-flag']],
    [['--adapter', 'ableton', '--mode', 'creative']],
    [['--adapter', 'ableton', '--edition', 'suite']],
  ])('refuses to start with %j', async (args) => {
    await expect(run(process.execPath, [SERVER, ...args])).rejects.toMatchObject({ code: 1 });
  });

  it('exits when the client closes stdin, keeping stdout clean', async () => {
    const child = spawn(process.execPath, [SERVER, '--adapter', 'simulator'], { stdio: 'pipe' });
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stdin.end();
    const code = await new Promise((resolve) => child.on('exit', resolve));
    expect(code).toBe(0);
    expect(stdout).toBe('');
  });
});

describe('CLI without AI', () => {
  it('runs a declarative workflow', async () => {
    const { stdout } = await run(process.execPath, [
      CLI,
      'run',
      fromRoot('examples/workflow.example.json'),
      '--adapter',
      'simulator',
      '--mode',
      'creative',
    ]);
    const results = stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { ok: boolean });
    expect(results).toHaveLength(4);
    expect(results.every((result) => result.ok)).toBe(true);
  });

  it('fails with a non-zero code when permission is missing', async () => {
    await expect(
      run(process.execPath, [CLI, 'call', 'set_tempo', '{"tempo":90}', '--adapter', 'simulator']),
    ).rejects.toMatchObject({ code: 1 });
  });
});
