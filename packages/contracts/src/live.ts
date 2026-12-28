import type { ChangeRequest, ChangeResult } from './changes.js';

/** Contract between the core and any Ableton backend (simulator today, a real bridge later). */

export const EDITIONS = ['lite', 'intro', 'standard', 'suite'] as const;
export type Edition = (typeof EDITIONS)[number];

/** `null` means the edition does not cap that resource. */
export interface EditionLimits {
  maxTracks: number | null;
  maxScenes: number | null;
  maxReturnTracks: number | null;
}

// Live 12 figures from https://www.ableton.com/en/upgrade-live/ (checked 2026-12-27).
export const EDITION_LIMITS: Record<Edition, EditionLimits> = {
  lite: { maxTracks: 8, maxScenes: 16, maxReturnTracks: 2 },
  intro: { maxTracks: 16, maxScenes: 16, maxReturnTracks: 2 },
  standard: { maxTracks: null, maxScenes: null, maxReturnTracks: 12 },
  suite: { maxTracks: null, maxScenes: null, maxReturnTracks: 12 },
};

export const UNKNOWN_LIMITS: EditionLimits = {
  maxTracks: null,
  maxScenes: null,
  maxReturnTracks: null,
};

export interface AdapterInfo {
  /** Lets every response state whether data comes from a simulation or from Ableton. */
  kind: 'simulator' | 'live';
  name: string;
}

export interface AdapterCapabilities {
  /** Whether this adapter can apply changes now (real Live: paired with StudioMate Desktop). */
  canWrite: boolean;
  connected: boolean;
  /** `unknown` when Live does not report it; never guessed. */
  edition: Edition | 'unknown';
  /** `null` when no real Ableton instance is behind the adapter. */
  liveVersion: string | null;
  limits: EditionLimits;
}

export interface TransportState {
  isPlaying: boolean;
  /** `null` when this Live build does not report it. */
  isRecording: boolean | null;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
  /** Song position in beats; absent when the adapter does not report it. */
  songTimeBeats?: number | null | undefined;
  /** Arrangement loop, in beats. */
  loop?: { enabled: boolean; startBeats: number; lengthBeats: number } | null | undefined;
}

export interface LiveSetSummary {
  trackCount: number;
  sceneCount: number;
  returnTrackCount: number;
  sceneNames: string[];
  /** Ids of return tracks and master work with get_track_details. */
  returnTracks: { id: string; name: string }[];
  masterTrack: { id: string; name: string } | null;
}

export interface TrackSummary {
  id: string;
  index: number;
  name: string;
  type: 'midi' | 'audio' | 'group' | 'return' | 'master';
  /** Names of the instruments on the track. */
  instruments: string[];
  /** '#rrggbb' as Live shows it. Optional: older scripts do not report mixer state. */
  color?: string | null | undefined;
  mute?: boolean | null | undefined;
  solo?: boolean | null | undefined;
  /** `null` when the track cannot be armed. */
  arm?: boolean | null | undefined;
}

export interface DeviceSummary {
  index: number;
  name: string;
  className: string;
  type: 'instrument' | 'audio_effect' | 'midi_effect' | 'unknown';
  /** Contents of a rack, one level deep. */
  chains: { name: string; devices: string[] }[];
}

export interface MidiNote {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
  muted: boolean;
}

export interface NotePage {
  notes: MidiNote[];
  total: number;
}

export const BROWSER_CATEGORIES = [
  'sounds',
  'drums',
  'instruments',
  'audio_effects',
  'midi_effects',
  'max_for_live',
  'plugins',
  'clips',
  'samples',
  'packs',
  'user_library',
] as const;
export type BrowserCategory = (typeof BROWSER_CATEGORIES)[number];

export interface BrowserItem {
  index: number;
  name: string;
  isFolder: boolean;
  isLoadable: boolean;
  isDevice: boolean;
}

export interface BrowserPage {
  items: BrowserItem[];
  total: number;
}

export interface BrowserQuery {
  category: BrowserCategory;
  /** Child indexes from the category root. */
  path: number[];
  offset: number;
  limit: number;
}

