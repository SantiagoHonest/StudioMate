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
  type ParameterPage,
  type TrackDetails,
  type TrackPage,
  type TrackSummary,
  type TransportState,
} from '@studiomate/contracts';
import { BridgeClient } from './bridge-client.js';
import { stateDir } from './paths.js';
import {
  browserPageSchema,
  helloSchema,
  notePageSchema,
  overviewSchema,
  parameterPageSchema,
  probeSchema,
  trackPageSchema,
  trackSchema,
} from './schemas.js';

const readOnly = (): Promise<never> =>
  Promise.reject(
    new StudioMateError('UNSUPPORTED', 'Writing to Ableton Live is not implemented yet'),
  );

/** Real Ableton Live through the StudioMateProbe Remote Script. Read-only. */
export class AbletonLiveAdapter implements AbletonAdapter {
  readonly info = { kind: 'live', name: 'Ableton Live (StudioMateProbe)' } as const;

  private readonly bridge: BridgeClient;

  constructor(directory: string = stateDir()) {
    this.bridge = new BridgeClient(directory);
  }

  async getCapabilities(signal: AbortSignal): Promise<AdapterCapabilities> {
    const { liveVersion, variant } = await this.bridge.request('hello', {}, helloSchema, signal);
    const edition = EDITIONS.find((name) => name === variant?.toLowerCase()) ?? 'unknown';
    return {
      connected: true,
      edition,
      liveVersion,
      limits: edition === 'unknown' ? UNKNOWN_LIMITS : EDITION_LIMITS[edition],
    };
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
    const { isPlaying, tempo, numerator, denominator } = await this.overview(signal);
    return { isPlaying, tempo, timeSignature: { numerator, denominator } };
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

  createMidiTrack(): Promise<TrackSummary> {
    return readOnly();
  }

  createMidiClip(): Promise<ClipSummary> {
    return readOnly();
  }

  setTempo(): Promise<TransportState> {
    return readOnly();
  }

  close(): void {
    this.bridge.close();
  }

  private overview(signal: AbortSignal) {
    return this.bridge.request('overview', {}, overviewSchema, signal);
  }
}
