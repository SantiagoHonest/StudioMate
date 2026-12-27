#!/usr/bin/env node
import { startMcpServer } from './start.js';

try {
  startMcpServer();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Startup failed'}\n`);
  process.exitCode = 1;
}
