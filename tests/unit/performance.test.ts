import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Assistant,
  createMethods,
  StudioSession,
  type ChatProvider,
  type ChatRequest,
} from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fromRoot } from '../integration/helpers.js';

let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;
let seen: ChatRequest[];
let unloaded: string[];

const provider: ChatProvider = {
  id: 'ollama',
  models: () => Promise.resolve(['local']),
  chat: (request) => {
    seen.push(request);
    request.onDelta?.('Hola'); // answers stream, like Ollama
    return Promise.resolve({ content: 'Hola', toolCalls: [] });
  },
  unload: (model) => {
    unloaded.push(model);
    return Promise.resolve();
  },
};

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-perf-'));
  simulator = new SimulatedAbletonAdapter();
  session = new StudioSession({ directory, simulator: () => simulator });
  await session.connect('simulator');
  seen = [];
  unloaded = [];
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const ask = (assistant: Assistant, force = false) =>
  assistant.send({ provider: 'ollama', model: 'local', text: 'Hola', turnId: 't', force });

describe('performance mode', () => {
  it('holds the local model back while Live plays, unless the person insists', async () => {
    const assistant = new Assistant(session, directory, () => provider);
    assistant.updatePerformance({ enabled: true });
    await simulator.applyChange(
      { kind: 'transport', action: 'play' },
      AbortSignal.timeout(1_000),
      'play-1',
    );
    expect((await simulator.getTransport()).isPlaying).toBe(true);

    const held = await ask(assistant);
    expect(held).toMatchObject({ deferred: true });
    expect(held.reply).toContain('Modo directo');
    expect(seen).toHaveLength(0); // the model was not asked

    const answered = await ask(assistant, true);
    expect(answered.deferred).toBeUndefined();
    expect(seen[0]?.local).toEqual({ threads: 4, keepAlive: null }); // fewer CPU threads
  });

  it('answers normally when Live is stopped or the mode is off, and can unload the model', async () => {
    const assistant = new Assistant(session, directory, () => provider);
    expect((await ask(assistant)).reply).toBe('Hola');
    expect(seen[0]?.local).toEqual({ threads: null, keepAlive: null });

    assistant.updatePerformance({ unloadAfterReply: true });
    await ask(assistant);
    expect(seen[1]?.local).toEqual({ threads: null, keepAlive: 0 });

    assistant.updateProvider('ollama', { model: 'local' });
    await assistant.unloadLocalModel();
    expect(unloaded).toEqual(['local']);
    // Stored only in the state folder, readable by this user only.
    expect(JSON.parse(await readFile(join(directory, 'performance.json'), 'utf8'))).toMatchObject({
      unloadAfterReply: true,
    });
  });
});

describe('the app shell forwards only known host methods', () => {
  it('lists in Rust exactly the methods the host implements', async () => {
    const rust = await readFile(fromRoot('apps/desktop/src-tauri/src/host.rs'), 'utf8');
    const block = /const METHODS: &\[&str\] = &\[([\s\S]*?)\];/.exec(rust)?.[1] ?? '';
    const listed = [...block.matchAll(/"([A-Za-z]+)"/g)].map((match) => match[1]).sort();
    const methods = Object.keys(
      createMethods(session, new Assistant(session, directory, () => provider)),
    ).sort();
    expect(listed).toEqual(methods);
  });
});
