/** Shapes returned by the trusted process (packages/desktop-host). */

export type Rule = 'auto' | 'ask' | 'block';
export type Profile = 'observer' | 'assisted' | 'custom' | 'creative';
export type WriteOperation = 'set_tempo' | 'create_midi_track' | 'create_empty_midi_clip';

export interface Status {
  target: 'simulator' | 'ableton' | null;
  connected: boolean;
  simulated: boolean;
  edition?: string;
  liveVersion?: string | null;
  canWrite?: boolean;
  paired?: boolean;
  error: string | null;
}

export interface Track {
  id: string;
  index: number;
  name: string;
  type: string;
  instruments: string[];
  locked: boolean;
}

export interface Studio {
  transport: {
    isPlaying: boolean;
    isRecording: boolean | null;
    tempo: number;
    timeSignature: { numerator: number; denominator: number };
  };
  liveSet: {
    trackCount: number;
    sceneCount: number;
    returnTracks: { id: string; name: string }[];
    masterTrack: { id: string; name: string } | null;
  };
  tracks: Track[];
}

export interface PolicyView {
  policy: {
    profile: Profile;
    rules: Record<WriteOperation, Rule>;
    lockedTracks: { id: string; name: string }[];
    writesLocked: boolean;
  };
  operations: {
    operation: WriteOperation;
    rule: Rule;
    effective: { simulator: Rule; live: Rule };
  }[];
  future: string[];
}

export interface ChangePreview {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

export interface ProposalView {
  requestId: string;
  operation: WriteOperation;
  input: Record<string, unknown>;
  preview: ChangePreview[];
  expiresAt: number;
}

export interface HistoryEntry {
  time: string;
  origin: string;
  target: string;
  operation: string;
  outcome: string;
  verified?: boolean;
}

export interface OperationResult {
  ok: boolean;
  error?: { code: string; message: string };
  data?: unknown;
  verified?: boolean;
}

export interface ScriptStatus {
  destination: string;
  state: 'absent' | 'installed' | 'outdated' | 'modified' | 'foreign';
  withWrites: boolean | null;
}

export interface ClientExample {
  id: string;
  name: string;
  file: string;
  snippet: string;
  check: string;
}

export interface Provider {
  id: string;
  name: string;
  enabled: boolean;
  implemented: boolean;
  location: 'local' | 'remote';
  billing: 'free' | 'api';
  shares: string;
}

export interface Connections {
  clients: ClientExample[];
  providers: Provider[];
}

export interface AssistantTurn {
  reply: string;
  toolCalls: { name: string; ok: boolean; code?: string }[];
  proposed: number;
}

export interface ChatEntry {
  role: 'user' | 'assistant';
  text: string;
  turn?: AssistantTurn;
}

export interface PlanStep {
  operation: string;
  rule: Rule;
  preview: ChangePreview[];
}
