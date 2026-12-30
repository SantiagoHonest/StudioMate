import type { HostEvent, HostTransport } from '../host';
import type {
  ChangePreview,
  AssistantSettings,
  AssistantTurn,
  Category,
  Plan,
  PolicyView,
  Profile,
  ProposalCardData,
  Rule,
  Status,
  Studio,
  ImportPreview,
} from '../types';

/**
 * A stand-in for the trusted process, for design review in a browser and for interface tests.
 * Everything here is invented and only exists in development builds.
 */
export const PREVIEW_STATES = [
  'first-open',
  'disconnected',
  'connected',
  'conversation',
  'pending',
  'plan',
  'music-plan',
  'set-changed',
  'approved',
  'conflict',
  'settings',
  'permissions',
  'integrations',
  'compact',
  'import',
] as const;
export type PreviewState = (typeof PREVIEW_STATES)[number];

export function previewStateFromUrl(): PreviewState | null {
  const value = new URLSearchParams(location.search).get('preview');
  return PREVIEW_STATES.find((state) => state === value) ?? null;
}

const OPERATIONS: [string, string, Category][] = [
  ['start_playback', 'Start playback', 'transport'],
  ['stop_playback', 'Stop playback', 'transport'],
  ['fire_clip', 'Launch clip', 'transport'],
  ['fire_scene', 'Launch scene', 'transport'],
  ['set_song_loop', 'Set loop', 'transport'],
  ['set_tempo', 'Set tempo', 'transport'],
  ['create_midi_track', 'Create MIDI track', 'tracks'],
  ['create_audio_track', 'Create audio track', 'tracks'],
  ['rename_track', 'Rename track', 'tracks'],
  ['set_track_color', 'Track color', 'tracks'],
  ['set_track_arm', 'Arm track', 'tracks'],
  ['create_scene', 'Create scene', 'tracks'],
  ['create_empty_midi_clip', 'Create empty MIDI clip', 'clips'],
  ['add_notes_to_clip', 'Write notes', 'clips'],
  ['transform_clip_copy', 'Transform a copy', 'clips'],
  ['duplicate_clip', 'Duplicate clip', 'clips'],
  ['load_instrument', 'Load instrument', 'instruments'],
  ['set_device_parameter', 'Set parameter', 'instruments'],
  ['insert_effect', 'Insert effect', 'effects'],
  ['set_track_volume', 'Volume', 'mixer'],
  ['set_track_pan', 'Pan', 'mixer'],
  ['set_track_mute', 'Mute', 'mixer'],
  ['set_track_solo', 'Solo', 'mixer'],
];
const VERIFIED = ['set_tempo', 'create_midi_track', 'create_empty_midi_clip'];

/** Errors shaped like the host's, so the interface handles them the same way. */
class PreviewError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type SessionStep = [id: string, operation: string, preview: ChangePreview[]];

const SESSION_STEPS: SessionStep[] = [
  ['tempo', 'set_tempo', [{ field: 'tempo', before: 97, after: 85 }]],
  ...['Piano', 'Bajo', 'Pulso', 'Atmósfera'].flatMap((name, index): SessionStep[] => [
    [`t${index + 1}`, 'create_midi_track', [{ field: 'trackName', before: null, after: name }]],
    [
      `t${index + 1}-clip`,
      'create_empty_midi_clip',
      [
        { field: 'track', before: name, after: name },
        { field: 'scene', before: 'empty', after: 1 },
        { field: 'lengthBars', before: null, after: 8 },
      ],
    ],
  ]),
  ['arm', 'set_track_arm', [{ field: 'arm', before: false, after: true }]],
];

