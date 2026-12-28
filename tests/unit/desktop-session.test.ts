import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createConnection, createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { desktopSocketPath } from '@studiomate/ableton';
import {
  Assistant,
  createMethods,
  planToolSpec,
  ExternalServer,
  handleLine,
  StudioSession,
  type ChatMessage,
  type ChatProvider,
  type ToolCall,
} from '@studiomate/desktop-host';
import { sessionPlanSteps } from '@studiomate/core';
import { DesktopLink } from '@studiomate/mcp-server';
import { SimulatedAbletonAdapter } from '@studiomate/simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let directory: string;
let simulator: SimulatedAbletonAdapter;
let session: StudioSession;
let clock: number;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sm-'));
  simulator = new SimulatedAbletonAdapter();
  clock = Date.now();
  session = new StudioSession({ directory, simulator: () => simulator, now: () => clock });
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const tempo = async () => (await simulator.getTransport()).tempo;
const firstCard = () => session.listProposals()[0];

describe('StudioMate Desktop session', () => {
  it('needs an explicit target and never falls back to the simulator', async () => {
    expect(await session.status()).toMatchObject({ target: null, connected: false });
    await expect(session.studio()).rejects.toMatchObject({ code: 'DISCONNECTED' });

    const live = await session.connect('ableton');
    expect(live).toMatchObject({ target: 'ableton', connected: false, simulated: false });

    expect(await session.connect('simulator')).toMatchObject({ simulated: true, connected: true });
  });

  it('starts as Observer: every change is blocked and shown as read-only', async () => {
    await session.connect('simulator');
    const { policy, operations } = await session.getPolicy();
    expect(policy.profile).toBe('observer');
    expect(operations.every((entry) => entry.effective === 'block')).toBe(true);
    expect(await session.status()).toMatchObject({ writes: 'read-only' });
    const result = await session.execute('set_tempo', { tempo: 90 }, 'manual');
    expect(result).toMatchObject({ error: { code: 'PERMISSION_DENIED' } });
  });

  it('proposes, applies once after approval, and reads the result back', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    expect(await session.execute('set_tempo', { tempo: 90 }, 'manual')).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    expect(firstCard()).toMatchObject({
      status: 'pending',
      preview: [{ field: 'tempo', before: 120, after: 90 }],
    });
    expect(await tempo()).toBe(120);

    const id = firstCard()?.requestId ?? '';
    const [first, second] = await Promise.allSettled([session.approve(id), session.approve(id)]);
    expect(first).toMatchObject({ status: 'fulfilled', value: { ok: true, verified: true } });
    expect(second.status).toBe('rejected'); // a double click never applies twice
    expect(firstCard()).toMatchObject({ status: 'applied', verified: true });
    expect(await tempo()).toBe(90);
  });

  it('rejects, expires, and a lock revokes what waits and every grant', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    await session.execute('set_tempo', { tempo: 90 }, 'manual');
    session.reject(firstCard()?.requestId ?? '');
    expect(firstCard()?.status).toBe('rejected');

    await session.execute('set_tempo', { tempo: 91 }, 'manual');
    clock += 11 * 60_000;
    expect(firstCard()?.status).toBe('expired');

    await session.execute('set_tempo', { tempo: 95 }, 'manual');
    await session.grant(['create_midi_track'], 30);
    await session.lockWrites();
    expect(firstCard()?.status).toBe('revoked');
    expect((await session.getPolicy()).grants).toEqual([]);
    expect(await session.status()).toMatchObject({ writes: 'locked' });
    await expect(session.approve(firstCard()?.requestId ?? '')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await session.execute('set_tempo', { tempo: 99 }, 'manual')).toMatchObject({
      error: { code: 'WRITES_LOCKED' },
    });
    expect(await tempo()).toBe(120);
  });

  it('grants autonomy for a while, only for chosen operations, never stored', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const policy = await session.grant(['set_tempo'], 15);
    expect(policy.operations.find((entry) => entry.operation === 'set_tempo')?.effective).toBe(
      'auto',
    );
    expect(await session.status()).toMatchObject({ writes: 'autonomy' });
    expect(await session.execute('set_tempo', { tempo: 100 }, 'manual')).toMatchObject({
      ok: true,
    });
    // Other operations still ask, and external clients always ask.
    expect(await session.execute('create_midi_track', {}, 'manual')).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    session.reject(firstCard()?.requestId ?? '');
    expect(await readFile(join(directory, 'desktop-policy.json'), 'utf8')).not.toContain('grant');

    clock += 16 * 60_000;
    expect(await session.execute('set_tempo', { tempo: 101 }, 'manual')).toMatchObject({
      error: { code: 'APPROVAL_REQUIRED' },
    });
    expect(await tempo()).toBe(100);
  });

  it('applies creative changes on the simulator, in bars, and protects locked tracks', async () => {
    await session.connect('simulator');
    await session.setProfile('creative');
    expect(
      await session.execute(
        'create_empty_midi_clip',
        { trackId: 'track-1', slotIndex: 0, lengthBars: 2 },
        'manual',
      ),
    ).toMatchObject({ ok: true, verified: true, data: { lengthBeats: 8, lengthBars: 2 } });

    await session.setTrackLock({ id: 'track-1', name: '1-MIDI' }, true);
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
    await session.setProfile('assisted');
    const clip = { trackId: 'track-1', slotIndex: 0, lengthBars: 2 };
    await session.execute('create_empty_midi_clip', clip, 'manual');
    await session.approve(firstCard()?.requestId ?? '');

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
    expect(session.listProposals().filter((card) => card.status === 'pending')).toEqual([]);
  });

  it('marks a proposal as a conflict when Live changed before approval', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    await session.execute('set_tempo', { tempo: 90 }, 'manual');
    await simulator.setTempo(110);
    expect(await session.approve(firstCard()?.requestId ?? '')).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' },
    });
    expect(firstCard()?.status).toBe('conflict');
    expect(await tempo()).toBe(110);
  });

  it('checks an uncertain outcome instead of retrying it', async () => {
    await session.connect('simulator');
    await session.setProfile('creative');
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

  it('keeps a minimal history without arguments or names', async () => {
    await session.connect('simulator');
    await session.setProfile('creative');
    await session.execute('create_midi_track', { name: 'Secreto' }, 'manual');
    expect(session.getHistory()[0]).toMatchObject({
      operation: 'create_midi_track',
      outcome: 'ok',
    });
    expect(await readFile(join(directory, 'history.jsonl'), 'utf8')).not.toContain('Secreto');
  });
});

