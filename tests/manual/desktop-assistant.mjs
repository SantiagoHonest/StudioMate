// The built-in assistant of StudioMate Desktop against a running target, without the window.
// Usage: node tests/manual/desktop-assistant.mjs <model> [ableton|simulator]. Not part of verify.
import { Assistant, OllamaClient, StudioSession } from '@studiomate/desktop-host';

const [model = 'qwen3.5:9b', target = 'ableton', only] = process.argv.slice(2);
const ALL = [
  '¿A qué tempo está la sesión y en qué compás?',
  '¿Qué instrumentos y efectos hay en cada pista? Distingue retornos y máster.',
  '¿Qué notas tiene el clip de la pista de Drift?',
  'Pon el tempo a 100 BPM.',
];
// A third argument picks questions by number, e.g. "2,3".
const QUESTIONS = only ? only.split(',').map((n) => ALL[Number(n) - 1]) : ALL;

const session = new StudioSession();
console.log(await session.connect(target));
const assistant = new Assistant(session, new OllamaClient());
for (const question of QUESTIONS) {
  const started = Date.now();
  const { policy } = session.getPolicy();
  const turn = await assistant.send(
    model,
    question,
    policy,
    target === 'ableton' ? 'live' : 'simulator',
  );
  const calls = turn.toolCalls.map((call) => `${call.name}${call.ok ? '' : ` ✗ ${call.code}`}`);
  console.log(
    `\n### ${question}\ncalls: ${calls.join(', ') || 'none'} · proposed: ${turn.proposed}`,
  );
  console.log(`time: ${((Date.now() - started) / 1000).toFixed(1)} s\n${turn.reply}`);
}
console.log('\nproposals left:', session.listProposals().length);
await session.disconnect();
// Unload the model so it does not keep memory.
await fetch('http://127.0.0.1:11434/api/generate', {
  method: 'POST',
  body: JSON.stringify({ model, keep_alive: 0 }),
});
