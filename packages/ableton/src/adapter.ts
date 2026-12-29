import { createHmac, randomBytes } from 'node:crypto';
import {
  EDITION_LIMITS,
  EDITIONS,
  SCRIPT_04_CHANGES,
  SCRIPT_05_CHANGES,
  StudioMateError,
  UNKNOWN_LIMITS,
  type AbletonAdapter,
  type AdapterCapabilities,
  type BrowserCategory,
  type BrowserPage,
  type BrowserQuery,
  type ChangeRequest,
  type ChangeResult,
  type LibrarySearch,
  type NotePage,
  type ClipSummary,
  type LiveSetSummary,
  type NewMidiClip,
  type ParameterPage,
  type PerformanceReading,
  type SessionSettings,
  type TrackDetails,
  type TrackRouting,
  type ArrangementClip,
  type TrackPage,
  type TrackSummary,
  type TransportState,
} from '@studiomate/contracts';
import type * as z from 'zod/v4';
import { BridgeClient } from './bridge-client.js';
import { stateDir } from './paths.js';
import {
  appliedSchema,
  browserPageSchema,
  changeSchema,
  helloSchema,
  locatorsSchema,
  metersSchema,
  performanceSchema,
  routingSchema,
  arrangementClipsSchema,
  sessionSettingsSchema,
  lockSchema,
  notePageSchema,
  overviewSchema,
  pairBeginSchema,
  pairFinishSchema,
  parameterPageSchema,
  probeSchema,
  searchSchema,
  trackPageSchema,
  trackSchema,
} from './schemas.js';

/** A signed change is only accepted by Live for this long. */
const CHANGE_LIFETIME_SECONDS = 30;
const NEEDS_05 =
  'This needs StudioMate Remote Script 0.5 in Live; the installed one is older. Update it from StudioMate Desktop.';
/** Oldest Remote Script that understands every change this adapter sends. */
export const MIN_WRITE_SCRIPT = '0.3.0';
/** First script that keeps the pairing when another set opens in the same Live process. */
export const TRUST_ACROSS_SETS_SCRIPT = '0.3.1';

const versionAtLeast = (version: string, minimum: string): boolean => {
  const parts = (text: string) => text.split('.').map(Number);
  const [a, b] = [parts(version), parts(minimum)];
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
};

interface Pairing {
  key: Buffer;
  keyId: string;
  sessionId: string;
}

/** What the Remote Script says about itself right now; nothing here is secret. */
export interface LiveSessionInfo {
  /** Changes every time the script starts: a new set, a reload or a Live restart. */
  sessionId: string;
  /** Changes when another set is open, even if the script kept running. */
  setId: string | null;
  /** The script was installed with writing (writer.py present). */
  writesInstalled: boolean;
  /** The installed script understands every change this adapter sends. */
  scriptUpToDate: boolean;
  scriptVersion: string;
  /** Live holds a key, whoever paired it. */
  liveHasKey: boolean;
  /** This app's key is the one Live holds, for this script session. */
  paired: boolean;
  /** The script keeps its trust across sets of one Live process (0.3.1 and later). */
  keepsTrustAcrossSets: boolean;
  /** Live still trusts this app's key, but under a new script session (see rebind). */
  sameKeyNewSession: boolean;
}

/**
 * Real Ableton Live through the StudioMateProbe Remote Script.
 * It reads for anyone holding the transport token. It can only change Live after pairing,
 * which only StudioMate Desktop does: the key exists in this object's memory and nowhere else.
 */
export class AbletonLiveAdapter implements AbletonAdapter {
  readonly info = { kind: 'live', name: 'Ableton Live (StudioMateProbe)' } as const;

  private readonly bridge: BridgeClient;
  private pairing: Pairing | null = null;

  constructor(directory: string = stateDir()) {
    this.bridge = new BridgeClient(directory);
  }

  async getCapabilities(signal: AbortSignal): Promise<AdapterCapabilities> {
    const { liveVersion, variant, sessionId, writes, keyId, scriptVersion, changes } =
      await this.hello(signal);
    const edition = EDITIONS.find((name) => name === variant?.toLowerCase()) ?? 'unknown';
    return {
      // A restart of Live or of the script forgets the key on Live's side.
      canWrite:
        writes === true &&
        versionAtLeast(scriptVersion, MIN_WRITE_SCRIPT) &&
        this.pairing?.sessionId === sessionId &&
        this.pairing.keyId === keyId,
      connected: true,
      edition,
      liveVersion,
      limits: edition === 'unknown' ? UNKNOWN_LIMITS : EDITION_LIMITS[edition],
      changes: changes ?? null,
    };
  }

