import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AbletonLiveAdapter,
  destinationOf,
  findUserLibrary,
  inspectInstall,
  install,
  installedWithWrites,
  listBackups,
  planInstall,
  purgeState,
  restoreLatestBackup,
  socketPath,
  stateDir,
  tokenPath,
  uninstall,
  type InstallTarget,
} from '@studiomate/ableton';

export interface AbletonFlags {
  userLibrary?: string | undefined;
  confirm: boolean;
  /** With uninstall: also delete token, status and backups. */
  purge?: boolean;
  /** With install: true adds writer.py, false installs the read-only script. */
  withWrites?: boolean | undefined;
  /** With restore: name of the backup (see inspect); default the most recent. */
  backup?: string | undefined;
}

export async function runAbletonCommand(command: string, flags: AbletonFlags): Promise<void> {
  const target: InstallTarget = {
    userLibrary: flags.userLibrary ?? (await findUserLibrary()),
    stateDir: stateDir(),
    withWrites: flags.withWrites,
  };

  switch (command) {
    case 'inspect':
      return inspect(target);
    case 'status':
      return status(target);
    case 'install':
      return installCommand(target, flags.confirm);
    case 'uninstall':
      return uninstallCommand(target, flags);
    case 'restore':
      print(
        flags.confirm
          ? { restored: await restoreLatestBackup(target, flags.backup) }
          : { dryRun: true, wouldRestoreTo: destinationOf(target) },
      );
      return;
    case 'probe':
      return probe();
    default:
      throw new Error('Use: ableton inspect|status|install|uninstall|restore|probe');
  }
}

export async function doctor(): Promise<void> {
  console.log(`Node ${process.versions.node}, ${process.platform} ${process.arch}`);
  await runAbletonCommand('status', { confirm: false });
}

async function inspect(target: InstallTarget): Promise<void> {
  const app = '/Applications/Ableton Live 12 Lite.app';
  const plist = await readFile(join(app, 'Contents', 'Info.plist'), 'utf8').catch(() => '');
  const version = /CFBundleShortVersionString<\/key>\s*<string>([^<]+)/.exec(plist)?.[1];
  print({
    liveLite: plist ? { path: app, version } : 'not found at the default location',
    userLibrary: target.userLibrary,
    userLibraryExists: await exists(target.userLibrary),
    remoteScript: destinationOf(target),
    installState: await inspectInstall(target),
    installedWithWrites: await installedWithWrites(target),
    backups: await listBackups(target),
  });
}

async function status(target: InstallTarget): Promise<void> {
  const token = await stat(tokenPath(target.stateDir)).catch(() => null);
  const probeStatus = await readFile(join(target.stateDir, 'probe-status.json'), 'utf8').catch(
    () => null,
  );
  print({
    installState: await inspectInstall(target),
    remoteScript: destinationOf(target),
    tokenPermissions: token ? (token.mode & 0o777).toString(8) : 'missing',
    socket: (await exists(socketPath(target.stateDir))) ? 'present' : 'absent',
    bridge: await handshake(),
    lastProbeLoad: probeStatus ? (JSON.parse(probeStatus) as unknown) : null,
  });
}

async function handshake(): Promise<string> {
  const adapter = new AbletonLiveAdapter();
  try {
    const { liveVersion } = await adapter.getCapabilities(AbortSignal.timeout(2_000));
    return `connected to Live ${liveVersion ?? '(version not reported)'}`;
  } catch (error) {
    return error instanceof Error ? error.message : 'unreachable';
  } finally {
    adapter.close();
  }
}

async function probe(): Promise<void> {
  const adapter = new AbletonLiveAdapter();
  try {
    print(await adapter.probe(AbortSignal.timeout(5_000)));
  } finally {
    adapter.close();
  }
}

async function installCommand(target: InstallTarget, confirm: boolean): Promise<void> {
  if (!confirm) {
    print({ dryRun: true, ...(await planInstall(target)), next: 'Repeat with --confirm' });
    return;
  }
  const plan = await install(target);
  const writes = await installedWithWrites(target);
  print({
    installed: plan.destination,
    flavor: writes ? 'read and paired writes' : 'read-only',
    next: 'Restart Live and select StudioMateProbe',
  });
}

async function uninstallCommand(target: InstallTarget, flags: AbletonFlags): Promise<void> {
  const alsoDeletes = flags.purge ? target.stateDir : undefined;
  if (!flags.confirm) {
    print({ dryRun: true, wouldRemove: destinationOf(target), alsoDeletes });
    return;
  }
  const backup = await uninstall(target);
  if (flags.purge) await purgeState(target);
  print(flags.purge ? { removed: true, deleted: target.stateDir } : { backup });
}

const exists = (path: string): Promise<boolean> =>
  access(path, constants.F_OK).then(
    () => true,
    () => false,
  );

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}
