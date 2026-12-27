#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { AbletonLiveAdapter, stateDir } from '@studiomate/ableton';
import {
  Executor,
  openFileJournal,
  parseRuntimeOptions,
  ProposalStore,
  type ExecutorOptions,
} from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { createServer } from './server.js';

// stdout belongs to the protocol: all logging goes to stderr.
function start(): void {
  const { values } = parseArgs({
    options: { adapter: { type: 'string' }, mode: { type: 'string' }, edition: { type: 'string' } },
  });
  const { adapter, mode, edition } = parseRuntimeOptions(values);
  if (mode === 'administration') {
    throw new Error('Administration mode is not available in the musical MCP server');
  }

  const options: ExecutorOptions = {
    adapter:
      adapter === 'ableton' ? new AbletonLiveAdapter() : new SimulatedAbletonAdapter({ edition }),
    mode,
    audit: (record) => {
      process.stderr.write(`${JSON.stringify(record)}\n`);
    },
  };
  if (mode === 'assisted') {
    options.proposals = new ProposalStore(stateDir());
    options.journal = openFileJournal(stateDir());
  }

  // One executor per process, so duplicate protection spans every connection instance.
  const executor = new Executor(options);
  void serveStdio(() => createServer(executor));
  process.stderr.write(`StudioMate MCP ready (adapter=${adapter}, mode=${mode})\n`);
}

try {
  start();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Startup failed'}\n`);
  process.exitCode = 1;
}
