import { stat } from 'node:fs/promises';
import {
  bundledScriptVersion,
  destinationOf,
  findAbletonApps,
  findUserLibrary,
  inspectInstall,
  install,
  installedWithWrites,
  listBackups,
  restoreLatestBackup,
  scriptVersionIn,
  socketPath,
  uninstall,
  type InstallTarget,
} from '@studiomate/ableton';
import { StudioMateError } from '@studiomate/contracts';

/**
 * Installing, updating and removing the Remote Script from the app. Every action is explicit
 * (the interface asks first), limited to the script's own folder and reversible: the previous
 * copy always goes to the backups folder. Ableton itself and its preferences are never touched.
 */
export class ScriptService {
  constructor(
    private readonly directory: string,
    private readonly scriptSource: string | undefined,
  ) {}

  /** Everything the setup and diagnosis screens need, in one read. */
  async status() {
    const target = await this.target();
    const destination = destinationOf(target);
    const [state, withWrites, installed, bundled, apps, backups, socket] = await Promise.all([
      inspectInstall(target),
      installedWithWrites(target),
      scriptVersionIn(destination),
      bundledScriptVersion(target),
      findAbletonApps(),
      listBackups(target),
      stat(socketPath(this.directory)).then(
        () => true,
        () => false,
      ),
    ]);
    return {
      abletonApps: apps,
      userLibraryFound: await stat(target.userLibrary).then(
        () => true,
        () => false,
      ),
      state,
      withWrites,
      installedVersion: installed,
      bundledVersion: bundled,
      updateAvailable: installed !== null && bundled !== null && installed !== bundled,
      // Present while Live runs the script; it does not prove Live answers.
      bridgeSocket: socket,
      backups: backups.map(({ name, version, withWrites: writes }) => ({
        name,
        version,
        withWrites: writes,
      })),
    };
  }

  /** Read-only by default; the change files only when the person chose them. */
  async install(withWrites: boolean) {
    await install({ ...(await this.target()), withWrites });
    return this.status();
  }

  async uninstall() {
    await uninstall(await this.target());
    return this.status();
  }

  async restore(backup?: string) {
    const target = await this.target();
    if ((await inspectInstall(target)) !== 'absent') {
      throw new StudioMateError('CONFLICT', 'Uninstall the current script before restoring a copy');
    }
    await restoreLatestBackup(target, backup);
    return this.status();
  }

  private async target(): Promise<InstallTarget> {
    return {
      userLibrary: await findUserLibrary(),
      stateDir: this.directory,
      scriptSource: this.scriptSource,
    };
  }
}
