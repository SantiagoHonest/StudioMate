/** Shapes returned by the trusted process (packages/desktop-host). */

export type Rule = 'auto' | 'ask' | 'block';
export type Profile = 'observer' | 'assisted' | 'custom' | 'creative';
export type Target = 'simulator' | 'ableton';
export type WriteState = 'none' | 'locked' | 'read-only' | 'ask' | 'autonomy';
/** What StudioMate can do with Live right now, as the trusted process sees it. */
export type LinkState =
  'none' | 'disconnected' | 'read-only' | 'needs-pairing' | 'ready' | 'locked';
/** Why a pairing that existed stopped working. */
export type PairingLoss = 'set-changed' | 'live-restarted' | 'live-forgot' | 'locked';
export type Category =
  'transport' | 'tracks' | 'clips' | 'instruments' | 'effects' | 'mixer' | 'destructive';

export interface Status {
  target: Target | null;
  connected: boolean;
  simulated: boolean;
  edition?: string;
  liveVersion?: string | null;
  canWrite?: boolean;
  paired?: boolean;
  writes: WriteState;
  link: LinkState;
  pairingLost: PairingLoss | null;
  readOnlyReason: 'script-read-only' | 'script-outdated' | null;
  error: string | null;
  /** Live is doing a long change (loading an instrument…): the rest is the last known status. */
  busy?: { kind: 'instrument' | 'device'; since: number } | null;
}

export interface Track {
  id: string;
  index: number;
  name: string;
  /** 'midi', 'audio' or another kind Live may add. */
  type: string;
  instruments: string[];
  color?: string;
  mute?: boolean;
  solo?: boolean;
  arm?: boolean | null;
  locked: boolean;
}

export interface Transport {
  isPlaying: boolean;
  isRecording: boolean | null;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
}

export interface Studio {
  transport: Transport;
  liveSet: {
    trackCount: number;
    sceneCount: number;
    returnTracks: { id: string; name: string }[];
    masterTrack: { id: string; name: string } | null;
  };
  selectedTrackId: string | null;
  tracks: Track[];
}

export interface TrackDetails extends Track {
  clips: { slotIndex: number; name: string; lengthBeats: number; isPlaying?: boolean }[];
  devices: { index: number; name: string; className?: string }[];
}

export interface OperationRow {
  operation: string;
  title: string;
  category: Category;
  rule: Rule;
  choices: Rule[];
  canGrant: boolean;
  verifiedInLive: boolean;
  effective: Rule;
}

export interface GrantView {
  id: string;
  operations: string[];
  expiresAt: number | null;
  createdAt: number;
}

export interface PolicyView {
  policy: {
    profile: Profile;
    rules: Record<string, Rule>;
    lockedTracks: { id: string; name: string }[];
    writesLocked: boolean;
  };
  target: 'simulator' | 'live';
  categories: Category[];
  operations: OperationRow[];
  grants: GrantView[];
}

export interface ChangePreview {
  field: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
}

export type CardStatus =
  | 'pending'
  | 'executing'
  | 'applied'
  | 'rejected'
  | 'expired'
  | 'revoked'
  | 'conflict'
  | 'failed'
  | 'unknown';

export interface ProposalCardData {
  requestId: string;
  operation: string;
  origin: string;
  preview: ChangePreview[];
  input: Record<string, unknown>;
  createdAt: number;
  expiresAt: number;
  status: CardStatus;
  verified?: boolean;
  error?: { code: string; message: string };
}

export type StepStatus = 'pending' | 'skipped' | 'running' | 'done' | 'failed' | 'not-run';
export type PlanStatus =
  'draft' | 'approved' | 'running' | 'done' | 'partial' | 'failed' | 'cancelled';

export interface PlanStep {
  id: string;
  operation: string;
  args: Record<string, unknown>;
  dependsOn: string[];
  excluded: boolean;
  rule: Rule;
  preview: ChangePreview[];
  issues: string[];
  status: StepStatus;
  error?: { code: string; message: string };
  /** After an unclear failure, what Live showed: applied (true), not applied (false), unknown. */
  reconciled?: boolean | null;
}

/** Why a whole plan cannot run now: the app chooses the words and the action. */
export interface PlanBlocker {
  code: 'NOT_PAIRED' | 'WRITES_LOCKED' | 'DISCONNECTED' | 'READ_ONLY';
  reason: string | null;
}

export interface PlanReview {
  reason: 'session-changed';
  differences: {
    stepId: string;
    field: string;
    was: ChangePreview['before'];
    now: ChangePreview['before'];
  }[];
  newIssues: { stepId: string; issue: string }[];
}

export interface Plan {
  id: string;
  goal: string;
  createdAt: number;
  origin: string;
  steps: PlanStep[];
  fingerprint: string;
  status: PlanStatus;
  resources: { newTracks: number; newScenes: number; newClips: number; trackLimit: number | null };
  ready: boolean;
  blocker: PlanBlocker | null;
  review?: PlanReview;
  resumedFrom?: { planId: string; confirmed: string[]; repeated: string[] };
  /** What the workflow computed (chords, patterns…): descriptive only, not approved as such. */
  facts?: Record<string, unknown>;
}

export interface HistoryEntry {
  time: string;
  origin: string;
  target: string;
  operation: string;
  outcome: string;
}

