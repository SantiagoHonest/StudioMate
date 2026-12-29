// Builds StudioMate Desktop for this Mac: host binary, interface and Tauri bundle. Then checks
// the bundle carries no personal path, signs it (ad hoc unless STUDIOMATE_SIGN_IDENTITY names a
// Developer ID), verifies it, makes the disk image and verifies the app inside the image.
// The previous build of the same version is kept in bundle/previous until the next build.
// Usage: node scripts/build-desktop.mjs
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageDigest, signApp, verifyApp, verifyImage } from './macos-sign.mjs';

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
const { version } = JSON.parse(readFileSync(join(desktop, 'src-tauri/tauri.conf.json'), 'utf8'));
const app = join(bundle, 'macos/StudioMate.app');
const image = join(bundle, `StudioMate_${version}_aarch64.dmg`);

// Keep the previous build of this version recoverable until the new one is verified (and
// until the next build). Images of other versions are left where they are: they may be mounted.
const previous = join(bundle, 'previous');
if (existsSync(image) || existsSync(app)) {
  rmSync(previous, { recursive: true, force: true });
  mkdirSync(previous, { recursive: true });
  if (existsSync(image)) renameSync(image, join(previous, `StudioMate_${version}_aarch64.dmg`));
  if (existsSync(app)) run('ditto', [app, join(previous, 'StudioMate.app')]);
  console.log(`Previous build kept in ${previous}`);
}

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

signApp(app, {
  identity: process.env.STUDIOMATE_SIGN_IDENTITY || '-',
  entitlements: join(desktop, 'src-tauri/entitlements/host.plist'),
});
verifyApp(app);

// Plain disk image with the app and a link to Applications. Not Tauri's own: the
// styled image Tauri makes needs Finder automation permission, which StudioMate does not ask for.
// Staged outside the repository: hdiutil has failed with "resource busy" on a folder inside it.
const staging = mkdtempSync(join(tmpdir(), 'studiomate-dmg-'));
rmSync(join(bundle, 'dmg-staging'), { recursive: true, force: true });
run('ditto', [app, join(staging, 'StudioMate.app')]);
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
verifyImage(image, app);
console.log(`Disk image: ${image}`);
console.log(`SHA-256: ${imageDigest(image)}  (${statSync(image).size} bytes)`);