export function createPreviewHost(state: PreviewState): HostTransport {
  const listeners = new Set<(event: HostEvent) => void>();
  const emit = (event: HostEvent['event'], data: unknown = null) => {
    for (const listener of listeners) listener({ event, data });
  };

  if (state === 'first-open') localStorage.removeItem('studiomate.onboarded');
  else localStorage.setItem('studiomate.onboarded', 'true');
  localStorage.setItem('studiomate.compact', String(state === 'compact'));

  let profile: Profile = state === 'permissions' ? 'custom' : 'assisted';
  let writesLocked = false;
  // In "set-changed" the person opened another project in Live after pairing.
  let paired = state !== 'set-changed';
  const rules: Record<string, Rule> = {};
  const lockedTracks = [{ id: 'live-2', name: 'Bass' }];
  const proposals: ProposalCardData[] = [];
  const plans: Plan[] = [];
  let counter = 0;

  const status = (): Status =>
    state === 'first-open'
      ? {
          target: null,
          connected: false,
          simulated: false,
          writes: 'none',
          link: 'none',
          pairingLost: null,
          readOnlyReason: null,
          error: null,
        }
      : state === 'disconnected'
        ? {
            target: 'ableton',
            connected: false,
            simulated: false,
            writes: 'none',
            link: 'disconnected',
            pairingLost: null,
            readOnlyReason: null,
            error: 'Ableton Live is not running or StudioMateProbe is not selected',
          }
        : {
            target: 'ableton',
            connected: true,
            simulated: false,
            edition: 'lite',
            liveVersion: '12.4.17',
            canWrite: paired,
            paired,
            writes: writesLocked
              ? 'locked'
              : profile === 'observer' || !paired
                ? 'read-only'
                : 'ask',
            link: writesLocked ? 'locked' : paired ? 'ready' : 'needs-pairing',
            pairingLost: paired ? null : 'set-changed',
            readOnlyReason: null,
            error: null,
          };

  const studio: Studio = {
    transport: {
      isPlaying: false,
      isRecording: false,
      tempo: 97,
      timeSignature: { numerator: 4, denominator: 4 },
    },
    liveSet: {
      trackCount: 4,
      sceneCount: 8,
      returnTracks: [
        { id: 'r1', name: 'A-Reverb' },
        { id: 'r2', name: 'B-Delay' },
      ],
      masterTrack: { id: 'm', name: 'Main' },
    },
    selectedTrackId: 'live-1',
    tracks: [
      {
        id: 'live-1',
        index: 0,
        name: 'Keys',
        type: 'midi',
        instruments: ['Drift'],
        color: '#ff9447',
        mute: false,
        solo: false,
        arm: false,
        locked: false,
      },
      {
        id: 'live-2',
        index: 1,
        name: 'Bass',
        type: 'midi',
        instruments: ['Operator'],
        color: '#3c8de6',
        mute: false,
        solo: false,
        arm: false,
        locked: true,
      },
      {
        id: 'live-3',
        index: 2,
        name: 'Voz',
        type: 'audio',
        instruments: [],
        color: '#b5e06b',
        mute: true,
        solo: false,
        arm: false,
        locked: false,
      },
      {
        id: 'live-4',
        index: 3,
        name: 'Drums',
        type: 'midi',
        instruments: ['Drum Rack'],
        color: '#e0596b',
        mute: false,
        solo: false,
        arm: true,
        locked: false,
      },
    ],
  };

  function policy(): PolicyView {
    return {
      policy: { profile, rules, lockedTracks, writesLocked },
      target: 'live',
      categories: [
        'transport',
        'tracks',
        'clips',
        'instruments',
        'effects',
        'mixer',
        'destructive',
      ],
      operations: OPERATIONS.map(([operation, title, category]) => {
        const rule = rules[operation] ?? (profile === 'observer' ? 'block' : 'ask');
        return {
          operation,
          title,
          category,
          rule,
          choices: ['ask', 'block'] as Rule[],
          canGrant: VERIFIED.includes(operation),
          verifiedInLive: VERIFIED.includes(operation),
          effective: writesLocked ? 'block' : rule,
        };
      }),
      grants: [],
    };
  }
  if (state === 'permissions') {
    rules.set_tempo = 'ask';
    rules.load_instrument = 'block';
    rules.insert_effect = 'block';
  }

  function propose(
    operation: string,
    preview: ProposalCardData['preview'],
    input: Record<string, unknown>,
  ) {
    const card: ProposalCardData = {
      requestId: `preview-${++counter}`,
      operation,
      origin: 'assistant',
      preview,
      input,
      createdAt: Date.now(),
      expiresAt: Date.now() + 10 * 60_000,
      status: 'pending',
    };
    proposals.unshift(card);
    return card;
  }

  function sessionPlan(): Plan {
    const plan: Plan = {
      id: `plan-${++counter}`,
      goal: 'Sesión de composición a 85 BPM',
      createdAt: Date.now(),
      origin: 'assistant',
      fingerprint: 'preview',
      status: 'draft',
      failureStrategy: 'stop',
      resources: { newTracks: 4, newScenes: 0, newClips: 4, trackLimit: 8 },
      ready: true,
      blocker: paired ? null : { code: 'NOT_PAIRED', reason: 'set-changed' },
      ...(state === 'set-changed'
        ? {
            review: {
              reason: 'session-changed',
              differences: [{ stepId: 'tempo', field: 'tempo', was: 120, now: 97 }],
              newIssues: [],
            },
          }
        : {}),
      steps: SESSION_STEPS.map(([id, operation, preview]) => ({
        id,
        operation,
        args: {},
        dependsOn: [],
        excluded: false,
        rule: 'ask',
        preview,
        issues: [],
        status: 'pending',
      })),
    } as Plan;
    plans.unshift(plan);
    return plan;
  }

  /** A plan as prepare_chord_progression builds it, with its facts (invented for the preview). */
  function progressionPlan(): Plan {
    const chords: [string, number[]][] = [
      ['Dm7', [50, 60, 65, 69]],
      ['Gm7', [43, 58, 62, 65]],
      ['C7', [48, 58, 64, 67]],
      ['Fmaj7', [41, 57, 64, 69]],
    ];
    const notes = chords.flatMap(([, pitches], index) =>
      pitches.map((pitch) => ({ pitch, start: index * 4, duration: 4, velocity: 90 })),
    );
    const step = (id: string, operation: string, args: Record<string, unknown>) => ({
      id,
      operation,
      args,
      dependsOn: [],
      excluded: false,
      rule: 'ask' as const,
      preview: [],
      issues: [],
      status: 'pending' as const,
    });
    const plan = {
      id: `plan-${++counter}`,
      goal: 'Progresión en Re menor: Dm7 Gm7 C7 Fmaj7 en Keys',
      createdAt: Date.now(),
      origin: 'assistant',
      fingerprint: 'preview',
      status: 'draft',
      failureStrategy: 'stop',
      resources: { newTracks: 1, newScenes: 0, newClips: 1, trackLimit: 8 },
      ready: true,
      blocker: null,
      steps: [
        step('track', 'create_midi_track', { name: 'Keys' }),
        step('clip', 'create_empty_midi_clip', { trackId: 'new', slotIndex: 0, lengthBars: 4 }),
        step('notes', 'add_notes_to_clip', { trackId: 'new', slotIndex: 0, notes }),
      ],
      facts: {
        key: 'Re menor',
        bars: 4,
        chords: chords.map(([name]) => name),
        patterns: {
          kick: 'x...x...x...x...',
          clap: '....x.......x...',
          closedHat: 'x.x.x.x.x.x.x.x.',
        },
        variationBars: [8],
      },
    } as Plan;
    plans.unshift(plan);
    return plan;
  }

  function reply(text: string): AssistantTurn {
    const lower = text.toLowerCase();
    const turn: AssistantTurn = {
      turnId: '',
      reply: '',
      activity: [],
      proposals: [],
      plans: [],
      cancelled: false,
    };
    if (lower.includes('progresi') || lower.includes('acorde')) {
      turn.plans.push(progressionPlan().id);
      turn.reply = 'Te propongo esta progresión (vista previa, datos inventados).';
      return turn;
    }
    if (lower.includes('sesión') || lower.includes('bpm')) {
      turn.plans.push(sessionPlan().id);
      turn.activity = [
        { name: 'get_studio_state', ok: true },
        { name: 'propose_plan', ok: true },
      ];
      turn.reply =
        'He preparado un plan con **10 pasos**: tempo a 85 BPM, cuatro pistas MIDI con un clip vacío de 8 compases cada una y el piano armado para tocar.\n\nNo toca ninguna de tus pistas actuales. Revísalo y apruébalo abajo.';
    } else if (lower.includes('clip')) {
      turn.proposals.push(
        propose(
          'create_empty_midi_clip',
          [
            { field: 'track', before: 'Keys', after: 'Keys' },
            { field: 'scene', before: 'empty', after: 2 },
            { field: 'lengthBars', before: null, after: 4 },
            { field: 'lengthBeats', before: null, after: 16 },
          ],
          { trackId: 'live-1', slotIndex: 1, lengthBars: 4 },
        ).requestId,
      );
      turn.activity = [
        { name: 'get_track_details', ok: true },
        { name: 'create_empty_midi_clip', ok: false, code: 'APPROVAL_REQUIRED' },
      ];
      turn.reply =
        'La escena 2 de **Keys** está vacía. He propuesto crear allí un clip MIDI de 4 compases; espera tu aprobación.';
    } else {
      turn.activity = [
        { name: 'list_tracks', ok: true },
        { name: 'get_track_details', ok: true },
      ];
      turn.reply =
        'Tienes **4 pistas** abiertas:\n\n- **Keys** (MIDI) · Drift\n- **Bass** (MIDI) · Operator · protegida\n- **Voz** (audio) · silenciada\n- **Drums** (MIDI) · Drum Rack · armada\n\nAdemás hay dos retornos: A-Reverb y B-Delay.';
    }
    return turn;
  }

  const settings: AssistantSettings = {
    selected: 'ollama',
    providers: {
      ollama: { enabled: true, share: 'full', model: 'qwen3:8b' },
      openai: { enabled: false, share: 'minimal', model: null },
      anthropic: { enabled: false, share: 'minimal', model: null },
      compatible: { enabled: false, share: 'minimal', model: null },
    },
    info: {
      ollama: { name: 'Ollama', location: 'local', billing: 'free', needsKey: false },
      openai: { name: 'OpenAI', location: 'remote', billing: 'api', needsKey: true },
      anthropic: { name: 'Anthropic', location: 'remote', billing: 'api', needsKey: true },
      compatible: {
        name: 'Compatible con OpenAI',
        location: 'remote',
        billing: 'api',
        needsKey: false,
      },
    },
    shareLevels: ['minimal', 'names', 'full'],
  };

  const performance = { enabled: false, localThreads: 4 as number | null, unloadAfterReply: false };
  const handlers: Record<string, (params: Record<string, unknown>) => unknown> = {
    smxCandidates: () => [
      {
        path: '/preview/Downloads/ejemplo.smx',
        name: 'ejemplo.smx',
        bytes: 145_000_000,
        modified: Date.now() - 3_600_000,
      },
    ],
    smxPreview: () => IMPORT_PREVIEW,
    smxImport: () => ({ planId: 'preview-import', folder: 'ejemplo-20261229-1200' }),
    soundEntries: () => [],
    status,
    connect: () => status(),
    disconnect: () => null,
    studio: () => studio,
    trackDetails: ({ trackId }) => ({
      ...studio.tracks.find((track) => track.id === trackId),
      clips: [{ slotIndex: 0, name: 'Intro', lengthBeats: 16 }],
      devices: [
        { index: 0, name: 'Drift' },
        { index: 1, name: 'Reverb' },
      ],
    }),
    getPolicy: () => policy(),
    setProfile: ({ profile: next }) => {
      profile = next as Profile;
      return policy();
    },
    setRule: ({ operation, rule }) => {
      rules[String(operation)] = rule as Rule;
      profile = 'custom';
      return policy();
    },
    setTrackLock: () => policy(),
    lockWrites: () => {
      writesLocked = true;
      for (const card of proposals) if (card.status === 'pending') card.status = 'revoked';
      return policy();
    },
    unlockWrites: () => {
      writesLocked = false;
      return policy();
    },
    emergencyStop: () => {
      studio.transport.isPlaying = false;
      return { stopped: true, operation: 'stop_all_clips' };
    },
    grant: () => policy(),
    revokeGrant: () => policy(),
    proposals: () => proposals,
    plans: () => plans,
    approve: ({ requestId }) => {
      const card = proposals.find((entry) => entry.requestId === requestId);
      if (!card) throw new PreviewError('NOT_FOUND', 'That proposal expired or was revoked');
      if (state === 'conflict') {
        card.status = 'conflict';
        card.error = {
          code: 'CONFLICT',
          message: 'track changed in Live since the proposal. Propose again.',
        };
        return { ok: false, error: card.error };
      }
      card.status = 'applied';
      card.verified = true;
      return { ok: true, verified: true };
    },
    reject: ({ requestId }) => {
      const card = proposals.find((entry) => entry.requestId === requestId);
      if (card) card.status = 'rejected';
      return null;
    },
    execute: () => ({ ok: false, error: { code: 'APPROVAL_REQUIRED', message: 'Waiting' } }),
    planApprove: ({ planId }) => {
      const plan = plans.find((entry) => entry.id === planId);
      if (!plan) throw new PreviewError('NOT_FOUND', 'That plan no longer exists');
      plan.status = 'done';
      for (const step of plan.steps) step.status = 'done';
      studio.transport.tempo = 85;
      return plan;
    },
    pairBegin: () => ({ word: 'ROBLE', expiresIn: 120 }),
    pairFinish: () => {
      paired = true;
      for (const plan of plans) plan.blocker = null;
      emit('connection');
      emit('plans');
      return { ok: true };
    },
    planCancel: ({ planId }) => {
      const plan = plans.find((entry) => entry.id === planId);
      if (plan) plan.status = 'cancelled';
      return null;
    },
    planRefresh: ({ planId }) => plans.find((entry) => entry.id === planId),
    planEdit: ({ planId }) => plans.find((entry) => entry.id === planId),
    history: () => [
      {
        time: new Date().toISOString(),
        origin: 'manual',
        target: 'live',
        operation: 'set_tempo',
        outcome: 'approved',
      },
      {
        time: new Date().toISOString(),
        origin: 'assistant',
        target: 'live',
        operation: 'create_midi_track',
        outcome: 'proposed',
      },
    ],
    scriptStatus: () => ({
      abletonApps: [{ name: 'Ableton Live 12 Lite', version: '12.4.17' }],
      userLibraryFound: true,
      state: state === 'first-open' ? 'absent' : 'installed',
      withWrites: true,
      installedVersion: '0.2.0',
      bundledVersion: '0.3.0',
      updateAvailable: true,
      bridgeSocket: state !== 'disconnected',
      backups: [{ name: '2026-12-27T18-04-11-163Z', version: '0.1.0', withWrites: false }],
    }),
    connections: () => ({
      launch: {
        command: '/Applications/StudioMate.app/Contents/MacOS/studiomate-host',
        args: ['--mcp'],
      },
      clients: [
        {
          id: 'claude-code',
          name: 'Claude Code',
          file: '.mcp.json (en la carpeta del proyecto)',
          snippet: '{\n  "mcpServers": {}\n}',
          check: 'claude mcp list',
          command:
            "claude mcp add studiomate -- /Applications/StudioMate.app/Contents/MacOS/studiomate-host --mcp --adapter desktop --client 'Claude Code'",
          verified: false,
        },
        {
          id: 'claude-desktop',
          name: 'Claude Desktop',
          file: '~/Library/Application Support/Claude/claude_desktop_config.json',
          snippet: '{\n  "mcpServers": {}\n}',
          check: 'Reinicia Claude Desktop y busca «studiomate» en las herramientas',
          verified: false,
        },
        {
          id: 'codex',
          name: 'Codex',
          file: '~/.codex/config.toml',
          snippet: '[mcp_servers.studiomate]',
          check: 'codex mcp list',
          verified: false,
        },
      ],
      access: 'read-only',
    }),
    assistantSettings: () => settings,
    providerModels: ({ provider }) => (provider === 'ollama' ? ['qwen3:8b', 'llama3.2:3b'] : []),
    providerUpdate: () => settings,
    providerSelect: () => settings,
    assistantSend: ({ text, turnId }) => {
      const turn = reply(String(text));
      turn.turnId = String(turnId);
      emit('proposals');
      return turn;
    },
    assistantCancel: () => null,
    assistantReset: () => null,
    performanceGet: () => performance,
    performanceSet: (change) => {
      Object.assign(performance, change);
      emit('performance');
      return performance;
    },
    localModelUnload: () => null,
    integrationsStatus: () => ({
      configs: [
        { id: 'claude-desktop', state: 'outdated' },
        { id: 'codex', state: 'not-found' },
      ],
      clients: [{ client: 'Claude Desktop', lastAt: Date.now() - 120_000, kind: 'workflow' }],
    }),
    integrationTest: () => ({
      read: { ok: true, simulated: false, error: null },
      proposal: { ok: true, planId: sessionPlan().id, error: null },
      milliseconds: 140,
    }),
  };

  return {
    call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
      const handler = handlers[method];
      if (!handler) return Promise.reject(new PreviewError('UNKNOWN_OPERATION', method));
      try {
        return Promise.resolve(structuredClone(handler(params)) as T);
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
    native<T>(command: string): Promise<T> {
      if (command === 'secret_status') {
        return Promise.resolve({
          openai: false,
          anthropic: false,
          compatible: false,
          compatibleBaseUrl: null,
        } as T);
      }
      return Promise.resolve(null as T);
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** What each preview state does after the interface loads, through its real flows. */
export const PREVIEW_SCRIPTS: Partial<Record<PreviewState, string[]>> = {
  conversation: ['Muéstrame las pistas que tengo abiertas.'],
  pending: ['Crea un clip de 4 compases en la escena 2 de Keys.'],
  approved: ['Crea un clip de 4 compases en la escena 2 de Keys.'],
  conflict: ['Crea un clip de 4 compases en la escena 2 de Keys.'],
  'set-changed': [
    'Prepara una sesión de composición a 85 BPM con cuatro pistas MIDI llamadas Piano, Bajo, Pulso y Atmósfera. Crea clips vacíos de ocho compases, prepara el piano para tocar y conserva el material existente.',
  ],
  plan: [
    'Prepara una sesión de composición a 85 BPM con cuatro pistas MIDI llamadas Piano, Bajo, Pulso y Atmósfera. Crea clips vacíos de ocho compases, prepara el piano para tocar y conserva el material existente.',
  ],
  compact: ['Crea un clip de 4 compases en la escena 2 de Keys.'],
  'music-plan': ['Crea una pista Keys con una progresión en Re menor con séptimas.'],
};

const audio = (path: string) => ({
  path,
  seconds: 64,
  sampleRate: 48_000,
  channels: 2,
  bits: 24,
});

/** An invented SynthMate package (contract 2.1): performed MIDI, declared drums, 6/8. */
const IMPORT_PREVIEW: ImportPreview = {
  inspection: {
    fileName: 'ejemplo.smx',
    bytes: 145_000_000,
    version: 2,
    app: 'SynthMate 0.2.0',
    createdAt: '2026-12-29T10:00:00Z',
    project: { id: 'ejemplo', name: 'Ejemplo' },
    tempo: 90,
    beatsPerBar: 6,
    denominator: 8,
    meterKind: 'compound',
    stemsIncludeMix: true,
    hasAutomation: true,
    contract: ['beatUnit', 'performedMidi', 'mix.layers', 'drums MIDI'],
    lengthBars: 32,
    sections: ['Intro', 'Tema', 'Vuelta', 'Final'].map((name, index) => ({
      name,
      startBar: 1 + index * 8,
      bars: 8,
    })),
    layers: [
      {
        id: 'arpa',
        label: 'Arpa',
        engine: 'synthmate',
        declared: true,
        midi: { path: 'midi/tracks/arpa.mid', notes: 32, endBeats: 96 },
        performedMidi: { path: 'midi/performed/arpa.mid', notes: 192, endBeats: 96 },
        performedDiffers: true,
        postFx: [],
        stem: audio('audio/stems/arpa.wav'),
        frozen: null,
        surge: null,
        sfz: null,
        sound: { identity: 'synthmate:arpa', label: 'Arpa', stemSound: 'own' },
        liveModes: ['arpeggiator', 'ghost'],
        muted: false,
        mix: { gainDb: -4, pan: 0.2, color: '#a050ff' },
      },
      {
        id: 'base',
        label: 'Base',
        engine: 'surge-xt',
        declared: true,
        midi: { path: 'midi/tracks/base.mid', notes: 24, endBeats: 96 },
        performedMidi: null,
        performedDiffers: null,
        postFx: ['tape', 'reverb'],
        stem: audio('audio/stems/base.wav'),
        frozen: null,
        surge: { state: 'sounds/surge/base.fxp', patch: 'Pads/Still' },
        sfz: null,
        sound: { identity: 'surge-xt:Pads/Still', label: 'Still', stemSound: 'own' },
        liveModes: [],
        muted: false,
        mix: { gainDb: -6, pan: -0.5, color: '#3a7bd5' },
      },
      {
        id: 'ritmo',
        label: 'Ritmo',
        engine: 'drums',
        declared: true,
        midi: { path: 'midi/tracks/ritmo.mid', notes: 160, endBeats: 96 },
        performedMidi: null,
        performedDiffers: null,
        postFx: [],
        stem: audio('audio/stems/ritmo.wav'),
        frozen: null,
        surge: null,
        sfz: null,
        sound: { identity: null, label: null, stemSound: 'own' },
        liveModes: [],
        muted: false,
        mix: { gainDb: -3, pan: 0, color: '#ff8800' },
      },
    ],
    mixReference: audio('audio/mix.wav'),
    dependencies: [{ name: 'Surge XT', version: '1.3', required: false, why: 'Capa Base en MIDI' }],
    caveats: [],
    files: [],
    fileCount: 16,
    warnings: [],
  },
  plan: {
    kind: 'synthmate-import',
    project: 'Ejemplo',
    mode: 'editing',
    layers: [
      {
        id: 'arpa',
        label: 'Arpa',
        engine: 'synthmate',
        representation: 'midi',
        options: ['audio', 'midi', 'both', 'skip'],
        fidelity: 'approximate',
        notes: [
          'Este MIDI ya incluye el arpegiador y Fantasma: no añadas otro en Live o sonará doble.',
        ],
        tracks: 1,
        instrument: 'Grand Piano',
        midiSource: 'performed',
        midiSources: ['performed', 'written'],
        kept: [
          'Alineación: todas las capas desde el compás 1',
          'Notas tal como suenan (MIDI interpretado)',
          'Volumen inicial y panorama del fader',
          'Color',
        ],
        approximate: ['Sonido: Grand Piano de Live'],
        lost: ['Curvas de volumen y automatización de SynthMate'],
      },
      {
        id: 'base',
        label: 'Base',
        engine: 'surge-xt',
        representation: 'midi',
        options: ['audio', 'midi', 'both', 'skip'],
        fidelity: 'exact-after-step',
        notes: [
          'No sonará hasta que cargues Surge XT en la pista y abras su estado .fxp (paso manual, abajo).',
        ],
        tracks: 1,
        instrument: null,
        midiSource: 'written',
        midiSources: ['written'],
        kept: ['Notas tal como se escribieron', 'Volumen inicial y panorama del fader', 'Color'],
        approximate: ['Espacio: añade Reverb a mano si tu Live lo incluye (no sonará igual)'],
        lost: [
          'Cinta: no hay equivalente en Live (solo está en el audio)',
          'Curvas de volumen y automatización de SynthMate',
        ],
      },
      {
        id: 'ritmo',
        label: 'Ritmo',
        engine: 'drums',
        representation: 'midi',
        options: ['audio', 'midi', 'both', 'skip'],
        fidelity: 'approximate',
        notes: [
          'Se carga 909 Core Kit. StudioMate no puede comprobar qué nota toca cada pad: escucha que bombo, caja y charles estén en su sitio.',
        ],
        tracks: 1,
        instrument: '909 Core Kit',
        midiSource: 'written',
        midiSources: ['written'],
        kept: ['Notas tal como se escribieron', 'Volumen inicial y panorama del fader', 'Color'],
        approximate: ['Sonido: 909 Core Kit (notas General MIDI, pads sin verificar)'],
        lost: ['Curvas de volumen y automatización de SynthMate'],
      },
    ],
    tracksNeeded: 3,
    tracksAvailable: 4,
    overLimit: false,
    strategies: [],
    manualSteps: [
      '«Base»: arrastra Surge XT (Plug-ins › VST3) a su pista y, en Surge, «Open Patch…» › 02 Base (Surge XT).fxp.',
    ],
    notes: [
      'Compás compuesto 6/8: Live cuenta 3 negras por compás y el tempo sigue en negras (90 BPM).',
    ],
    steps: 24,
  },
};
