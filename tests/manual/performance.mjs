// Local measurements of the MCP server with the simulator. Not part of `verify`.
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const SAMPLES = 200;
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['packages/mcp-server/dist/main.js', '--adapter', 'simulator'],
  stderr: 'ignore',
});
const client = new Client({ name: 'studiomate-perf', version: '0.0.0' });

const startedAt = performance.now();
await client.connect(transport);
console.log(`startup + handshake: ${(performance.now() - startedAt).toFixed(0)} ms`);

const latencies = [];
for (let i = 0; i < SAMPLES; i++) {
  const start = performance.now();
  await client.callTool({ name: 'get_studio_state', arguments: {} });
  latencies.push(performance.now() - start);
}
latencies.sort((a, b) => a - b);
const at = (q) => latencies[Math.floor(q * (SAMPLES - 1))].toFixed(2);
console.log(`get_studio_state x${SAMPLES}: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms`);

await new Promise((resolve) => setTimeout(resolve, 10_000));
const usage = execFileSync('ps', ['-o', 'rss=,%cpu=', '-p', String(transport.pid)])
  .toString()
  .trim()
  .split(/\s+/);
console.log(`after 10 s idle: RSS ${(usage[0] / 1024).toFixed(0)} MB, CPU ${usage[1]} %`);
await client.close();
