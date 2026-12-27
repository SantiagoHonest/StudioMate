#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { AbletonLiveAdapter } from '@studiomate/ableton';
import { OPERATIONS } from '@studiomate/contracts';
import { Executor, parseRuntimeOptions, type RuntimeOptions } from '@studiomate/core';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { doctor, runAbletonCommand } from './ableton-commands.js';
import { runApprovalCommand } from './approval-commands.js';
import { parseWorkflow, type Step } from './workflow.js';

const USAGE = `StudioMate CLI (no AI involved)

  studiomate operations
  studiomate call <operation> ['<json arguments>'] --adapter simulator|ableton
  studiomate run <workflow.json>                  --adapter simulator|ableton
  studiomate doctor
  studiomate ableton inspect|status|probe
  studiomate ableton install|uninstall|restore [--confirm] [--purge] [--user-library <path>]
  studiomate approvals list|approve <id>|reject <id>

Options: --mode read-only|creative  --edition lite|intro|standard|suite (simulator only)
Simulator state lives in memory: each command starts from a fresh set.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      adapter: { type: 'string' },
      mode: { type: 'string' },
      edition: { type: 'string' },
      'user-library': { type: 'string' },
      confirm: { type: 'boolean', default: false },
      purge: { type: 'boolean', default: false },
    },
  });
  const [command, target, json] = positionals;

  if (command === 'doctor') return doctor();
  if (command === 'ableton') {
    return runAbletonCommand(target ?? '', {
      userLibrary: values['user-library'],
      confirm: values.confirm,
      purge: values.purge,
    });
  }
  if (command === 'approvals') return runApprovalCommand(target ?? '', json);

  if (command === 'operations') {
    for (const [name, { effect, description }] of Object.entries(OPERATIONS)) {
      console.log(`${name} [${effect}] ${description}`);
    }
    return;
  }

  if (!target || (command !== 'call' && command !== 'run')) {
    console.log(USAGE);
    process.exitCode = command ? 1 : 0;
    return;
  }

  const steps: Step[] =
    command === 'call'
      ? [{ operation: target, args: JSON.parse(json ?? '{}') as Record<string, unknown> }]
      : parseWorkflow(await readFile(target, 'utf8'));

  await runSteps(steps, parseRuntimeOptions(values));
}

async function runSteps(steps: Step[], options: RuntimeOptions): Promise<void> {
  const { adapter: adapterName, mode, edition } = options;
  if (mode === 'assisted') {
    throw new Error('Assisted mode needs a running server; use creative or read-only here');
  }
  const ableton = adapterName === 'ableton' ? new AbletonLiveAdapter() : undefined;
  const adapter = ableton ?? new SimulatedAbletonAdapter({ edition });
  const executor = new Executor({ adapter, mode });

  try {
    for (const { operation, args } of steps) {
      const result = await executor.execute(operation, withRequestId(operation, args));
      console.log(JSON.stringify(result));
      if (!result.ok) {
        process.exitCode = 1;
        return;
      }
    }
  } finally {
    ableton?.close();
  }
}

/** A person typing commands should not have to invent ids for changes. */
function withRequestId(operation: string, args: Record<string, unknown>): Record<string, unknown> {
  const isWrite = Object.entries(OPERATIONS).some(
    ([name, { effect }]) => name === operation && effect !== 'read',
  );
  return isWrite ? { requestId: randomUUID(), ...args } : args;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Command failed');
  process.exitCode = 1;
});
