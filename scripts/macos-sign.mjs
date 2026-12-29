// Signing and verification of StudioMate.app, used by build-desktop.mjs.
//
// Ad hoc by default (identity "-"): no Apple account or service, nothing on the system changes.
// With STUDIOMATE_SIGN_IDENTITY="Developer ID Application: …" the same steps add the hardened
// runtime, a secure timestamp and the host entitlements, as notarization requires. Notarizing
// (notarytool, stapler) would be a later, separate step.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

/** Runs a tool and returns stdout + stderr (codesign reports on stderr); throws on failure. */
function tool(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed:\n${output}`);
  return output;
}

/** Every file under a folder, as sorted relative paths. */
function filesOf(folder) {
  const found = [];
  const walk = (path) => {
    for (const entry of readdirSync(path)) {
      const full = join(path, entry);
      if (statSync(full).isDirectory()) walk(full);
      else found.push(relative(folder, full));
    }
  };
  walk(folder);
  return found.sort();
}

/**
 * Paths listed in the seal's files2 dictionary. CodeResources is an XML plist; its entries are
 * <key>path</key> followed by a <dict> (hashes) or <data>, so the paths are the keys found
 * right before one of those.
 */
function sealedFiles(codeResources) {
  const xml = tool('plutil', ['-extract', 'files2', 'xml1', '-o', '-', codeResources]);
  const unescape = (text) =>
    text
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&apos;', "'")
      .replaceAll('&quot;', '"')
      .replaceAll('&amp;', '&');
  const paths = [...xml.matchAll(/<key>([^<]+)<\/key>\s*<(?:dict|data)>/g)].map((match) =>
    unescape(match[1]),
  );
  return new Set(paths);
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/**
 * Signs from the inside out, as Apple recommends: the nested executable first, then the bundle,
 * which signs the main executable and seals Info.plist and every resource. Not --deep: Apple
 * advises against signing with it; it is only used to verify.
 */
export function signApp(app, { identity, entitlements }) {
  const developerId = identity !== '-';
  const common = ['--force', '--sign', identity];
  if (developerId) common.push('--options', 'runtime', '--timestamp');

  const host = ['--identifier', 'lab.sensorium.studiomate.host'];
  if (developerId) host.push('--entitlements', entitlements);
  tool('codesign', [...common, ...host, join(app, 'Contents/MacOS/studiomate-host')]);

  tool('codesign', [...common, app]);
  console.log(`Signed ${developerId ? `with ${identity}` : 'ad hoc'}: ${app}`);
}

/**
 * Strict verification of the whole bundle, and a check that the seal lists every resource and
 * binds Info.plist (an app that is only linker-signed has neither).
 */
export function verifyApp(app) {
  tool('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]);
  for (const executable of ['studiomate-desktop', 'studiomate-host']) {
    tool('codesign', ['--verify', '--strict', join(app, 'Contents/MacOS', executable)]);
  }
  const details = tool('codesign', ['-dv', '--verbose=4', app]);
  if (!/Sealed Resources version=\d+/.test(details)) throw new Error(`No sealed resources: ${app}`);
  if (!/Info\.plist entries=\d+/.test(details)) throw new Error('Info.plist is not bound');

  // Every file of the bundle must be in the seal, except the main executable, Info.plist and
  // the signature itself (those are covered by the code directory).
  const sealed = sealedFiles(join(app, 'Contents/_CodeSignature/CodeResources'));
  const expected = filesOf(join(app, 'Contents')).filter(
    (path) =>
      path !== 'MacOS/studiomate-desktop' &&
      path !== 'Info.plist' &&
      !path.startsWith('_CodeSignature/'),
  );
  const unsealed = expected.filter((path) => !sealed.has(path));
  if (unsealed.length > 0) throw new Error(`Not sealed: ${unsealed.join(', ')}`);
  console.log(`OK: signature valid (--deep --strict), all ${expected.length} files sealed`);
}

/**
 * Mounts the image read-only and out of sight, verifies the app inside and that it is byte for
 * byte the app just signed, then unmounts only that mount.
 */
export function verifyImage(image, app) {
  const mountPoint = mkdtempSync(join(tmpdir(), 'studiomate-verify-'));
  tool('hdiutil', [
    'attach',
    '-readonly',
    '-nobrowse',
    '-noautoopen',
    '-mountpoint',
    mountPoint,
    image,
  ]);
  try {
    const inside = join(mountPoint, 'StudioMate.app');
    verifyApp(inside);
    const expected = filesOf(app);
    const actual = filesOf(inside);
    if (expected.join('\n') !== actual.join('\n')) throw new Error('The image holds other files');
    const changed = expected.filter(
      (path) => sha256(join(app, path)) !== sha256(join(inside, path)),
    );
    if (changed.length > 0) throw new Error(`Files differ in the image: ${changed.join(', ')}`);
    console.log(`OK: the app in the image is identical (${actual.length} files)`);
    // Ad hoc: "rejected" is expected; Gatekeeper only trusts Developer ID (and notarization).
    const gatekeeper = spawnSync('spctl', ['--assess', '--type', 'execute', '--verbose', inside], {
      encoding: 'utf8',
    });
    console.log(`Gatekeeper (informative): ${(gatekeeper.stderr || gatekeeper.stdout).trim()}`);
  } finally {
    tool('hdiutil', ['detach', mountPoint]);
    rmSync(mountPoint, { recursive: true, force: true });
  }
}

export const imageDigest = sha256;
