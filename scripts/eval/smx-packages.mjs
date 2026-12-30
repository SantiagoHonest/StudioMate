// Runs real SynthMate packages through the importer: inspection, the plan of every mode on an
// empty Live Lite set and the whole import into the simulator. Reads the packages, writes only
// into a temporary folder. Needs a previous `tsc -b`.
//   node scripts/eval/smx-packages.mjs <package.smx>...
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  inspectFile,
  previewImport,
  startImport,
  StudioSession,
} from '../../packages/desktop-host/dist/index.js';
import { SimulatedAbletonAdapter } from '../../packages/simulator/dist/index.js';

const MODES = ['hybrid', 'sound', 'editing'];
const paths = process.argv.slice(2);
if (paths.length === 0) throw new Error('Give one or more .smx paths');

async function emptyLite(home) {
  const simulator = new SimulatedAbletonAdapter({ edition: 'lite' });
  // The demo set is emptied: imports are measured on a set with nothing in it.
  simulator.tracks.length = 0;
  await mkdir(join(home, 'state'), { recursive: true });
  const session = new StudioSession({ directory: join(home, 'state'), simulator: () => simulator });
  await session.connect('simulator');
  await session.setProfile('assisted');
  return { session, simulator };
}

function describeInspection(inspection) {
  console.log(
    `${String(inspection.tempo)} BPM ${String(inspection.beatsPerBar)}/${String(inspection.denominator)} · ` +
      `${String(inspection.lengthBars)} bars · contract [${inspection.contract.join(', ')}] · ` +
      `files not ok: ${String(inspection.files.filter((f) => f.state !== 'ok').length)}/${String(inspection.files.length)}`,
  );
  console.log(
    `  sections: ${inspection.sections.map((s) => `${s.name}@${String(s.startBar)}+${String(s.bars)}`).join(' ')}`,
  );
  for (const layer of inspection.layers) {
    const stem = layer.stem ? (layer.stem.seconds * inspection.tempo) / 60 : null;
    console.log(
      `  ${layer.id} [${layer.engine}] midi ${String(layer.midi?.notes.length ?? '-')}/${String(layer.performedMidi?.notes.length ?? '-')}` +
        ` differs=${String(layer.performedDiffers)} modes=[${layer.liveModes.join(',')}] gain=${String(layer.mix?.gainDb ?? '-')}` +
        ` pan=${String(layer.mix?.pan ?? '-')} muted=${String(layer.muted)} stemBeats=${stem?.toFixed(2) ?? '-'}` +
        ` postFx=${JSON.stringify(layer.postFx)} sfz=${layer.sfz ? basename(layer.sfz) : '-'}` +
        ` clips=${String(Object.keys(layer.sectionClips).length)}`,
    );
  }
  for (const warning of inspection.warnings) console.log(`  WARNING ${warning}`);
}

async function runMode(path, mode, verbose) {
  const home = await mkdtemp(join(tmpdir(), 'sm-smx-'));
  try {
    const { session, simulator } = await emptyLite(home);
    const { plan } = await previewImport(session, path, { mode, sectionScenes: true });
    const { facts, steps } = plan;
    const count = (operation) => steps.filter((step) => step.operation === operation).length;
    console.log(
      `\n  ${mode}: ${String(facts.tracksNeeded)}/${String(facts.tracksAvailable)} tracks, ${String(steps.length)} steps` +
        ` · ${facts.layers.map((row) => `${row.id}=${row.representation}`).join(' ')}` +
        ` · faders ${String(count('set_track_volume'))} mutes ${String(count('set_track_mute'))}` +
        ` locators ${String(count('add_locator'))} scenes ${String(count('create_scene'))}` +
        ` sceneClips ${String(count('create_empty_midi_clip'))} loops ${String(count('set_clip_loop'))}`,
    );
    if (verbose) {
      for (const row of facts.layers) {
        console.log(
          `    ${row.label}: ${row.fidelity} | ${row.notes.join(' / ')} | ~ ${row.approximate.join('; ')} | x ${row.lost.join('; ')}`,
        );
      }
      console.log(`    notes: ${facts.notes.join(' / ')}`);
      console.log(`    manual: ${facts.manualSteps.join(' / ')}`);
    }
    if (facts.overLimit) {
      console.log(`    over limit: ${facts.strategies.join(' | ')}`);
      return;
    }
    const { plan: proposed } = await startImport(
      session,
      path,
      { mode, sectionScenes: true },
      home,
    );
    if (!proposed.ready)
      throw new Error(`plan not ready: ${JSON.stringify(proposed.blocker ?? proposed)}`);
    const done = await session.approvePlan(proposed.id, proposed.fingerprint);
    const failed = done.steps.filter((step) => step.status !== 'done');
    for (const step of failed.filter((step) => step.status !== 'not-run')) {
      console.log(
        `    STEP ${step.id} ${step.operation}: ${step.status} ${JSON.stringify(step.error ?? step.issues)}`,
      );
    }
    if (failed.length > 0) console.log(`    ${String(failed.length)} step(s) not applied`);
    const transport = await simulator.getTransport();
    const settings = await simulator.getSessionSettings();
    const ends = new Set();
    let clips = 0;
    for (const track of (await session.studio()).tracks) {
      for (const clip of await simulator.getArrangementClips(track.id)) {
        clips++;
        if (clip.startBeats !== 0)
          console.log(`    MISALIGNED ${track.name} at ${String(clip.startBeats)}`);
        ends.add(`${clip.isAudio ? 'audio' : 'midi'}:${String(clip.endBeats)}`);
      }
    }
    console.log(
      `    simulator: ${done.status} · ${String(transport.tempo)} BPM ${String(transport.timeSignature.numerator)}/${String(transport.timeSignature.denominator)}` +
        ` · ${String(clips)} arrangement clips from beat 0, ends ${[...ends].join(' ')}` +
        ` · locators ${settings.locators.map((l) => `${l.name}@${String(l.timeBeats)}`).join(' ')}`,
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

for (const path of paths) {
  console.log(`\n=== ${basename(path)}`);
  describeInspection(await inspectFile(path));
  for (const mode of MODES) await runMode(path, mode, mode === 'hybrid');
}
