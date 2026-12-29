import { createHash, randomBytes } from 'node:crypto';
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioMateError } from '@studiomate/contracts';
import { tokenPath } from './paths.js';

export const SCRIPT_NAME = 'StudioMateProbe';
const MANIFEST = '.studiomate-manifest.json';
const WRITER = 'writer.py';
/** Files installed only with --with-writes: authorization, the changes and their checks. */
export const WRITE_FILES = [
  WRITER,
  'changes.py',
  'changes_live.py',
  'changes_import.py',
  'checks.py',
];

/** Resolved lazily: a bundled app passes its own resource folder instead. */
const defaultSource = (): string =>
  fileURLToPath(new URL(`../remote-script/${SCRIPT_NAME}/`, import.meta.url));

export interface InstallTarget {
  userLibrary: string;
  stateDir: string;
  /** Include writer.py. Default: keep what is installed, or read-only for a new install. */
  withWrites?: boolean | undefined;
  /** Folder holding the script files; defaults to the copy in this package. */
  scriptSource?: string | undefined;
}

export type InstallState = 'absent' | 'installed' | 'outdated' | 'modified' | 'foreign';

export interface InstallPlan {
  destination: string;
  state: InstallState;
  files: string[];
  actions: string[];
}

/** Reads the User Library location from Live's own settings; falls back to the macOS default. */
export async function findUserLibrary(home: string = homedir()): Promise<string> {
  const preferences = join(home, 'Library', 'Preferences', 'Ableton');
  const versions = await readdir(preferences).catch(() => [] as string[]);
  for (const version of versions.sort().reverse()) {
    const config = await readFile(join(preferences, version, 'Library.cfg'), 'utf8').catch(
      () => '',
    );
    const block = /<UserLibrary>[\s\S]*?<\/UserLibrary>/.exec(config)?.[0] ?? '';
    const name = /<ProjectName Value="([^"]+)"/.exec(block)?.[1];
    const path = /<ProjectPath Value="([^"]+)"/.exec(block)?.[1];
    if (name && path) return join(path, name);
  }
  return join(home, 'Music', 'Ableton', 'User Library');
}

export const destinationOf = ({ userLibrary }: InstallTarget): string =>
  join(userLibrary, 'Remote Scripts', SCRIPT_NAME);

export async function planInstall(target: InstallTarget): Promise<InstallPlan> {
  const destination = destinationOf(target);
  const state = await inspectInstall(target);
  const files = await sourceFiles(target, await wantsWrites(target));
  const actions: string[] = [];

  if (state === 'foreign') {
    actions.push('Refuse: that folder exists and was not created by StudioMate');
  } else if (state === 'installed') {
    actions.push('Nothing to copy: already up to date');
  } else {
    if (state !== 'absent') actions.push('Back up the current StudioMate script');
    actions.push(`Copy ${files.length} files to ${destination}`);
  }
  actions.push(`Create an access token in ${tokenPath(target.stateDir)} if missing`);
  return { destination, state, files, actions };
}

export async function inspectInstall(target: InstallTarget): Promise<InstallState> {
  const destination = destinationOf(target);
  const stats = await lstat(destination).catch(() => null);
  if (!stats) return 'absent';

  const manifest = await readManifest(destination);
  if (!stats.isDirectory() || !manifest) return 'foreign';

  for (const [file, hash] of Object.entries(manifest)) {
    if ((await hashFile(join(destination, file)).catch(() => null)) !== hash) return 'modified';
  }
  const source = sourceOf(target);
  const expected = await hashAll(source, await sourceFiles(target, await wantsWrites(target)));
  return JSON.stringify(expected) === JSON.stringify(manifest) ? 'installed' : 'outdated';
}

export async function install(target: InstallTarget): Promise<InstallPlan> {
  const plan = await planInstall(target);
  if (plan.state === 'foreign') {
    throw new StudioMateError('CONFLICT', `${plan.destination} was not created by StudioMate`);
  }

  await ensureToken(target.stateDir);
  if (plan.state === 'installed') return plan;
  if (plan.state !== 'absent') await backUp(target);

  await mkdir(plan.destination, { recursive: true });
  for (const file of plan.files) {
    await cp(join(sourceOf(target), file), join(plan.destination, file));
  }
  const manifest = await hashAll(sourceOf(target), plan.files);
  await writeFile(join(plan.destination, MANIFEST), JSON.stringify(manifest, null, 2));

  if ((await inspectInstall(target)) !== 'installed') {
    throw new StudioMateError('INTERNAL', 'Installed files do not match their checksums');
  }
  return plan;
}

/** Moves the script out of Live's folder; it stays recoverable in the backups directory. */
export async function uninstall(target: InstallTarget): Promise<string | null> {
  const state = await inspectInstall(target);
  if (state === 'absent') return null;
  if (state === 'foreign') {
    throw new StudioMateError('CONFLICT', 'That folder was not created by StudioMate');
  }
  return backUp(target);
}

/** Deletes everything StudioMate keeps privately, including backups. Irreversible. */
export async function purgeState({ stateDir }: InstallTarget): Promise<void> {
  // Only known entries: never a blind recursive delete of a configurable directory.
  const entries = [
    'token',
    'probe-status.json',
    'run',
    'backups',
    'proposals',
    'journal.jsonl',
    'history.jsonl',
    'desktop-policy.json',
  ];
  for (const entry of entries) await rm(join(stateDir, entry), { recursive: true, force: true });
  await rmdir(stateDir).catch(() => undefined); // kept if it holds anything else
}

