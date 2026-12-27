import { createHmac, randomBytes } from 'node:crypto';
import {
  EDITION_LIMITS,
  EDITIONS,
  StudioMateError,
  UNKNOWN_LIMITS,
  type AbletonAdapter,
  type AdapterCapabilities,
  type BrowserPage,
  type BrowserQuery,
  type NotePage,
  type ClipSummary,
  type LiveSetSummary,
  type NewMidiClip,
  type ParameterPage,
  type TrackDetails,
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
  clipChangeSchema,
  helloSchema,
  lockSchema,
  notePageSchema,
  overviewSchema,
  pairBeginSchema,
  pairFinishSchema,
  parameterPageSchema,
  probeSchema,
  tempoChangeSchema,
  trackChangeSchema,
  trackPageSchema,
  trackSchema,
} from './schemas.js';

/** A signed change is only accepted by Live for this long. */
const CHANGE_LIFETIME_SECONDS = 30;

interface Pairing {
  key: Buffer;
  keyId: string;
  sessionId: string;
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
    const { liveVersion, variant, sessionId, writes, keyId } = await this.hello(signal);
    const edition = EDITIONS.find((name) => name === variant?.toLowerCase()) ?? 'unknown';
    return {
      // A restart of Live or of the script forgets the key on Live's side.
      canWrite:
        writes === true && this.pairing?.sessionId === sessionId && this.pairing.keyId === keyId,
      connected: true,
      edition,
      liveVersion,
      limits: edition === 'unknown' ? UNKNOWN_LIMITS : EDITION_LIMITS[edition],
    };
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
    const { isPlaying, isRecording, tempo, numerator, denominator } = await this.overview(signal);
    return {
      isPlaying,
      isRecording: isRecording ?? null,
      tempo,
      timeSignature: { numerator, denominator },
    };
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

  async setTempo(tempo: number, signal: AbortSignal, requestId: string): Promise<TransportState> {
    const { tempo: expectedTempo } = await this.overview(signal);
    const args = { tempo, expectedTempo };
    await this.signed('set_tempo', args, requestId, tempoChangeSchema, signal);
    return this.getTransport(signal); // read back what Live actually holds
  }

  async createMidiTrack(
    name: string | undefined,
    signal: AbortSignal,
    requestId: string,
  ): Promise<TrackSummary> {
    const expectedTrackIds = await this.allTrackIds(signal);
    const args = { expectedTrackIds, name: name ?? null };
    const { trackId } = await this.signed(
      'create_midi_track',
      args,
      requestId,
      trackChangeSchema,
      signal,
    );
    const { id, index, name: created, type, instruments } = await this.getTrack(trackId, signal);
    return { id, index, name: created, type, instruments };
  }

  async createMidiClip(
    { trackId, slotIndex, lengthBeats, name }: NewMidiClip,
    signal: AbortSignal,
    requestId: string,
  ): Promise<ClipSummary> {
    const args = { trackId, slotIndex, lengthBeats, name: name ?? null };
    await this.signed('create_midi_clip', args, requestId, clipChangeSchema, signal);
    const clip = (await this.getTrack(trackId, signal)).clips.find(
      (candidate) => candidate.slotIndex === slotIndex,
    );
    if (!clip)
      throw new StudioMateError('OUTCOME_UNKNOWN', 'The clip was not found after creating it');
    return clip;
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
  ): Promise<z.output<S>> {
    if (!this.pairing) {
      throw new StudioMateError('PERMISSION_DENIED', 'StudioMate Desktop is not paired with Live');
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
    return this.bridge.request('write', { payload, mac }, schema, signal);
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