  /** One reading of the script's session, for the app to follow Live's life cycle. */
  async sessionInfo(signal: AbortSignal): Promise<LiveSessionInfo> {
    const hello = await this.hello(signal);
    const { setId } = await this.overview(signal);
    const writesInstalled = hello.writes === true;
    const sameKey =
      this.pairing !== null &&
      typeof hello.keyId === 'string' &&
      this.pairing.keyId === hello.keyId;
    return {
      sessionId: hello.sessionId,
      setId: setId ?? null,
      writesInstalled,
      scriptUpToDate: versionAtLeast(hello.scriptVersion, MIN_WRITE_SCRIPT),
      scriptVersion: hello.scriptVersion,
      keepsTrustAcrossSets: versionAtLeast(hello.scriptVersion, TRUST_ACROSS_SETS_SCRIPT),
      liveHasKey: typeof hello.keyId === 'string',
      paired: writesInstalled && sameKey && this.pairing?.sessionId === hello.sessionId,
      sameKeyNewSession: sameKey && this.pairing?.sessionId !== hello.sessionId,
    };
  }

  /**
   * Live forgot this app's key (another set, a reload, a lock): forget it here too, so the app
   * never shows a pairing that no longer exists.
   */
  forgetPairing(): void {
    this.pairing?.key.fill(0);
    this.pairing = null;
  }

  /**
   * A script that keeps its trust across sets (proposed in PAIRING_RESEARCH) still holds this
   * app's key under a new session id. Signing then binds changes to the new session.
   */
  rebindSession(sessionId: string): void {
    if (this.pairing) this.pairing = { ...this.pairing, sessionId };
  }

  async identity(signal: AbortSignal): Promise<string> {
    const { sessionId } = await this.hello(signal);
    const { setId } = await this.overview(signal);
    return [sessionId, setId ?? 'unknown-set', this.pairing?.keyId ?? 'unpaired'].join(':');
  }

  async getLiveSet(signal: AbortSignal): Promise<LiveSetSummary> {
    const { trackCount, sceneCount, returnTrackCount, sceneNames, returnTracks } =
      await this.overview(signal);
    return {
      trackCount,
      sceneCount,
      returnTrackCount,
      sceneNames,
      // The script lists the master right after the return tracks.
      returnTracks: returnTracks.slice(0, returnTrackCount),
      masterTrack: returnTracks[returnTrackCount] ?? null,
    };
  }

  async getTransport(signal: AbortSignal): Promise<TransportState> {
    const { isPlaying, isRecording, tempo, numerator, denominator, songTime, loop } =
      await this.overview(signal);
    return {
      isPlaying,
      isRecording: isRecording ?? null,
      tempo,
      timeSignature: { numerator, denominator },
      songTimeBeats: songTime ?? null,
      loop: loop
        ? { enabled: loop.enabled, startBeats: loop.start, lengthBeats: loop.length }
        : null,
    };
  }

  async getSessionSettings(signal: AbortSignal): Promise<SessionSettings> {
    await this.require04(signal);
    const settings = await this.bridge.request(
      'session_settings',
      {},
      sessionSettingsSchema,
      signal,
    );
    const { locators } = await this.bridge.request('locators', {}, locatorsSchema, signal);
    return {
      timeSignature: settings.timeSignature,
      launchQuantization: settings.launchQuantization,
      recordQuantization: settings.recordQuantization,
      metronome: settings.metronome,
      sessionRecord: settings.sessionRecord,
      arrangementRecord: settings.arrangementRecord,
      canCaptureMidi: settings.canCaptureMidi,
      isPlaying: settings.isPlaying,
      locators,
    };
  }

  async getPerformanceReading(signal: AbortSignal): Promise<PerformanceReading> {
    await this.require04(signal);
    const cpu = await this.bridge.request('performance', {}, performanceSchema, signal);
    const { tracks, master } = await this.bridge.request('meters', {}, metersSchema, signal);
    return { liveCpu: { average: cpu.averageCpu, peak: cpu.peakCpu }, tracks, master };
  }

  async getTrackRouting(trackId: string, signal: AbortSignal): Promise<TrackRouting> {
    await this.require04(signal);
    return this.bridge.request('routing', { trackId }, routingSchema, signal);
  }

  async getArrangementClips(trackId: string, signal: AbortSignal): Promise<ArrangementClip[]> {
    if (!((await this.hello(signal)).reads ?? []).includes('arrangement_clips')) {
      throw new StudioMateError('UNSUPPORTED', NEEDS_05);
    }
    const { clips } = await this.bridge.request(
      'arrangement_clips',
      { trackId },
      arrangementClipsSchema,
      signal,
    );
    return clips;
  }