export interface Backup {
  name: string;
  /** Script version found in the copy, if readable. */
  version: string | null;
  withWrites: boolean;
}

/** Copies kept by install and uninstall, oldest first. */
export async function listBackups({ stateDir }: InstallTarget): Promise<Backup[]> {
  const directory = join(stateDir, 'backups');
  const names = (await readdir(directory).catch(() => [] as string[])).sort();
  return Promise.all(
    names.map(async (name) => {
      const files = await readdir(join(directory, name)).catch(() => [] as string[]);
      const init = await readFile(join(directory, name, '__init__.py'), 'utf8').catch(() => '');
      const version = /SCRIPT_VERSION = "([^"]+)"/.exec(init)?.[1] ?? null;
      return { name, version, withWrites: files.includes(WRITER) };
    }),
  );
}

/**
 * Puts a backup back in Live's folder: the one named, or else the most recent. After an
 * uninstall, the most recent copy is the script just removed.
 */
export async function restoreLatestBackup(target: InstallTarget, name?: string): Promise<string> {
  if ((await inspectInstall(target)) !== 'absent') {
    throw new StudioMateError('CONFLICT', 'Uninstall the current script before restoring');
  }
  const backups = (await listBackups(target)).map((backup) => backup.name);
  const chosen = name ?? backups.at(-1);
  if (!chosen || !backups.includes(chosen)) {
    throw new StudioMateError('NOT_FOUND', 'There is no such backup to restore');
  }

  await mkdir(dirname(destinationOf(target)), { recursive: true });
  await cp(join(target.stateDir, 'backups', chosen), destinationOf(target), { recursive: true });
  return chosen;
}

async function backUp(target: InstallTarget): Promise<string> {
  const destination = destinationOf(target);
  const backup = join(target.stateDir, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(dirname(backup), { recursive: true, mode: 0o700 });
  // __pycache__ is generated by Live and not worth keeping.
  await rm(join(destination, '__pycache__'), { recursive: true, force: true });
  await rename(destination, backup).catch(async () => {
    await cp(destination, backup, { recursive: true }); // the library may be on another volume
    await rm(destination, { recursive: true });
  });
  return backup;
}

async function ensureToken(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700); // it may already exist with wider permissions
  await writeFile(tokenPath(directory), randomBytes(32).toString('hex'), {
    mode: 0o600,
    flag: 'wx',
  }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  });
  await chmod(tokenPath(directory), 0o600);
}

/** Whether the installed copy can write: its manifest lists writer.py. */
export async function installedWithWrites(target: InstallTarget): Promise<boolean | null> {
  const manifest = await readManifest(destinationOf(target));
  return manifest ? WRITER in manifest : null;
}

async function wantsWrites(target: InstallTarget): Promise<boolean> {
  return target.withWrites ?? (await installedWithWrites(target)) ?? false;
}

const sourceOf = (target: InstallTarget): string => target.scriptSource ?? defaultSource();

async function sourceFiles(target: InstallTarget, withWrites: boolean): Promise<string[]> {
  return (await readdir(sourceOf(target)))
    .filter((file) => file.endsWith('.py') && (withWrites || !WRITE_FILES.includes(file)))
    .sort();
}

async function hashFile(path: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

async function hashAll(directory: string, files: string[]): Promise<Record<string, string>> {
  const entries = await Promise.all(
    files.map(async (file) => [file, await hashFile(join(directory, file))] as const),
  );
  return Object.fromEntries(entries);
}

async function readManifest(directory: string): Promise<Record<string, string> | null> {
  try {
    return JSON.parse(await readFile(join(directory, MANIFEST), 'utf8')) as Record<string, string>;
  } catch {
    return null;
  }
}

/** Script version written in a folder's __init__.py, if readable. */
export async function scriptVersionIn(folder: string): Promise<string | null> {
  const init = await readFile(join(folder, '__init__.py'), 'utf8').catch(() => '');
  return /SCRIPT_VERSION = "([^"]+)"/.exec(init)?.[1] ?? null;
}

/** The version this StudioMate would install. */
export const bundledScriptVersion = (target: InstallTarget): Promise<string | null> =>
  scriptVersionIn(sourceOf(target));

export interface AbletonApp {
  name: string;
  version: string | null;
}

/** Ableton Live applications in /Applications, by name and version. Reads only. */
export async function findAbletonApps(applications = '/Applications'): Promise<AbletonApp[]> {
  const names = (await readdir(applications).catch(() => [] as string[])).filter((name) =>
    /^Ableton Live .*\.app$/.test(name),
  );
  return Promise.all(
    names.map(async (name) => {
      const plist = await readFile(
        join(applications, name, 'Contents', 'Info.plist'),
        'utf8',
      ).catch(() => '');
      const version =
        /CFBundleShortVersionString<\/key>\s*<string>([^<]+)/.exec(plist)?.[1] ?? null;
      return { name: name.replace(/\.app$/, ''), version };
    }),
  );
}
