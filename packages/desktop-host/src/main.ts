#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { startMcpServer } from '@studiomate/mcp-server';
import { Assistant } from './assistant.js';
import { ExternalServer } from './external-server.js';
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
  const methods = createMethods(session, new Assistant(session, session.directory));
  forwardEvents(session);
  const external = new ExternalServer(session);
  external.start().catch(() => {
    process.stderr.write('External clients are not available: the socket could not open\n');
  });

  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    void handleLine(methods, line).then((answer) => {
      if (answer) process.stdout.write(`${answer}\n`);
    });
  });
  // The app closing stdin means it quit: forget the pairing key and exit.
  lines.on('close', () => {
    external.stop();
    void session.disconnect().finally(() => process.exit(0));
  });
  process.stderr.write('StudioMate host ready\n');
}

/** Events are lines without an id; the app passes them to the interface as they are. */
function forwardEvents(session: StudioSession): void {
  const write = (event: string, data: unknown = null) =>
    process.stdout.write(`${JSON.stringify({ event, data })}\n`);
  session.events.on('proposals', () => write('proposals'));
  session.events.on('plans', () => write('plans'));
  session.events.on('policy', () => write('policy'));
  session.events.on('connection', () => write('connection'));
  session.events.on('external', (data) => write('external', data));
  session.events.on('performance', () => write('performance'));
  session.events.on('assistant.delta', (data) => write('assistant.delta', data));
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Startup failed'}\n`);
  process.exitCode = 1;
}
