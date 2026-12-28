import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Assistant,
  createMethods,
  handleLine,
  StudioSession,
  type ChatMessage,
  type OllamaClient,
} from '@studiomate/desktop-host';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-'));
  simulator = new SimulatedAbletonAdapter();
  session = new StudioSession({ directory, simulator: () => simulator });
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const tempo = async () => (await simulator.getTransport()).tempo;

describe('StudioMate Desktop session', () => {
  it('needs an explicit target and never falls back to the simulator', async () => {
    expect(await session.status()).toMatchObject({ target: null, connected: false });
    await expect(session.studio()).rejects.toMatchObject({ code: 'DISCONNECTED' });

    const live = await session.connect('ableton');
    expect(live).toMatchObject({ target: 'ableton', connected: false, simulated: false });

    expect(await session.connect('simulator')).toMatchObject({ simulated: true, connected: true });
  });

  it('starts as Observer: every change is blocked', async () => {
    await session.connect('simulator');
    expect(session.getPolicy().policy.profile).toBe('observer');
    const result = await session.execute('set_tempo', { tempo: 90 }, 'manual');
    expect(result).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });
  });

  it('proposes, applies once after approval, and reads the result back', async () => {
    await session.connect('simulator');
    session.setProfile('assisted');
    expect(await session.execute('set_tempo', { tempo: 90 }, 'manual')).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    const [proposal] = session.listProposals();
    expect(proposal?.preview).toEqual([{ field: 'tempo', before: 120, after: 90 }]);
    expect(await tempo()).toBe(120);

    expect(await session.approve(proposal?.requestId ?? '')).toMatchObject({
      ok: true,
      verified: true,
    });
    expect(await tempo()).toBe(90);
    await expect(session.approve(proposal?.requestId ?? '')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('rejects, and a lock revokes what waits', async () => {
    await session.connect('simulator');
    session.setProfile('assisted');
    await session.execute('set_tempo', { tempo: 90 }, 'manual');
    const first = session.listProposals()[0]?.requestId ?? '';
    session.reject(first);
    expect(session.listProposals()).toEqual([]);

    await session.execute('set_tempo', { tempo: 95 }, 'manual');
    const second = session.listProposals()[0]?.requestId ?? '';
    await session.lockWrites();
    expect(session.listProposals()).toEqual([]);
    await expect(session.approve(second)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await session.execute('set_tempo', { tempo: 99 }, 'manual')).toMatchObject({
      error: { code: 'PERMISSION_DENIED' },
    });
    expect(await tempo()).toBe(120);
  });

  it('applies creative changes on the simulator, in bars, and protects locked tracks', async () => {
    await session.connect('simulator');
    session.setProfile('creative');
    expect(
      await session.execute(
        'create_empty_midi_clip',
        { trackId: 'track-1', slotIndex: 0, lengthBars: 2 },
        'manual',
      ),
    ).toMatchObject({ ok: true, verified: true, data: { lengthBeats: 8, lengthBars: 2 } });

    session.setTrackLock({ id: 'track-1', name: '1-MIDI' }, true);
    expect((await session.studio()).tracks[0]).toMatchObject({ locked: true });
    expect(
      await session.execute(
        'create_empty_midi_clip',
        { trackId: 'track-1', slotIndex: 1, lengthBars: 1 },
        'manual',
      ),
    ).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });

    simulator.setPlaying(true);
    expect(await session.execute('set_tempo', { tempo: 100 }, 'manual')).toMatchObject({
      error: { code: 'CONFLICT' },
    });
  });

  it('never proposes a change Live would refuse, and gives clip lengths in bars', async () => {
    await session.connect('simulator');
    session.setProfile('assisted');
    const clip = { trackId: 'track-1', slotIndex: 0, lengthBars: 2 };
    await session.execute('create_empty_midi_clip', clip, 'manual');
    await session.approve(session.listProposals()[0]?.requestId ?? '');

    // The same slot again: refused at once, with the empty slots, and nothing to approve.
    const again = await session.execute('create_empty_midi_clip', clip, 'manual');
    expect(again).toMatchObject({ error: { code: 'CONFLICT' } });
    expect(JSON.stringify(again)).toContain('Empty slotIndex values on this track: 1, 2, 3');
    const onAudio = { ...clip, trackId: 'track-2', slotIndex: 1 };
    expect(await session.execute('create_empty_midi_clip', onAudio, 'manual')).toMatchObject({
      error: { code: 'CONFLICT' },
    });
    simulator.setPlaying(true);
    expect(await session.execute('set_tempo', { tempo: 90 }, 'manual')).toMatchObject({
      error: { code: 'CONFLICT' },
    });
    expect(session.listProposals()).toEqual([]);

    expect(
      await session.execute('get_track_details', { trackId: 'track-1' }, 'manual'),
    ).toMatchObject({
      ok: true,
      data: { clips: [{ slotIndex: 0, lengthBeats: 8, lengthBars: 2 }] },
    });
  });

  it('checks an uncertain outcome instead of retrying it', async () => {
    await session.connect('simulator');
    session.setProfile('creative');
    simulator.loseNextWriteConfirmation();
    expect(await session.execute('set_tempo', { tempo: 100 }, 'manual')).toMatchObject({
      ok: false,
      error: { code: 'OUTCOME_UNKNOWN' },
      reconciled: true,
    });
    expect(session.getHistory()[0]).toMatchObject({ outcome: 'applied-unconfirmed' });
    simulator.reconnect();
    expect(await tempo()).toBe(100);
  });

  it('previews a plan without applying it', async () => {
    await session.connect('simulator');
    session.setProfile('assisted');
    const plan = await session.previewPlan([
      { operation: 'set_tempo', args: { tempo: 100 } },
      { operation: 'create_midi_track', args: { name: 'Bajo' } },
      { operation: 'delete_everything', args: {} },
    ]);
    expect(plan).toMatchObject({
      batchEnabled: false,
      steps: [{ rule: 'ask' }, { rule: 'ask' }, { rule: 'block' }],
    });
    expect(await tempo()).toBe(120);
  });

  it('keeps a minimal history without arguments or names', async () => {
    await session.connect('simulator');
    session.setProfile('creative');
    await session.execute('create_midi_track', { name: 'Secreto' }, 'manual');
    expect(session.getHistory()[0]).toMatchObject({
      operation: 'create_midi_track',
      outcome: 'ok',
    });
    expect(await readFile(join(directory, 'history.jsonl'), 'utf8')).not.toContain('Secreto');
  });
});

