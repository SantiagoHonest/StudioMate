// Read-only latency and stability test against a RUNNING Ableton Live. Not part of `verify`.
// Usage: node tests/manual/soak.mjs [minutes=15]
import { execFileSync } from 'node:child_process';
import { AbletonLiveAdapter } from '@studiomate/ableton';

const MINUTES = Number(process.argv[2] ?? 15);
const LATENCY_SAMPLES = 50;
const SAMPLE_EVERY_MS = 30_000;
// Longer than the bridge's 60 s idle timeout, to exercise the reconnection path.
const IDLE_PAUSE_MS = 70_000;

const live = new AbletonLiveAdapter();
const signal = () => AbortSignal.timeout(5_000);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function timed(action) {
  const start = performance.now();
  await action();
  return performance.now() - start;
}

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.floor(q * (sorted.length - 1))]?.toFixed(0);
  return `p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms (n=${sorted.length})`;
}

async function measure(
  label,
  { pause = () => 0, action = () => live.getTransport(signal()) } = {},
) {
  const values = [];
  for (let i = 0; i < LATENCY_SAMPLES; i++) {
    await sleep(pause());
    values.push(await timed(action));
  }
  console.log(`${label}: ${summary(values)}`);
}

function liveProcess() {
  const line = execFileSync('sh', ['-c', "ps -axo rss=,%cpu=,comm= | grep -E 'MacOS/Live$'"])
    .toString()
    .trim()
    .split(/\s+/);
  return { rssMb: Math.round(line[0] / 1024), cpu: Number(line[1]) };
}

console.log('## Latency');
await measure('back-to-back requests');
// A random pause removes the alignment with Live's ~100 ms display tick.
await measure('random arrival', { pause: () => Math.random() * 200 });
await measure('studio state (3 bridge requests)', {
  pause: () => Math.random() * 200,
  action: async () => {
    await live.getCapabilities(signal());
    await live.getLiveSet(signal());
    await live.getTransport(signal());
  },
});

console.log(`## Stability (${MINUTES} min, one request per second)`);
const latencies = [];
const errors = [];
const until = Date.now() + MINUTES * 60_000;
let nextSample = Date.now();
let idlePauseDone = false;
let stoppedReadings = 0;

while (Date.now() < until) {
  if (!idlePauseDone && Date.now() > until - (MINUTES * 60_000) / 2) {
    idlePauseDone = true;
    await sleep(IDLE_PAUSE_MS);
  }
  try {
    latencies.push(
      await timed(async () => {
        const { isPlaying } = await live.getTransport(signal());
        if (!isPlaying) stoppedReadings++;
      }),
    );
  } catch (error) {
    errors.push(`${new Date().toISOString()} ${error.code}: ${error.message}`);
  }
  if (Date.now() >= nextSample) {
    nextSample += SAMPLE_EVERY_MS;
    const { rssMb, cpu } = liveProcess();
    console.log(`${new Date().toISOString()} Live CPU ${cpu} %, RSS ${rssMb} MB`);
  }
  await sleep(1_000);
}

console.log(`latency: ${summary(latencies)}`);
console.log(`errors: ${errors.length}, readings with transport stopped: ${stoppedReadings}`);
errors.slice(0, 10).forEach((line) => console.log(`  ${line}`));
live.close();