/** The success criterion of the phase, on the simulator. */
const SESSION_PLAN = [
  { id: 'tempo', operation: 'set_tempo', args: { tempo: 85 } },
  ...['Piano', 'Bajo', 'Pulso', 'Atmósfera'].flatMap((name, index) => {
    const id = `t${index + 1}`;
    return [
      { id, operation: 'create_midi_track', args: { name } },
      {
        id: `${id}-clip`,
        operation: 'create_empty_midi_clip',
        args: { trackId: { $ref: `${id}.trackId` }, slotIndex: 0, lengthBars: 8 },
      },
    ];
  }),
  { id: 'arm', operation: 'set_track_arm', args: { trackId: { $ref: 't1.trackId' }, armed: true } },
];

describe('plans', () => {
  it('prepares a composition session with one approval and keeps what existed', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const before = await simulator.getTrack('track-1');
    const plan = await session.proposePlan('Sesión a 85 BPM', SESSION_PLAN, 'assistant');
    expect(plan).toMatchObject({ status: 'draft', ready: true });
    expect(plan.resources).toMatchObject({ newTracks: 4, newClips: 4 });
    expect(await tempo()).toBe(120); // nothing runs before approval

    const done = await session.approvePlan(plan.id, plan.fingerprint);
    expect(done.status).toBe('done');
    expect(done.steps.every((step) => step.status === 'done')).toBe(true);
    expect(session.listProposals()).toEqual([]); // no per-step approvals

    const { tracks } = await session.studio();
    expect(tracks.map((track) => track.name)).toEqual([
      '1-MIDI',
      '2-Audio',
      'Piano',
      'Bajo',
      'Pulso',
      'Atmósfera',
    ]);
    expect(tracks[2]).toMatchObject({ arm: true });
    const piano = await simulator.getTrack(tracks[2]?.id ?? '');
    expect(piano.clips).toMatchObject([{ slotIndex: 0, lengthBeats: 32 }]);
    expect(await simulator.getTrack('track-1')).toEqual(before);
    expect(await tempo()).toBe(85);
  });

  it('voids the approval when the plan or the set changes', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const plan = await session.proposePlan('Tempo', SESSION_PLAN.slice(0, 2), 'manual');
    const edited = await session.editPlan(plan.id, { stepId: 'tempo', args: { tempo: 90 } });
    expect(edited.fingerprint).not.toBe(plan.fingerprint);
    await expect(session.approvePlan(plan.id, plan.fingerprint)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(session.editPlan(plan.id, { stepId: 't1', excluded: true })).resolves.toBeTruthy();
    expect(await tempo()).toBe(120);
  });

  it('refuses to exclude a step others depend on, and blocks plans over the track limit', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const plan = await session.proposePlan('Sesión', SESSION_PLAN, 'manual');
    await expect(session.editPlan(plan.id, { stepId: 't1', excluded: true })).rejects.toMatchObject(
      { code: 'CONFLICT' },
    );

    const many = Array.from({ length: 7 }, (_, index) => ({
      id: `n${index}`,
      operation: 'create_midi_track',
      args: {},
    }));
    const tooMany = await session.proposePlan('Muchas pistas', many, 'manual');
    expect(tooMany.ready).toBe(false);
    expect(tooMany.steps.at(-1)?.issues.join(' ')).toMatch(/allows 8 tracks/);
    await expect(session.approvePlan(tooMany.id, tooMany.fingerprint)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('stops at the first failure and says what ran', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const plan = await session.proposePlan('Sesión', SESSION_PLAN.slice(0, 3), 'manual');
    await simulator.applyChange({ kind: 'create_track', trackType: 'midi' });
    const tracks = (await simulator.listTracks(0, 50)).tracks.length;
    // Fill the set so the planned track no longer fits.
    for (let index = tracks; index < 8; index++) {
      await simulator.applyChange({ kind: 'create_track', trackType: 'midi' });
    }
    await expect(session.approvePlan(plan.id, plan.fingerprint)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(session.getPlan(plan.id).status).toBe('draft');
    expect(await tempo()).toBe(120);
  });
});

/** A model that tries everything it should not be able to do. */
function scripted(rounds: ToolCall[][], replies: string[] = ['Hecho.']) {
  const seen: { tools: string[]; messages: ChatMessage[] }[] = [];
  let turn = 0;
  const provider: ChatProvider = {
    id: 'ollama',
    models: () => Promise.resolve(['fake']),
    chat: ({ tools, messages, onDelta }) => {
      seen.push({ tools: tools.map((tool) => tool.name), messages: structuredClone(messages) });
      const calls = rounds[turn] ?? [];
      const content = calls.length ? '' : (replies[turn - rounds.length] ?? 'Hecho.');
      turn++;
      if (content) onDelta?.(content);
      return Promise.resolve({ content, toolCalls: calls });
    },
  };
  return { factory: () => provider, seen };
}

const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({
  id: `c-${name}`,
  name,
  arguments: args,
});
const send = (assistant: Assistant, text: string) =>
  assistant.send({ provider: 'ollama', model: 'fake', text, turnId: 'turn-1' });

describe('built-in assistant', () => {
  it('only reads by default and cannot approve its own changes', async () => {
    await session.connect('simulator');
    const first = scripted([
      [call('approve', { requestId: 'x' }), call('set_tempo', { tempo: 60 })],
      [call('get_transport_state')],
    ]);
    const turn = await send(new Assistant(session, directory, first.factory), 'Pon el tempo a 60');
    expect(first.seen[0]?.tools).not.toContain('set_tempo');
    expect(first.seen[0]?.tools).not.toContain('propose_plan');
    expect(turn.activity).toMatchObject([
      { name: 'approve', ok: false },
      { name: 'set_tempo', ok: false },
      { name: 'get_transport_state', ok: true },
    ]);

    // With changes allowed, the model still gets no loose change tools: only one plan.
    await session.setProfile('assisted');
    const second = scripted([
      [call('set_tempo', { tempo: 60 })],
      [
        call('propose_plan', {
          goal: 'Tempo 60',
          steps: [{ id: 'tempo', operation: 'set_tempo', args: { tempo: 60, requestId: 'mine' } }],
        }),
      ],
    ]);
    const asked = await send(new Assistant(session, directory, second.factory), 'Tempo 60');
    expect(second.seen[0]?.tools).toContain('propose_plan');
    expect(second.seen[0]?.tools).not.toContain('set_tempo');
    expect(asked.activity[0]).toMatchObject({ name: 'set_tempo', ok: false });
    expect(asked.proposals).toHaveLength(0);
    expect(asked.plans).toHaveLength(1);
    expect(await tempo()).toBe(120);
  });

  it('stops with fixed words when Live does not answer, instead of guessing a cause', async () => {
    await session.connect('simulator');
    simulator.disconnect();
    const { factory, seen } = scripted([[call('get_transport_state')]], ['No tienes permisos.']);
    const turn = await send(new Assistant(session, directory, factory), '¿A qué tempo estoy?');
    expect(turn.activity).toMatchObject([{ name: 'get_transport_state', ok: false }]);
    expect(turn.reply).toContain('Live no responde');
    expect(turn.reply).not.toMatch(/permiso/i);
    expect(seen).toHaveLength(1);
  });

  it('reads a plan sent as JSON text and still validates it', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const { factory } = scripted([
      [
        call('propose_plan', {
          goal: 'Tempo',
          steps: JSON.stringify([{ id: 'tempo', operation: 'set_tempo', args: '{"tempo":85}' }]),
        }),
      ],
    ]);
    const turn = await send(new Assistant(session, directory, factory), 'Tempo 85');
    expect(turn.plans).toHaveLength(1);
    expect(session.getPlan(turn.plans[0] ?? '')).toMatchObject({ ready: true });
  });

  it('describes each allowed operation, with references between steps, in the plan tool', () => {
    const spec = planToolSpec(['create_midi_track', 'create_empty_midi_clip']);
    expect(spec.description).toContain(
      'create_empty_midi_clip(trackId, slotIndex: integer ≥ 0, lengthBars: integer 1–64, name?)',
    );
    expect(spec.description).toContain('$ref');
    expect(JSON.stringify(spec)).not.toContain('requestId');
    expect(JSON.stringify(spec).length).toBeLessThan(2_000);
  });

  it('writes chords from names only: the core computes the notes and the steps', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const { factory, seen } = scripted([
      [
        call('prepare_clip', {
          track: '1-midi',
          instrument: 'piano',
          chords: 'C, Am, F, G',
          bars: 4,
          play: true,
        }),
      ],
    ]);
    const turn = await send(new Assistant(session, directory, factory), 'Acordes en Do mayor');
    expect(seen[0]?.tools).toContain('prepare_clip');
    const plan = session.getPlan(turn.plans[0] ?? '');
    expect(plan).toMatchObject({ ready: true, goal: 'Acordes C Am F G en 1-MIDI (4 compases)' });
    expect(plan.steps.map((step) => step.operation)).toEqual([
      'load_instrument',
      'create_empty_midi_clip',
      'add_notes_to_clip',
      'fire_clip',
    ]);
    const notes = plan.steps[2]?.args.notes as { pitch: number; start: number }[];
    expect(notes.filter((note) => note.start === 0).map((note) => note.pitch)).toEqual([
      60, 64, 67,
    ]);

    const done = await session.approvePlan(plan.id, plan.fingerprint);
    expect(done.steps.map((step) => step.status)).toEqual(['done', 'done', 'done', 'done']);
    const track = (await session.studio()).tracks.find((entry) => entry.name === '1-MIDI');
    expect(track?.instruments.length).toBe(1);
    expect((await session.studio()).transport.isPlaying).toBe(true);
  });

  it('checks steps on a clip the same plan creates against the plan, not against Live', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const trackId = (await session.studio()).tracks[0]?.id ?? '';
    const clip = { trackId, slotIndex: 3 };
    const note = (start: number) => ({ pitch: 60, start, duration: 1, velocity: 90 });
    const plan = await session.proposePlan(
      'Notas',
      [
        { id: 'clip', operation: 'create_empty_midi_clip', args: { ...clip, lengthBars: 1 } },
        { id: 'notes', operation: 'add_notes_to_clip', args: { ...clip, notes: [note(0)] } },
        { id: 'again', operation: 'add_notes_to_clip', args: { ...clip, notes: [note(1)] } },
        {
          id: 'late',
          operation: 'add_notes_to_clip',
          args: { trackId, slotIndex: 4, notes: [note(0)] },
        },
      ],
      'manual',
    );
    const issues = Object.fromEntries(plan.steps.map((step) => [step.id, step.issues]));
    expect(issues.clip).toEqual([]);
    expect(issues.notes).toEqual([]);
    expect(issues.again).toEqual(['That clip gets notes earlier in this plan']);
    expect(issues.late?.[0]).toContain('There is no clip in scene 5');

    const beyond = await session.proposePlan(
      'Fuera',
      [
        { id: 'clip', operation: 'create_empty_midi_clip', args: { ...clip, lengthBars: 1 } },
        { id: 'notes', operation: 'add_notes_to_clip', args: { ...clip, notes: [note(6)] } },
      ],
      'manual',
    );
    expect(beyond.steps[1]?.issues[0]).toContain('starts outside the clip');
  });

  it('turns a multi-step request into one plan for the person', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const { factory } = scripted([
      [call('propose_plan', { goal: 'Sesión a 85 BPM', steps: SESSION_PLAN })],
    ]);
    const deltas: string[] = [];
    session.events.on('assistant.delta', ({ text }) => deltas.push(text));
    const turn = await send(new Assistant(session, directory, factory), 'Prepara la sesión');
    expect(turn.plans).toHaveLength(1);
    expect(session.getPlan(turn.plans[0] ?? '')).toMatchObject({ status: 'draft', ready: true });
    // A valid plan ends the turn with a fixed line; the card speaks for it.
    expect(deltas.join('')).toContain('He preparado un plan');
    expect(await tempo()).toBe(120);
  });

  it('prepares a session from flat values, which small models fill reliably', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const { factory, seen } = scripted([
      [
        call('prepare_session', {
          tempo: 85,
          tracks: 'Piano, Bajo, Pulso, Atmósfera',
          clipBars: 8,
          armTrack: 'piano',
        }),
      ],
    ]);
    const turn = await send(new Assistant(session, directory, factory), 'Prepara la sesión');
    expect(seen[0]?.tools).toContain('prepare_session');
    const plan = session.getPlan(turn.plans[0] ?? '');
    expect(plan).toMatchObject({
      ready: true,
      goal: 'Sesión a 85 BPM: Piano, Bajo, Pulso, Atmósfera',
    });
    expect(plan.steps.map((step) => step.operation)).toEqual([
      'set_tempo',
      ...Array.from({ length: 4 }, () => ['create_midi_track', 'create_empty_midi_clip']).flat(),
      'set_track_arm',
    ]);
    expect(await tempo()).toBe(120); // nothing changes before approval
  });

  it('refuses to arm a track that the session does not create', () => {
    expect(() => sessionPlanSteps({ tracks: ['Piano'], armTrack: 'Bass' })).toThrow(
      /one of the new/,
    );
  });

  it('keeps one plan card per request when the model corrects its plan', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const broken = [
      {
        id: 'clip',
        operation: 'create_empty_midi_clip',
        args: { trackId: 'nope', slotIndex: 0, lengthBars: 8 },
      },
    ];
    const fixed = [
      { id: 'piano', operation: 'create_midi_track', args: { name: 'Piano' } },
      {
        id: 'clip',
        operation: 'create_empty_midi_clip',
        args: { trackId: '$ref:piano.trackId', slotIndex: 0, lengthBars: 8 },
      },
    ];
    const { factory, seen } = scripted([
      [call('propose_plan', { goal: 'Piano', steps: broken })],
      [call('propose_plan', { goal: 'Piano', steps: fixed })],
      [call('get_transport_state')],
    ]);
    const turn = await send(new Assistant(session, directory, factory), 'Pista de piano con clip');
    expect(turn.plans).toHaveLength(1);
    expect(session.getPlan(turn.plans[0] ?? '')).toMatchObject({ ready: true });
    expect(session.listPlans().filter((plan) => plan.status === 'cancelled')).toHaveLength(1);
    expect(seen).toHaveLength(2); // stopped once the plan was valid
  });

  it('shares less with remote providers and needs consent before costs', async () => {
    await session.connect('simulator');
    const { factory, seen } = scripted([]);
    const assistant = new Assistant(session, directory, factory);
    await expect(
      assistant.send({ provider: 'openai', model: 'x', text: 'Hola', turnId: 't' }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(() => assistant.updateProvider('openai', { enabled: true })).toThrow(/cost/);
    assistant.updateProvider('openai', { enabled: true, acceptCost: true });
    await assistant.send({ provider: 'openai', model: 'x', text: 'Hola', turnId: 't' });
    expect(seen[0]?.tools).toEqual([
      'get_capabilities',
      'get_transport_state',
      'get_song_position',
    ]);
    const stored = await readFile(join(directory, 'providers.json'), 'utf8');
    expect(stored).toContain('"share": "minimal"');
  });

  it('can be interrupted', async () => {
    await session.connect('simulator');
    const assistant = new Assistant(session, directory, () => ({
      id: 'ollama',
      models: () => Promise.resolve([]),
      chat: ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    }));
    const pending = send(assistant, 'Hola');
    assistant.cancel();
    expect(await pending).toMatchObject({ cancelled: true });
  });

  it('learns what the person decided about its proposals', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    const heard: ChatMessage[][] = [];
    const assistant = new Assistant(session, directory, () => ({
      id: 'ollama',
      models: () => Promise.resolve([]),
      chat: ({ messages }) => {
        heard.push(messages);
        return Promise.resolve({ content: 'Vale.', toolCalls: [] });
      },
    }));

    await send(assistant, 'Hola');
    await session.execute('set_tempo', { tempo: 90 }, 'manual');
    await session.approve(firstCard()?.requestId ?? '');
    await session.execute('set_tempo', { tempo: 95 }, 'manual');
    session.reject(firstCard()?.requestId ?? '');
    await send(assistant, '¿Se cambió?');
    await send(assistant, '¿Y ahora?');

    const notes = heard.map((messages) =>
      messages.filter((message) => message.content.startsWith('Resultado')),
    );
    expect(notes[0]).toEqual([]);
    expect(notes[1]?.[0]?.content).toBe(
      'Resultado de propuestas en la app: set_tempo: aceptada y aplicada; ' +
        'set_tempo: rechazada; no se cambió nada.',
    );
    expect(notes[2]).toEqual([]); // told once
  });
});

