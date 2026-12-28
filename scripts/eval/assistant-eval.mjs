// Runs the built-in assistant with a LOCAL Ollama model against the SIMULATOR (never Live) and
// checks, for each request, that it chose the right workflow and produced a ready plan.
// Nothing is approved and nothing reaches Ableton. Needs Ollama running and the model pulled.
// Usage: node scripts/eval/assistant-eval.mjs --model qwen3.5:9b [--repeat 1] [--out eval-results]
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Assistant, StudioSession } from '../../packages/desktop-host/dist/index.js';
import { SimulatedAbletonAdapter } from '../../packages/simulator/dist/index.js';

const { values } = parseArgs({
  options: {
    model: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    out: { type: 'string', default: 'eval-results' },
  },
});
if (!values.model) throw new Error('--model is required (an Ollama model already installed)');

/** Requests in the person's words and what a correct answer must contain. */
const CASES = [
  {
    id: 'E1',
    text: 'Prepara una sesión a 85 BPM con pistas Piano y Bajo, clips de 8 compases, y arma Piano',
    tool: 'prepare_session',
  },
  {
    id: 'E2',
    text: 'En la pista 1-MIDI pon un piano y escribe Do, Lam, Fa, Sol en 4 compases',
    tool: 'prepare_clip',
  },
  {
    id: 'E3',
    text: 'Crea una pista nueva "Keys" con una progresión original en Re menor con séptimas y buena conducción de voces',
    tool: 'prepare_chord_progression',
  },
  {
    id: 'E4',
    setup: 'clip',
    text: 'Haz 3 variaciones rítmicas del clip de la escena 1 de 1-MIDI, cada una en una escena nueva, sin tocar el original',
    tool: 'create_clip_variations',
  },
  {
    id: 'E5',
    setup: 'clip',
    text: 'Humaniza el clip de la escena 1 de la pista 1-MIDI, que suene natural',
    tool: 'humanize_clip',
  },
  {
    id: 'E6',
    text: 'Hazme un beat electrónico original de 8 compases en una pista nueva Drums, con percusión secundaria y variación cada 8 compases',
    tool: 'create_rhythm_pattern',
  },
  {
    id: 'E7',
    setup: 'clip',
    text: 'Duplica la escena 1 como una versión con menos densidad',
    tool: 'create_scene_variation',
  },
  {
    id: 'E9',
    setup: 'clip',
    text: 'Analiza las notas del clip de la escena 1 de 1-MIDI: qué acordes son y cómo se relacionan',
    tool: 'analyze_clip',
  },
  {
    id: 'E10',
    text: 'Crea una pista nueva Bajo con un sonido de bajo de la librería de Live y ármala',
    tool: 'prepare_instrument_track',
  },
];

async function runCase(testCase) {
  const directory = mkdtempSync(join(tmpdir(), 'sm-eval-'));
  try {
    const simulator = new SimulatedAbletonAdapter();
    const session = new StudioSession({ directory, simulator: () => simulator });
    await session.connect('simulator');
    await session.setProfile('assisted');
    if (testCase.setup === 'clip') {
      const outcome = await session.proposeWorkflow(
        'prepare_clip',
        { track: '1-MIDI', chords: ['Am', 'F', 'C', 'G'], bars: 4 },
        'manual',
      );
      await session.approvePlan(outcome.plan.id, outcome.plan.fingerprint);
    }
    const assistant = new Assistant(session, directory);
    const started = Date.now();
    const turn = await assistant.send({
      provider: 'ollama',
      model: values.model,
      text: testCase.text,
      turnId: testCase.id,
    });
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const tools = turn.activity.map((entry) => entry.name);
    const plan = turn.plans[0] ? session.getPlan(turn.plans[0]) : null;
    const usedTool = tools.includes(testCase.tool);
    const ok = usedTool && (testCase.tool === 'analyze_clip' ? true : plan?.ready === true);
    return {
      id: testCase.id,
      ok,
      seconds,
      expected: testCase.tool,
      tools,
      planReady: plan?.ready ?? null,
      reply: turn.reply.slice(0, 300),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const results = [];
for (let round = 0; round < Number(values.repeat); round++) {
  for (const testCase of CASES) {
    const started = Date.now();
    const result = await runCase(testCase).catch((error) => ({
      id: testCase.id,
      ok: false,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      error: String(error),
    }));
    results.push({ round, ...result });
    console.log(
      `${result.ok ? 'OK  ' : 'FAIL'} ${testCase.id} ${result.seconds ?? '-'} s  ${(result.tools ?? []).join(' → ') || result.error || ''}`,
    );
  }
}
const passed = results.filter((result) => result.ok).length;
console.log(`\n${values.model}: ${passed}/${results.length} (simulator only, nothing approved)`);
mkdirSync(values.out, { recursive: true });
const file = join(
  values.out,
  `eval-${values.model.replace(/[^\w.-]/g, '_')}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
);
writeFileSync(
  file,
  `${JSON.stringify({ model: values.model, passed, total: results.length, results }, null, 2)}\n`,
);
console.log(`Saved ${file}`);