  /** Imports need 0.5: an older script would answer them as unknown. */
  private async require05(kind: string, signal: AbortSignal): Promise<void> {
    if (!((await this.hello(signal)).changes ?? []).includes(kind)) {
      throw new StudioMateError('UNSUPPORTED', NEEDS_05);
    }
  }

  /** 0.4 reads and changes fail clearly with an older script instead of as "unknown method". */
  private async require04(signal: AbortSignal): Promise<void> {
    if ((await this.hello(signal)).changes === undefined) {
      throw new StudioMateError(
        'UNSUPPORTED',
        'This needs StudioMate Remote Script 0.4 in Live; the installed one is older. Update it from StudioMate Desktop.',
      );
    }
  }

  listTracks(offset: number, limit: number, signal: AbortSignal): Promise<TrackPage> {
    return this.bridge.request('tracks', { offset, limit }, trackPageSchema, signal);
  }

  getTrack(trackId: string, signal: AbortSignal): Promise<TrackDetails> {
    return this.bridge.request('track', { trackId }, trackSchema, signal);
  }

  getDeviceParameters(
    trackId: string,
    deviceIndex: number,
    offset: number,
    limit: number,
    signal: AbortSignal,
  ): Promise<ParameterPage> {
    const params = { trackId, deviceIndex, offset, limit };
    return this.bridge.request('parameters', params, parameterPageSchema, signal);
  }

  getClipNotes(
    trackId: string,
    slotIndex: number,
    offset: number,
    limit: number,
    signal: AbortSignal,
  ): Promise<NotePage> {
    const params = { trackId, slotIndex, offset, limit };
    return this.bridge.request('notes', params, notePageSchema, signal);
  }

  browseLibrary(query: BrowserQuery, signal: AbortSignal): Promise<BrowserPage> {
    return this.bridge.request('browse', { ...query }, browserPageSchema, signal);
  }

  async searchLibrary(
    category: BrowserCategory,
    query: string,
    limit: number,
    signal: AbortSignal,
  ): Promise<LibrarySearch> {
    const found = await this.bridge.request(
      'search',
      { category, query, limit },
      searchSchema,
      signal,
    );
    return {
      truncated: found.truncated,
      matches: found.matches.map((match) => ({ ...match, category })),
    };
  }

  async selectedTrackId(signal: AbortSignal): Promise<string | null> {
    return (await this.overview(signal)).selectedTrackId ?? null;
  }

  /** Main-thread time of the last request, measured inside Live. */
  get lastElapsedMs(): number | null {
    return this.bridge.lastElapsedMs;
  }

  /** Diagnostic report: what this Live build actually exposes. */
  probe(signal: AbortSignal) {
    return this.bridge.request('probe', {}, probeSchema, signal);
  }

  // --- Pairing (StudioMate Desktop only) ---

  /** Live shows a code and this word in its status bar; the code is never returned. */
  beginPairing(signal: AbortSignal) {
    return this.bridge.request('pair_begin', {}, pairBeginSchema, signal);
  }

  /** The person typed the code shown in Live. Generates the key that signs every change. */
  async finishPairing(code: string, signal: AbortSignal): Promise<void> {
    const key = randomBytes(32);
    const { keyId, sessionId } = await this.bridge.request(
      'pair_finish',
      { code, key: key.toString('hex') },
      pairFinishSchema,
      signal,
    );
    this.pairing = { key, keyId, sessionId };
  }

  /** Forgets the key here first, so writing stops even if Live does not answer. */
  async lockWrites(signal: AbortSignal): Promise<void> {
    this.pairing?.key.fill(0);
    this.pairing = null;
    await this.bridge.request('lock', {}, lockSchema, signal);
  }

  get isPaired(): boolean {
    return this.pairing !== null;
  }

  // --- Changes: checked again by the script, applied as one undo step each ---

  /**
   * Sends one change, signed, with the state it expects where Live cannot tell by itself.
   * The script's method has the change's kind as its name.
   */
  async applyChange(
    change: ChangeRequest,
    signal: AbortSignal,
    requestId: string,
  ): Promise<ChangeResult> {
    const { kind, ...args } = change;
    if ((SCRIPT_04_CHANGES as readonly string[]).includes(kind)) await this.require04(signal);
    if ((SCRIPT_05_CHANGES as readonly string[]).includes(kind)) await this.require05(kind, signal);
    const expected = await this.expectedState(change, signal);
    return this.signed(kind, { ...args, ...expected }, requestId, changeSchema, signal, {
      blocking: blockingLabel(change),
    });
  }

  /** The long change Live is doing now, if any (loading an instrument…). */
  get busyWith(): { label: string; since: number } | null {
    return this.bridge.busyWith;
  }