export interface DeviceParameter {
  index: number;
  name: string;
  value: number | null;
  min: number | null;
  max: number | null;
  /** The value as Live shows it ("-6.0 dB", "440 Hz"). */
  display?: string | null | undefined;
  isQuantized?: boolean | undefined;
  /** Names of the steps of a quantized parameter; value is the step index. */
  items?: string[] | undefined;
}

export interface ParameterPage {
  parameters: DeviceParameter[];
  total: number;
}

export interface ClipSummary {
  slotIndex: number;
  name: string;
  lengthBeats: number;
  isMidi?: boolean | undefined;
  isPlaying?: boolean | undefined;
}

export interface MixerState {
  /** As Live shows them: "-6.0 dB", "C", "25L". */
  volume: string | null;
  pan: string | null;
  sends: { index: number; name: string; display: string | null }[];
}

export interface TrackDetails extends TrackSummary {
  clips: ClipSummary[];
  devices: DeviceSummary[];
  mixer?: MixerState | null | undefined;
}

export interface LibraryMatch {
  category: BrowserCategory;
  /** Child indexes from the category root: what load operations take. */
  path: number[];
  name: string;
  isLoadable: boolean;
  isDevice: boolean;
}

export interface LibrarySearch {
  matches: LibraryMatch[];
  /** The search stopped early (too many items visited); try a narrower query or category. */
  truncated: boolean;
}

export interface NewMidiClip {
  trackId: string;
  slotIndex: number;
  lengthBeats: number;
  name?: string | undefined;
}

export interface TrackPage {
  tracks: TrackSummary[];
  total: number;
}

/**
 * Write methods must be atomic: they either apply fully or throw a StudioMateError.
 * Throw OUTCOME_UNKNOWN when the change may have been applied but cannot be confirmed.
 */
export interface AbletonAdapter {
  readonly info: AdapterInfo;
  /**
   * Identity of the set and of the connection, part of every proposal: a different value means
   * another set, a restart or a new pairing, and pending approvals no longer apply.
   */
  identity(signal: AbortSignal): Promise<string>;
  getCapabilities(signal: AbortSignal): Promise<AdapterCapabilities>;
  getLiveSet(signal: AbortSignal): Promise<LiveSetSummary>;
  getTransport(signal: AbortSignal): Promise<TransportState>;
  listTracks(offset: number, limit: number, signal: AbortSignal): Promise<TrackPage>;
  getTrack(trackId: string, signal: AbortSignal): Promise<TrackDetails>;
  getDeviceParameters(
    trackId: string,
    deviceIndex: number,
    offset: number,
    limit: number,
    signal: AbortSignal,
  ): Promise<ParameterPage>;
  getClipNotes(
    trackId: string,
    slotIndex: number,
    offset: number,
    limit: number,
    signal: AbortSignal,
  ): Promise<NotePage>;
  browseLibrary(query: BrowserQuery, signal: AbortSignal): Promise<BrowserPage>;
  searchLibrary(
    category: BrowserCategory,
    query: string,
    limit: number,
    signal: AbortSignal,
  ): Promise<LibrarySearch>;
  /** Track selected in Live, if any: context for "this track". */
  selectedTrackId?(signal: AbortSignal): Promise<string | null>;
  /** Applies one checked change as one undo step. Throws StudioMateError when Live refuses. */
  applyChange(change: ChangeRequest, signal: AbortSignal, requestId: string): Promise<ChangeResult>;
  createMidiTrack(
    name: string | undefined,
    signal: AbortSignal,
    requestId: string,
  ): Promise<TrackSummary>;
  createMidiClip(clip: NewMidiClip, signal: AbortSignal, requestId: string): Promise<ClipSummary>;
  setTempo(tempo: number, signal: AbortSignal, requestId: string): Promise<TransportState>;
  /** After an uncertain outcome: whether that change was applied. Never retries it. */
  wasApplied?(requestId: string, signal: AbortSignal): Promise<boolean>;
}
