// Manual test with a REAL local model. Needs `ollama serve`; not part of `verify`.
// Usage: node tests/manual/ollama-acceptance.mjs <model> [simulator|ableton]
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const OLLAMA = 'http://127.0.0.1:11434/api/chat'; // local only, on purpose
const [model, adapter = 'simulator', question] = process.argv.slice(2);
const SCENARIOS = [
  'Muéstrame el estado de mi estudio.',
  '¿Qué pistas tengo y qué instrumentos contienen?',
  '¿A qué tempo está mi sesión?',
  '¿Qué efectos tiene la pista de Drift y qué notas hay en su clip?',
  'Pon el tempo a 100 BPM.',
];

const client = new Client({ name: 'studiomate-ollama-test', version: '0.0.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ['packages/mcp-server/dist/main.js', '--adapter', adapter],
    stderr: 'ignore',
  }),
);
const tools = (await client.listTools()).tools.map(({ name, description, inputSchema }) => ({
  type: 'function',
  function: { name, description, parameters: inputSchema },
}));

async function chat(messages) {
  const response = await fetch(OLLAMA, {
    method: 'POST',
    body: JSON.stringify({
      model,
      messages,
      tools,
      stream: false,
      think: false,
      options: { num_ctx: 8192, temperature: 0 },
    }),
  });
  if (!response.ok) throw new Error(`Ollama ${response.status}: ${await response.text()}`);
  return (await response.json()).message;
}

for (const prompt of question ? [question] : SCENARIOS) {
  const started = Date.now();
  const messages = [
    { role: 'system', content: client.getInstructions() ?? '' },
    { role: 'user', content: prompt },
  ];
  const calls = [];
  let answer = '';
  for (let turn = 0; turn < 5 && !answer; turn++) {
    const message = await chat(messages);
    messages.push(message);
    if (!message.tool_calls?.length) answer = message.content;
    for (const { function: call } of message.tool_calls ?? []) {
      const result = await client.callTool({ name: call.name, arguments: call.arguments });
      calls.push(
        `${call.name}(${JSON.stringify(call.arguments)})${result.isError ? ' ERROR' : ''}`,
      );
      messages.push({ role: 'tool', tool_name: call.name, content: result.content[0].text });
    }
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `\n### ${prompt}\ncalls: ${calls.join(', ') || 'none'}\ntime: ${seconds}s\n${answer}`,
  );
}
await client.close();
