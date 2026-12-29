import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  detectClientConfigs,
  ExternalServer,
  mcpLaunch,
  StudioSession,
  testExternalLink,
} from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let home: string;
const realHome = process.env.HOME;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'sm-home-'));
  process.env.HOME = home; // os.homedir() follows HOME: the real settings are never read
});
afterEach(async () => {
  process.env.HOME = realHome;
  await rm(home, { recursive: true, force: true });
});

describe('external client settings, read-only', () => {
  it('says not found when a client has no settings file', () => {
    expect(detectClientConfigs()).toEqual([
      { id: 'claude-desktop', state: 'not-found' },
      { id: 'codex', state: 'not-found' },
    ]);
  });

  it('tells up to date from outdated, without returning the files', async () => {
    const claude = join(home, 'Library', 'Application Support', 'Claude');
    await mkdir(claude, { recursive: true });
    const launch = mcpLaunch('desktop', 'Claude Desktop');
    await writeFile(
      join(claude, 'claude_desktop_config.json'),
      JSON.stringify({ mcpServers: { other: { env: { KEY: 'secret' } }, studiomate: launch } }),
    );
    await mkdir(join(home, '.codex'));
    await writeFile(
      join(home, '.codex', 'config.toml'),
      '[mcp_servers.studiomate]\ncommand = "/Applications/Old.app/studiomate"\nargs = ["--mcp"]\n\n[other]\nx = 1\n',
    );
    const configs = detectClientConfigs();
    expect(configs).toEqual([
      { id: 'claude-desktop', state: 'up-to-date' },
      { id: 'codex', state: 'outdated' },
    ]);
    expect(JSON.stringify(configs)).not.toContain('secret');
  });

  it('reports broken settings as unreadable and never repairs them', async () => {
    await mkdir(join(home, '.codex'));
    await writeFile(
      join(home, '.codex', 'config.toml'),
      '[mcp_servers.studiomate]\ncommand = "x\n',
    );
    const claude = join(home, 'Library', 'Application Support', 'Claude');
    await mkdir(claude, { recursive: true });
    await writeFile(join(claude, 'claude_desktop_config.json'), '{ broken');
    expect(detectClientConfigs().map((config) => config.state)).toEqual([
      'unreadable',
      'unreadable',
    ]);
  });
});

describe('connection test (simulator)', () => {
  it('reads and proposes as an external client; the plan waits for the person', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sm-it-'));
    const session = new StudioSession({
      directory,
      simulator: () => new SimulatedAbletonAdapter(),
    });
    await session.connect('simulator');
    const server = new ExternalServer(session);
    await server.start();
    try {
      const result = await testExternalLink(directory);
      expect(result.read).toEqual({ ok: true, simulated: true, error: null });
      expect(result.proposal.ok).toBe(true);
      const plan = session.getPlan(String(result.proposal.planId));
      expect(plan).toMatchObject({ origin: 'Prueba de conexión', status: 'draft' });
      expect(session.recentExternalClients()[0]).toMatchObject({ client: 'Prueba de conexión' });
    } finally {
      server.stop();
      await session.disconnect();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('says plainly when StudioMate Desktop is not listening', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sm-it-'));
    try {
      const result = await testExternalLink(directory);
      expect(result.read.ok).toBe(false);
      expect(result.read.error).toBeTruthy();
      expect(result.proposal.ok).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
