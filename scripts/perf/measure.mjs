// Samples CPU and memory of Live, StudioMate and Ollama, plus system memory pressure and swap,
// for one phase of the performance protocol (A–G, docs/performance/PERFORMANCE_PROTOCOL.md).
// Read-only: it runs ps, sysctl and memory_pressure; it changes nothing and sends nothing.
// Usage: node scripts/perf/measure.mjs --phase A --seconds 60 [--out perf-results]
//        [--live-meter]   also asks StudioMateProbe 0.4 for Live's own CPU meter
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    phase: { type: 'string', default: 'X' },
    seconds: { type: 'string', default: '60' },
    interval: { type: 'string', default: '1' },
    out: { type: 'string', default: 'perf-results' },
    'live-meter': { type: 'boolean', default: false },
  },
});
const seconds = Number(values.seconds);
const interval = Number(values.interval);
if (!(seconds > 0 && interval > 0)) throw new Error('--seconds and --interval must be positive');

/** Processes by role: matched on the executable name, never on arguments. */
const ROLES = [
  ['live', /^Live$|Ableton Live/],
  ['studiomate', /studiomate-host|StudioMate$/],
  ['ollama', /^ollama$|ollama_llama_server|llama-server/],
];

function processes() {
  const text = execFileSync('ps', ['-A', '-o', 'pid=,pcpu=,rss=,comm='], { encoding: 'utf8' });
  const totals = Object.fromEntries(ROLES.map(([role]) => [role, { cpu: 0, rssMb: 0, count: 0 }]));
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!match) continue;
    const name = match[4].split('/').at(-1) ?? '';
    const role = ROLES.find(([, pattern]) => pattern.test(name))?.[0];
    if (!role) continue;
    totals[role].cpu += Number(match[2]);
    totals[role].rssMb += Number(match[3]) / 1024;
    totals[role].count += 1;
  }
  return totals;
}

/** memory_pressure is part of macOS; if it is missing the value is reported as unknown. */
function memoryFreePercent() {
  try {
    const pressure = execFileSync('memory_pressure', ['-Q'], { encoding: 'utf8' });
    return Number(/free percentage: (\d+)%/.exec(pressure)?.[1] ?? NaN);
  } catch {
    return null;
  }
}

function system() {
  const swap = execFileSync('sysctl', ['-n', 'vm.swapusage'], { encoding: 'utf8' });
  const used = /used = ([\d.]+)M/.exec(swap)?.[1];
  const freePercent = memoryFreePercent();
  const load = execFileSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' });
  return {
    swapUsedMb: used ? Number(used) : null,
    memoryFreePercent: freePercent,
    loadAverage1m: Number(/\{\s*([\d.]+)/.exec(load)?.[1] ?? NaN),
  };
}

async function liveMeter() {
  if (!values['live-meter']) return null;
  try {
    const { BridgeClient, stateDir } = await import('../../packages/ableton/dist/index.js');
    const client = new BridgeClient(stateDir());
    // Any object answer is accepted here: this is a measurement, not a contract.
    const anything = { safeParse: (data) => ({ success: true, data }) };
    const result = await client.request('performance', {}, anything, AbortSignal.timeout(1_000));
    client.close();
    return result;
  } catch {
    return null; // script older than 0.4, or Live closed: the rest still counts
  }
}

const cores = Number(execFileSync('sysctl', ['-n', 'hw.ncpu'], { encoding: 'utf8' }));
const samples = [];
const started = Date.now();
while (Date.now() - started < seconds * 1000) {
  samples.push({
    t: Math.round((Date.now() - started) / 100) / 10,
    ...processes(),
    system: system(),
    liveMeter: await liveMeter(),
  });
  await new Promise((resolve) => setTimeout(resolve, interval * 1000));
}

const stat = (pick) => {
  const list = samples
    .map(pick)
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => a - b);
  return {
    mean: Math.round((list.reduce((sum, value) => sum + value, 0) / list.length) * 10) / 10,
    p95: sorted[Math.floor(sorted.length * 0.95)] ?? sorted.at(-1),
    max: sorted.at(-1),
  };
};
const summary = {
  phase: values.phase,
  seconds,
  cores,
  note: 'ps CPU is per process, 100% = one core. Live meter (if any) is Live’s own audio CPU.',
  cpu: Object.fromEntries(ROLES.map(([role]) => [role, stat((sample) => sample[role].cpu)])),
  memoryMb: Object.fromEntries(ROLES.map(([role]) => [role, stat((sample) => sample[role].rssMb)])),
  swapUsedMb: stat((sample) => sample.system.swapUsedMb),
  memoryFreePercent: stat((sample) => sample.system.memoryFreePercent),
  loadAverage1m: stat((sample) => sample.system.loadAverage1m),
  liveCpuMeter: stat((sample) => sample.liveMeter?.averageCpu ?? null),
};

mkdirSync(values.out, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(values.out, `phase-${values.phase}-${stamp}.json`);
writeFileSync(file, `${JSON.stringify({ summary, samples }, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
console.log(`Saved ${file}`);
