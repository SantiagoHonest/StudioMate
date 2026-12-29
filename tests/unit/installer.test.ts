import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  destinationOf,
  findUserLibrary,
  inspectInstall,
  install,
  installedWithWrites,
  listBackups,
  planInstall,
  restoreLatestBackup,
  tokenPath,
  purgeState,
  uninstall,
  WRITE_FILES,
  type InstallTarget,
} from '@studiomate/ableton';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT_SOURCE = join(
  import.meta.dirname,
  '../../packages/ableton/remote-script/StudioMateProbe',
);
const scriptFiles = async (): Promise<string[]> =>
  (await readdir(SCRIPT_SOURCE)).filter((file) => file.endsWith('.py')).sort();

let root: string;
let target: InstallTarget;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'sm-'));
  target = { userLibrary: join(root, 'User Library'), stateDir: join(root, 'state') };
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('Remote Script installer', () => {
  it('copies every script file, and the change files only with writes', async () => {
    const all = await scriptFiles();
    await install(target);
    const readOnly = (await readdir(destinationOf(target))).filter((file) => file.endsWith('.py'));
    expect(readOnly.sort()).toEqual(all.filter((file) => !WRITE_FILES.includes(file)));
    expect(readOnly).toContain('live_state.py');

    await install({ ...target, withWrites: true });
    const withWrites = (await readdir(destinationOf(target))).filter((file) =>
      file.endsWith('.py'),
    );
    expect(withWrites.sort()).toEqual(all);
  });

  it('bundles every script file in the desktop app', async () => {
    const config = JSON.parse(
      await readFile(
        join(import.meta.dirname, '../../apps/desktop/src-tauri/tauri.conf.json'),
        'utf8',
      ),
    ) as { bundle: { resources: Record<string, string> } };
    const bundled = Object.values(config.bundle.resources)
      .filter((path) => path.startsWith('remote-script/StudioMateProbe/'))
      .map((path) => path.slice('remote-script/StudioMateProbe/'.length))
      .sort();
    expect(bundled).toEqual(await scriptFiles());
  });

  it('installs read-only by default and adds writes only when asked', async () => {
    await install(target);
    expect(await readdir(destinationOf(target))).not.toContain('writer.py');
    expect(await installedWithWrites(target)).toBe(false);

    await install({ ...target, withWrites: true });
    expect(await readdir(destinationOf(target))).toContain('writer.py');
    expect(await inspectInstall(target)).toBe('installed'); // keeps the installed flavor

    await install({ ...target, withWrites: false }); // back to read-only, with a backup
    expect(await installedWithWrites(target)).toBe(false);
    expect((await readdir(join(target.stateDir, 'backups'))).length).toBe(2);

    // The first copy (read-only) can be brought back by name, not just the latest one.
    const [first] = await listBackups(target);
    expect(first).toMatchObject({ withWrites: false, version: expect.any(String) as string });
    await uninstall(target);
    expect(await restoreLatestBackup(target, first?.name)).toBe(first?.name);
    expect(await installedWithWrites(target)).toBe(false);
    await uninstall(target);
    await expect(restoreLatestBackup(target, 'no-such-backup')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('plans without writing anything', async () => {
    expect((await planInstall(target)).state).toBe('absent');
    await expect(readdir(root)).resolves.toEqual([]);
  });

  it('installs, verifies, uninstalls and restores', async () => {
    await install(target);
    expect(await inspectInstall(target)).toBe('installed');
    expect((await stat(tokenPath(target.stateDir))).mode & 0o777).toBe(0o600);

    const backup = await uninstall(target);
    expect(backup).toContain('backups');
    expect(await inspectInstall(target)).toBe('absent');

    await restoreLatestBackup(target);
    expect(await inspectInstall(target)).toBe('installed');
  });

  it('restricts the token and can remove every trace', async () => {
    await mkdir(target.stateDir, { recursive: true, mode: 0o755 });
    await writeFile(tokenPath(target.stateDir), 'a'.repeat(64), { mode: 0o644 });
    await install(target);
    expect((await stat(target.stateDir)).mode & 0o777).toBe(0o700);
    expect((await stat(tokenPath(target.stateDir))).mode & 0o777).toBe(0o600);

    await uninstall(target);
    await purgeState(target);
    await expect(stat(target.stateDir)).rejects.toThrow();
  });

  it('backs up a locally modified script before replacing it', async () => {
    await install(target);
    await appendFile(join(destinationOf(target), 'reader.py'), '# local change\n');
    expect(await inspectInstall(target)).toBe('modified');
    await install(target);
    expect(await readdir(join(target.stateDir, 'backups'))).toHaveLength(1);
  });

  it('never touches a folder it did not create', async () => {
    await mkdir(destinationOf(target), { recursive: true });
    await writeFile(join(destinationOf(target), '__init__.py'), 'third party');
    expect(await inspectInstall(target)).toBe('foreign');
    await expect(install(target)).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(uninstall(target)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('reads the User Library location from Live settings', async () => {
    const preferences = join(root, 'Library', 'Preferences', 'Ableton', 'Live 12.4');
    await mkdir(preferences, { recursive: true });
    await writeFile(
      join(preferences, 'Library.cfg'),
      '<UserLibrary><ProjectName Value="My Lib" /><ProjectPath Value="/Volumes/Audio" /></UserLibrary>',
    );
    expect(await findUserLibrary(root)).toBe('/Volumes/Audio/My Lib');
  });
});
