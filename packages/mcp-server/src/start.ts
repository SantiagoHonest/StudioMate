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
import { DesktopLink } from './desktop-link.js';
import { createServer, desktopRunner, executorRunner } from './server.js';

// stdout belongs to the protocol: all logging goes to stderr.
export function startMcpServer(args: string[] = process.argv.slice(2)): void {
  const { values } = parseArgs({
    args,
    options: {
      adapter: { type: 'string' },
      mode: { type: 'string' },
      edition: { type: 'string' },
      client: { type: 'string' },
    },
  });
  // Through StudioMate Desktop: its policy and its approvals decide; this process holds nothing.
  if (values.adapter === 'desktop') {
    const link = new DesktopLink(values.client ?? 'MCP');
    void serveStdio(() => createServer(desktopRunner(link), link));
    process.stderr.write('StudioMate MCP ready (through StudioMate Desktop)\n');
    return;
  }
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
  void serveStdio(() => createServer(executorRunner(executor)));
  process.stderr.write(`StudioMate MCP ready (adapter=${adapter}, mode=${mode})\n`);
}
