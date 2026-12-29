// Builds StudioMate Desktop for this Mac: host binary, interface and Tauri bundle.
// Then checks the bundle carries no personal path. Usage: node scripts/build-desktop.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const home = homedir();
const desktop = join(root, 'apps/desktop');
const bundle = join(desktop, 'src-tauri/target/release/bundle');
const env = {
  ...process.env,
  PATH: `${join(home, '.cargo/bin')}:${process.env.PATH ?? ''}`,
  // Source paths of Rust crates would otherwise reveal the user name and repository location.
  // Encoded form (0x1f between flags), because the repository path may contain spaces.
  CARGO_ENCODED_RUSTFLAGS: [`--remap-path-prefix=${home}=~`, `--remap-path-prefix=${root}=.`].join(
    '\x1f',
  ),
};
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, env, stdio: 'inherit' });

run(join(root, 'node_modules/.bin/tsc'), ['-b']);
run(process.execPath, [join(root, 'scripts/build-host-binary.mjs')]);
run(join(desktop, 'node_modules/.bin/tauri'), ['build', ...process.argv.slice(2)], desktop);

// Fail if any built file mentions the home folder or the user name.
const user = home.split('/').at(-1) ?? '';
const offenders = [];
const walk = (path) => {
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path)) walk(join(path, entry));
  } else if (path.includes('.app/') && readFileSync(path).includes(user)) {
    offenders.push(path);
  }
};
walk(join(bundle, 'macos'));
if (offenders.length > 0) {
  console.error('Personal paths found in:\n' + offenders.join('\n'));
  process.exit(1);
}
console.log(`OK: no personal paths in ${join(bundle, 'macos')}`);

// Plain disk image with the app and a link to Applications. Built with hdiutil alone: the
// styled image Tauri makes needs Finder automation permission, which StudioMate does not ask for.
// Staged outside the repository: hdiutil has failed with "resource busy" on a folder inside it.
const staging = mkdtempSync(join(tmpdir(), 'studiomate-dmg-'));
const { version } = JSON.parse(readFileSync(join(desktop, 'src-tauri/tauri.conf.json'), 'utf8'));
const image = join(bundle, `StudioMate_${version}_aarch64.dmg`);
rmSync(join(bundle, 'dmg-staging'), { recursive: true, force: true });
rmSync(image, { force: true });
run('ditto', [join(bundle, 'macos/StudioMate.app'), join(staging, 'StudioMate.app')]);
symlinkSync('/Applications', join(staging, 'Applications'));
// `diskutil image` (newer macOS) builds from the folder without mounting anything; hdiutil
// -srcfolder has failed with "resource busy" while other StudioMate images were mounted.
const hasDiskutilImage = (() => {
  try {
    execFileSync('diskutil', ['image', 'create', 'from', '--help'], { stdio: 'ignore' });
    return true;
  } catch (error) {
    console.log(
      `diskutil image is not available here (${String(error).slice(0, 80)}); using hdiutil`,
    );
    return false;
  }
})();
if (hasDiskutilImage) {
  run('diskutil', [
    'image',
    'create',
    'from',
    '--format',
    'UDZO',
    '--volumeName',
    'StudioMate',
    staging,
    image,
  ]);
} else {
  // An explicit size and file system: hdiutil's own estimate fails on some APFS volumes.
  run('hdiutil', [
    'create',
    '-volname',
    'StudioMate',
    '-srcfolder',
    staging,
    '-fs',
    'HFS+',
    '-size',
    '300m',
    '-format',
    'UDZO',
    image,
  ]);
}
rmSync(staging, { recursive: true, force: true });
console.log(`Disk image: ${image}`);