export interface ScriptStatus {
  abletonApps: { name: string; version: string | null }[];
  userLibraryFound: boolean;
  state: 'absent' | 'installed' | 'outdated' | 'modified' | 'foreign';
  withWrites: boolean | null;
  installedVersion: string | null;
  bundledVersion: string | null;
  updateAvailable: boolean;
  bridgeSocket: boolean;
  backups: { name: string; version: string | null; withWrites: boolean | null }[];
}

export interface ClientExample {
  id: string;
  name: string;
  file: string;
  snippet: string;
  check: string;
  /** True only once someone ran it in that client; generated is not verified. */
  verified: boolean;
  /** A terminal command that adds the same (Claude Code). */
  command?: string;
}

export type ConfigState = 'not-found' | 'not-configured' | 'up-to-date' | 'outdated' | 'unreadable';

export interface IntegrationsStatus {
  configs: { id: string; state: ConfigState }[];
  clients: { client: string; lastAt: number; kind: string }[];
}

export interface LinkTestResult {
  read: { ok: boolean; simulated: boolean | null; error: string | null };
  proposal: { ok: boolean; planId: string | null; error: string | null };
  milliseconds: number;
}

export interface Connections {
  launch: { command: string; args: string[] };
  clients: ClientExample[];
  access: string;
}

export type ProviderId = 'ollama' | 'openai' | 'anthropic' | 'compatible';
export type ShareLevel = 'minimal' | 'names' | 'full';

export interface AssistantSettings {
  selected: ProviderId;
  providers: Record<ProviderId, { enabled: boolean; share: ShareLevel; model: string | null }>;
  info: Record<
    ProviderId,
    { name: string; location: 'local' | 'remote'; billing: 'free' | 'api'; needsKey: boolean }
  >;
  shareLevels: ShareLevel[];
}

export interface SecretStatus {
  openai: boolean;
  anthropic: boolean;
  compatible: boolean;
  compatibleBaseUrl: string | null;
}

export interface AssistantTurn {
  turnId: string;
  reply: string;
  activity: { name: string; ok: boolean; code?: string }[];
  proposals: string[];
  plans: string[];
  cancelled: boolean;
  deferred?: boolean;
}

export interface OperationResult {
  ok: boolean;
  error?: { code: string; message: string };
  data?: unknown;
  verified?: boolean;
  requestId?: string;
}

// --- Importar desde SynthMate ---

export type ImportMode = 'sound' | 'editing' | 'hybrid';
export type LayerRepresentation = 'audio' | 'midi' | 'both' | 'skip';
export type ImportFidelity = 'exact' | 'exact-after-step' | 'approximate' | 'reference' | 'none';

export interface PackageCandidate {
  path: string;
  name: string;
  bytes: number;
  modified: number;
}

export type MidiSource = 'performed' | 'written';

export interface ImportLayerRow {
  id: string;
  label: string;
  engine: string;
  representation: LayerRepresentation;
  options: LayerRepresentation[];
  fidelity: ImportFidelity;
  notes: string[];
  tracks: number;
  instrument: string | null;
  midiSource: MidiSource | null;
  midiSources: MidiSource[];
  kept: string[];
  approximate: string[];
  lost: string[];
}

export interface ImportPlanFacts {
  kind: 'synthmate-import';
  project: string;
  mode: ImportMode;
  layers: ImportLayerRow[];
  tracksNeeded: number;
  tracksAvailable: number | null;
  overLimit: boolean;
  strategies: string[];
  manualSteps: string[];
  notes: string[];
  steps?: number;
  folder?: string;
}

interface AudioSummary {
  path: string;
  seconds: number;
  sampleRate: number;
  channels: number;
  bits: number;
}

export interface SmxLayerSummary {
  id: string;
  label: string;
  engine: string;
  declared: boolean;
  midi: { path: string; notes: number; endBeats: number } | null;
  performedMidi: { path: string; notes: number; endBeats: number } | null;
  performedDiffers: boolean | null;
  postFx: string[] | null;
  stem: AudioSummary | null;
  frozen: AudioSummary | null;
  surge: { state: string | null; patch: string | null } | null;
  sfz: string | null;
  sound: { identity: string | null; label: string | null; stemSound: string | null };
  liveModes: string[];
  muted: boolean;
  mix: { gainDb: number | null; pan: number | null; color: string | null } | null;
}

export interface SmxSummary {
  fileName: string;
  bytes: number;
  version: number;
  app: string;
  createdAt: string | null;
  project: { id: string; name: string };
  tempo: number;
  beatsPerBar: number;
  denominator: number;
  meterKind: 'simple' | 'compound';
  stemsIncludeMix: boolean;
  hasAutomation: boolean;
  contract: string[];
  lengthBars: number;
  sections: { name: string; startBar: number; bars: number }[];
  layers: SmxLayerSummary[];
  mixReference: AudioSummary | null;
  dependencies: { name: string; version?: string; required?: boolean; why?: string }[];
  caveats: string[];
  files: { path: string; bytes: number; state: string; reason?: string }[];
  fileCount: number;
  warnings: string[];
}

export interface ImportPreview {
  inspection: SmxSummary;
  plan: ImportPlanFacts;
}

export interface SoundEntry {
  id: string;
  planId: string;
  goal: string;
  at: number;
  changes: { name: string; before: number; after: number }[];
  side: 'A' | 'B';
}

export interface SoundSwitchResult {
  side: 'A' | 'B';
  applied: number;
  kept: string[];
  already: number;
}