  /** Resolves when Live has no long change running. */
  whenIdle(): Promise<void> {
    return this.bridge.whenIdle();
  }

  /** Shortcuts kept for scripts and tests. */
  async setTempo(tempo: number, signal: AbortSignal, requestId: string): Promise<TransportState> {
    await this.applyChange({ kind: 'set_tempo', tempo }, signal, requestId);
    return this.getTransport(signal); // read back what Live actually holds
  }

  async createMidiTrack(
    name: string | undefined,
    signal: AbortSignal,
    requestId: string,
  ): Promise<TrackSummary> {
    const { trackId } = await this.applyChange(
      { kind: 'create_track', trackType: 'midi', name },
      signal,
      requestId,
    );
    const {
      id,
      index,
      name: created,
      type,
      instruments,
    } = await this.getTrack(String(trackId), signal);
    return { id, index, name: created, type, instruments };
  }

  async createMidiClip(
    clip: NewMidiClip,
    signal: AbortSignal,
    requestId: string,
  ): Promise<ClipSummary> {
    await this.applyChange({ kind: 'create_midi_clip', ...clip }, signal, requestId);
    const created = (await this.getTrack(clip.trackId, signal)).clips.find(
      (candidate) => candidate.slotIndex === clip.slotIndex,
    );
    if (!created)
      throw new StudioMateError('OUTCOME_UNKNOWN', 'The clip was not found after creating it');
    return created;
  }

  /** State read just before signing: Live refuses the change if it moved in between. */
  private async expectedState(change: ChangeRequest, signal: AbortSignal) {
    if (change.kind === 'set_tempo') return { expectedTempo: (await this.overview(signal)).tempo };
    if (change.kind === 'create_track') return { expectedTrackIds: await this.allTrackIds(signal) };
    if (change.kind === 'create_scene' || change.kind === 'duplicate_scene') {
      return { expectedSceneCount: (await this.overview(signal)).sceneCount };
    }
    if (change.kind === 'set_time_signature') {
      const { numerator, denominator } = await this.overview(signal);
      return { expected: { numerator, denominator } };
    }
    if (change.kind === 'add_locator') {
      const { locators } = await this.bridge.request('locators', {}, locatorsSchema, signal);
      return { expectedCount: locators.length };
    }
    if (change.kind === 'rename_scene') {
      return { expectedName: (await this.overview(signal)).sceneNames[change.sceneIndex] ?? null };
    }
    return {};
  }

  async wasApplied(requestId: string, signal: AbortSignal): Promise<boolean> {
    return (await this.bridge.request('was_applied', { requestId }, appliedSchema, signal)).applied;
  }

  close(): void {
    this.pairing?.key.fill(0);
    this.pairing = null;
    this.bridge.close();
  }

  private async signed<S extends z.ZodType>(
    method: string,
    args: Record<string, unknown>,
    requestId: string,
    schema: S,
    signal: AbortSignal,
    options: { blocking?: string | undefined } = {},
  ): Promise<z.output<S>> {
    if (!this.pairing) {
      throw new StudioMateError('NOT_PAIRED', 'StudioMate Desktop is not paired with Live');
    }
    const { key, keyId, sessionId } = this.pairing;
    // The script verifies the signature over these exact bytes, so no canonical form is needed.
    const payload = JSON.stringify({
      method,
      args,
      requestId,
      sessionId,
      keyId,
      expiresAt: Math.floor(Date.now() / 1000) + CHANGE_LIFETIME_SECONDS,
    });
    const mac = createHmac('sha256', key).update(payload).digest('hex');
    return this.bridge.request(
      'write',
      { payload, mac },
      schema,
      signal,
      options.blocking ? { blocking: options.blocking } : {},
    );
  }

  private async allTrackIds(signal: AbortSignal): Promise<string[]> {
    const ids: string[] = [];
    let total = Infinity;
    while (ids.length < total) {
      const page = await this.listTracks(ids.length, 50, signal);
      total = page.total;
      if (page.tracks.length === 0) break;
      ids.push(...page.tracks.map((track) => track.id));
    }
    return ids;
  }

  private hello(signal: AbortSignal) {
    return this.bridge.request('hello', {}, helloSchema, signal);
  }

  private overview(signal: AbortSignal) {
    return this.bridge.request('overview', {}, overviewSchema, signal);
  }
}

/** Changes that keep Live's main thread busy for seconds, named for the person. */
function blockingLabel(change: ChangeRequest): string | undefined {
  if (change.kind !== 'load_device') return undefined;
  return change.role === 'instrument' ? 'loading an instrument' : 'adding a device';
}