/** A model that tries everything it should not be able to do. */
function scriptedOllama(calls: { name: string; arguments: Record<string, unknown> }[]) {
  let turn = 0;
  const seen: { tools: string[] }[] = [];
  const client = {
    models: () => Promise.resolve(['fake']),
    chat: (_model: string, _messages: ChatMessage[], tools: { function: { name: string } }[]) => {
      seen.push({ tools: tools.map((tool) => tool.function.name) });
      const message: ChatMessage =
        turn++ === 0
          ? { role: 'assistant', content: '', tool_calls: calls.map((f) => ({ function: f })) }
          : { role: 'assistant', content: 'Hecho.' };
      return Promise.resolve(message);
    },
  };
  return { client: client as unknown as OllamaClient, seen };
}

describe('built-in assistant', () => {
  it('only reads by default and cannot approve its own changes', async () => {
    await session.connect('simulator');
    const { client, seen } = scriptedOllama([
      { name: 'approve', arguments: { requestId: 'x' } },
      { name: 'set_tempo', arguments: { tempo: 60 } },
      { name: 'get_transport_state', arguments: {} },
    ]);
    const assistant = new Assistant(session, client);
    const turn = await assistant.send(
      'fake',
      'Pon el tempo a 60',
      session.getPolicy().policy,
      'simulator',
    );
    expect(seen[0]?.tools).not.toContain('set_tempo');
    expect(turn.toolCalls).toMatchObject([
      { name: 'approve', ok: false },
      { name: 'set_tempo', ok: false },
      { name: 'get_transport_state', ok: true },
    ]);

    session.setProfile('assisted');
    const second = scriptedOllama([
      { name: 'set_tempo', arguments: { tempo: 60, requestId: 'mine' } },
    ]);
    const asked = await new Assistant(session, second.client).send(
      'fake',
      'Pon el tempo a 60',
      session.getPolicy().policy,
      'simulator',
    );
    expect(asked.proposed).toBe(1);
    expect(session.listProposals()[0]?.requestId).not.toBe('mine');
    expect(await tempo()).toBe(120);
  });

  it('learns what the person decided about its proposals', async () => {
    await session.connect('simulator');
    session.setProfile('assisted');
    const heard: ChatMessage[][] = [];
    const client = {
      models: () => Promise.resolve(['fake']),
      chat: (_model: string, messages: ChatMessage[]) => {
        heard.push(messages);
        return Promise.resolve({ role: 'assistant', content: 'Vale.' } as ChatMessage);
      },
    } as unknown as OllamaClient;
    const assistant = new Assistant(session, client);
    const policy = () => session.getPolicy().policy;

    await assistant.send('fake', 'Hola', policy(), 'simulator');
    await session.execute('set_tempo', { tempo: 90 }, 'manual');
    await session.approve(session.listProposals()[0]?.requestId ?? '');
    await session.execute('set_tempo', { tempo: 95 }, 'manual');
    session.reject(session.listProposals()[0]?.requestId ?? '');
    await assistant.send('fake', '¿Se cambió?', policy(), 'simulator');
    await assistant.send('fake', '¿Y ahora?', policy(), 'simulator');

    const notes = heard.map((messages) =>
      messages.filter((message) => message.role === 'system').slice(1),
    );
    expect(notes[0]).toEqual([]);
    expect(notes[1]?.[0]?.content).toBe(
      'Resultado de propuestas en la app: set_tempo: aceptada y aplicada; ' +
        'set_tempo: rechazada; no se cambió nada.',
    );
    expect(notes[2]).toEqual([]); // told once
  });
});

describe('interface protocol', () => {
  it('answers only known methods with valid parameters', async () => {
    const { client } = scriptedOllama([]);
    const methods = createMethods(session, new Assistant(session, client), client);
    const ask = async (line: string) =>
      JSON.parse((await handleLine(methods, line)) ?? 'null') as unknown;

    expect(await ask('{"id":1,"method":"exec","params":{"cmd":"ls"}}')).toMatchObject({
      error: { code: 'UNKNOWN_OPERATION' },
    });
    expect(await ask('{"id":2,"method":"connect","params":{"target":"cloud"}}')).toMatchObject({
      error: { code: 'INVALID_ARGUMENTS' },
    });
    expect(await ask('{"id":3,"method":"connect","params":{"target":"simulator"}}')).toMatchObject({
      ok: true,
      result: { simulated: true },
    });
    expect(await handleLine(methods, 'not json')).toBeNull();
  });
});
