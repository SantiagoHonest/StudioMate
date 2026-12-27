// Builds the StudioMate host as one self-contained binary (Node single executable application),
// so the packaged app runs on a Mac without Node or pnpm. Run after `pnpm build`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const work = join(root, 'apps/desktop/src-tauri/target/host-binary');
const binaries = join(root, 'apps/desktop/src-tauri/binaries');
const triple = `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-apple-darwin`;
const output = join(binaries, `studiomate-host-${triple}`);
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });

mkdirSync(work, { recursive: true });
mkdirSync(binaries, { recursive: true });

// 1. One CommonJS file with every dependency inside: nothing is downloaded at run time.
const bundle = join(work, 'host.cjs');
await build({
  entryPoints: [join(root, 'packages/desktop-host/dist/main.js')],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outfile: bundle,
  logLevel: 'warning',
  // Only used outside the packaged app, where the script folder is passed explicitly.
  logOverride: { 'empty-import-meta': 'silent' },
});

// 2. Blob injected into a copy of this Node binary, then signed ad hoc.
const config = join(work, 'sea-config.json');
const blob = join(work, 'host.blob');
// Relative paths: the blob records them, and no personal path may end up in the binary.
writeFileSync(
  config,
  JSON.stringify({ main: 'host.cjs', output: 'host.blob', disableExperimentalSEAWarning: true }),
);
execFileSync(process.execPath, ['--experimental-sea-config', config], {
  cwd: work,
  stdio: 'inherit',
});
copyFileSync(process.execPath, output);
// The official Node is universal (x86_64 + arm64): keep only this Mac's architecture.
run('lipo', [output, '-thin', process.arch === 'arm64' ? 'arm64' : 'x86_64', '-output', output]);
run('codesign', ['--remove-signature', output]);
run(join(root, 'node_modules/.bin/postject'), [
  output,
  'NODE_SEA_BLOB',
  blob,
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  '--macho-segment-name',
  'NODE_SEA',
]);
run('codesign', ['--sign', '-', '--force', output]);
console.log(`Host binary: ${output}`);
