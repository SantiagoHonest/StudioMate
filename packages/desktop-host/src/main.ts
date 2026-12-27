#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { startMcpServer } from '@studiomate/mcp-server';
import { Assistant } from './assistant.js';
import { OllamaClient } from './ollama.js';
import { createMethods, handleLine } from './protocol.js';
import { StudioSession } from './session.js';

/**
 * Two roles in one binary:
 * - default: the trusted process behind StudioMate Desktop, speaking JSON lines on stdio
 *   only with the app that started it (no socket, no port);
 * - --mcp: the MCP server for external clients, which can only read real Live.
 */
function main(): void {
  const args = process.argv.slice(2);
  if (args[0] === '--mcp') {
    startMcpServer(args.slice(1));
    return;
  }
  const { values } = parseArgs({ args, options: { 'script-source': { type: 'string' } } });
  const session = new StudioSession({ scriptSource: values['script-source'] });
  const ollama = new OllamaClient();
  const methods = createMethods(session, new Assistant(session, ollama), ollama);

  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    void handleLine(methods, line).then((answer) => {
      if (answer) process.stdout.write(`${answer}\n`);
    });
  });
  // The app closing stdin means it quit: forget the pairing key and exit.
  lines.on('close', () => {
    void session.disconnect().finally(() => process.exit(0));
  });
  process.stderr.write('StudioMate host ready\n');
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Startup failed'}\n`);
  process.exitCode = 1;
}