describe('external clients through StudioMate Desktop', () => {
  it('turns their changes into proposals the person sees, with the declared origin', async () => {
    await session.connect('simulator');
    await session.setProfile('assisted');
    await session.grant(['set_tempo'], 10); // grants are for the app's own conversation only
    const server = new ExternalServer(session);
    await server.start();
    try {
      expect((await stat(desktopSocketPath(directory))).mode & 0o777).toBe(0o600);
      const link = new DesktopLink('Claude Code', directory);
      const read = (await link.request({
        kind: 'operation',
        operation: 'get_transport_state',
        args: {},
      })) as { ok: boolean };
      expect(read.ok).toBe(true);

      const asked = (await link.request({
        kind: 'operation',
        operation: 'set_tempo',
        args: { tempo: 90 },
      })) as { requestId: string; error: { code: string } };
      expect(asked.error.code).toBe('APPROVAL_REQUIRED');
      expect(firstCard()).toMatchObject({ origin: 'Claude Code', status: 'pending' });
      expect(await tempo()).toBe(120);

      await session.approve(asked.requestId);
      expect(await link.request({ kind: 'status', requestId: asked.requestId })).toMatchObject({
        status: 'applied',
      });
    } finally {
      server.stop();
    }
  });

  // Reported with Claude: 8 parallel reads, the last ones failed as DISCONNECTED or hung.
  it('answers many parallel reads from one client', async () => {
    await session.connect('simulator');
    const server = new ExternalServer(session);
    await server.start();
    try {
      const link = new DesktopLink('Claude', directory);
      const reads = Array.from({ length: 8 }, () =>
        link.request({ kind: 'operation', operation: 'list_tracks', args: {} }),
      );
      const results = (await Promise.all(reads)) as { ok: boolean }[];
      expect(results.every((result) => result.ok)).toBe(true);
    } finally {
      server.stop();
    }
  });

  it('says BUSY, not "open the app", when Desktop has too many connections', async () => {
    await session.connect('simulator');
    const server = new ExternalServer(session);
    await server.start();
    const idle: Socket[] = [];
    try {
      for (let index = 0; index < 8; index++) {
        const socket = createConnection({ path: desktopSocketPath(directory) });
        await new Promise((resolve) => socket.once('connect', resolve));
        idle.push(socket);
      }
      const link = new DesktopLink('Claude', directory);
      await expect(
        link.request({ kind: 'operation', operation: 'list_tracks', args: {} }),
      ).rejects.toMatchObject({ code: 'BUSY' });
    } finally {
      for (const socket of idle) socket.destroy();
      server.stop();
    }
  });

  it('never leaves a request hanging when Desktop is closed or drops it', async () => {
    const link = new DesktopLink('Claude', directory);
    const closed = link.request({ kind: 'operation', operation: 'list_tracks', args: {} });
    await expect(closed).rejects.toMatchObject({ code: 'DISCONNECTED' });
    await expect(closed).rejects.toThrow('Open StudioMate Desktop');

    // Something listening that closes without answering.
    await mkdir(dirname(desktopSocketPath(directory)), { recursive: true });
    const dropper = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => dropper.listen(desktopSocketPath(directory), resolve));
    try {
      await expect(
        link.request({ kind: 'operation', operation: 'list_tracks', args: {} }),
      ).rejects.toMatchObject({ code: 'DISCONNECTED' });
    } finally {
      dropper.close();
    }
  });
});

describe('interface protocol', () => {
  it('answers only known methods with valid parameters', async () => {
    const methods = createMethods(session, new Assistant(session, directory, scripted([]).factory));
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
    expect(
      await ask('{"id":4,"method":"grant","params":{"operations":["set_tempo"],"minutes":999}}'),
    ).toMatchObject({ error: { code: 'INVALID_ARGUMENTS' } });
    expect(await handleLine(methods, 'not json')).toBeNull();
  });

  it('answers a successful action that returns nothing, so it never reads as a failure', async () => {
    const methods = createMethods(session, new Assistant(session, directory, scripted([]).factory));
    const answer = JSON.parse(
      (await handleLine(methods, '{"id":5,"method":"assistantCancel","params":{}}')) ?? 'null',
    ) as unknown;
    expect(answer).toMatchObject({ ok: true, result: { ok: true } });
  });
});
