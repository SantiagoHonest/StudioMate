// Read-only checks against a RUNNING Ableton Live with StudioMateProbe. Not part of `verify`.
import { execFileSync } from 'node:child_process';
import { AbletonLiveAdapter } from '@studiomate/ableton';
import { BROWSER_CATEGORIES } from '@studiomate/contracts';

const live = new AbletonLiveAdapter();
const signal = () => AbortSignal.timeout(5_000);
const roundTrips = [];
const inside = {};

async function read(label, action) {
  const start = performance.now();
  try {
    const value = await action();
    roundTrips.push(performance.now() - start);
    inside[label] = Math.max(inside[label] ?? 0, live.lastElapsedMs ?? 0);
    return value;
  } catch (error) {
    return { unavailable: `${error.code}: ${error.message}` };
  }
}

const set = await read('live_set', () => live.getLiveSet(signal()));
const { tracks } = await read('tracks', () => live.listTracks(0, 50, signal()));
const ids = [...tracks.map((t) => t.id), ...set.returnTracks.map((t) => t.id)];

console.log('## Tracks, devices, clips');
for (const id of ids) {
  const track = await read('track', () => live.getTrack(id, signal()));
  console.log(
    JSON.stringify({
      name: track.name,
      type: track.type,
      devices: track.devices.map((d) => ({ name: d.name, type: d.type, chains: d.chains.length })),
      clips: track.clips,
    }),
  );
  for (const device of track.devices) {
    const page = await read('parameters', () =>
      live.getDeviceParameters(id, device.index, 0, 6, signal()),
    );
    console.log(
      `  params of ${device.name}: total ${page.total};`,
      page.parameters?.map((p) => `${p.name}=${p.value?.toFixed(2)}`).join(', '),
    );
  }
  for (const clip of track.clips) {
    const notes = await read('notes', () => live.getClipNotes(id, clip.slotIndex, 0, 16, signal()));
    console.log(`  notes in slot ${clip.slotIndex}:`, JSON.stringify(notes));
  }
}

console.log('## Browser (first level)');
for (const category of BROWSER_CATEGORIES) {
  const page = await read(`browse ${category}`, () =>
    live.browseLibrary({ category, path: [], offset: 0, limit: 8 }, signal()),
  );
  // Personal folders: report only how many entries there are.
  const names =
    category === 'user_library' ? '(hidden)' : page.items?.map((i) => i.name).join(', ');
  console.log(category, page.unavailable ?? `total ${page.total}: ${names}`);
}

const liveProcess = () =>
  execFileSync('sh', ['-c', "ps -axo rss=,%cpu=,comm= | grep -E 'MacOS/Live$'"])
    .toString()
    .trim()
    .split(/\s+/);
const sample = (label) => {
  const [rss, cpu] = liveProcess();
  console.log(`${label}: Live RSS ${(rss / 1024).toFixed(0)} MB, CPU ${cpu} %`);
};

console.log('## Performance');
await new Promise((resolve) => setTimeout(resolve, 10_000));
sample('script active, no queries (10 s)');
const until = Date.now() + 20_000;
let queries = 0;
while (Date.now() < until) {
  await read('overview', () => live.getTransport(signal()));
  queries++;
}
sample(`while querying continuously (${queries} queries in 20 s)`);
roundTrips.sort((a, b) => a - b);
const at = (q) => roundTrips[Math.floor(q * (roundTrips.length - 1))].toFixed(0);
console.log(`round trip ms: p50 ${at(0.5)}, p95 ${at(0.95)}, max ${at(1)}`);
console.log('max ms inside Live main thread:', JSON.stringify(inside));
live.close();
