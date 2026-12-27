import {
  EDITION_LIMITS,
  StudioMateError,
  type AbletonAdapter,
  type AdapterCapabilities,
  type BrowserPage,
  type NotePage,
  type ClipSummary,
  type Edition,
  type LiveSetSummary,
  type ParameterPage,
  type NewMidiClip,
  type TrackDetails,
  type TrackPage,
  type TrackSummary,
  type TransportState,
} from '@studiomate/contracts';

export interface SimulatorOptions {
  edition?: Edition;
  sceneCount?: number;
}

/**
 * In-memory stand-in for Ableton Live. It models only what StudioMate needs and
 * says nothing about how real Live behaves.
 */
export class SimulatedAbletonAdapter implements AbletonAdapter {
  readonly info = { kind: 'simulator', name: 'StudioMate simulator' } as const;

  private readonly edition: Edition;
  private readonly sceneCount: number;
  private tempo = 120;
  private playing = false;
  private readonly applied = new Set<string>();
  /** Changes per Live session, like the Remote Script's session id. */
  private readonly sessionId = `simulator-${Math.random().toString(36).slice(2)}`;
  private nextTrackNumber = 1;
  private readonly tracks: TrackDetails[] = [];
  private connected = true;
  private dropAfterNextWrite = false;

  constructor({ edition = 'lite', sceneCount = 8 }: SimulatorOptions = {}) {
    this.edition = edition;
    this.sceneCount = Math.min(sceneCount, EDITION_LIMITS[edition].maxScenes ?? sceneCount);
    this.addTrack('midi', '1-MIDI');
    this.addTrack('audio', '2-Audio');
  }

  // --- Fault injection for tests ---

  disconnect(): void {
    this.connected = false;
  }

  reconnect(): void {
    this.connected = true;
  }

  /** Stands for the user pressing Play or Stop. */
  setPlaying(playing: boolean): void {
    this.playing = playing;
  }

  /** The next write is applied but its confirmation is lost. */
  loseNextWriteConfirmation(): void {
    this.dropAfterNextWrite = true;
  }

  // --- Reads ---

  getCapabilities(): Promise<AdapterCapabilities> {
    return Promise.resolve({
      canWrite: this.connected,
      connected: this.connected,
      edition: this.edition,
      liveVersion: null,
      limits: { ...EDITION_LIMITS[this.edition] },
    });
  }

  getLiveSet(): Promise<LiveSetSummary> {
    return this.whenConnected(() => ({
      trackCount: this.tracks.length,
      sceneCount: this.sceneCount,
      returnTrackCount: 0,
      sceneNames: Array.from({ length: this.sceneCount }, () => ''),
      returnTracks: [],
      masterTrack: null,
    }));
  }

  getTransport(): Promise<TransportState> {
    return this.whenConnected(() => this.transport());
  }

  listTracks(offset: number, limit: number): Promise<TrackPage> {
    return this.whenConnected(() => ({
      tracks: this.tracks.slice(offset, offset + limit).map(toSummary),
      total: this.tracks.length,
    }));
  }

  getTrack(trackId: string): Promise<TrackDetails> {
    return this.whenConnected(() => structuredClone(this.findTrack(trackId)));
  }

  getDeviceParameters(trackId: string): Promise<ParameterPage> {
    return this.whenConnected(() => {
      this.findTrack(trackId); // the simulator has no devices
      throw new StudioMateError('NOT_FOUND', 'Device not found');
    });
  }

  getClipNotes(trackId: string, slotIndex: number): Promise<NotePage> {
    return this.whenConnected(() => {
      if (!this.findTrack(trackId).clips.some((clip) => clip.slotIndex === slotIndex)) {
        throw new StudioMateError('NOT_FOUND', 'There is no clip in that slot');
      }
      return { total: 0, notes: [] }; // the simulator only creates empty clips
    });
  }

  browseLibrary(): Promise<BrowserPage> {
    return Promise.reject(
      new StudioMateError('UNSUPPORTED', 'The simulator has no instrument library'),
    );
  }

  // --- Writes ---

  createMidiTrack(
    name: string | undefined,
    _signal?: AbortSignal,
    requestId?: string,
  ): Promise<TrackSummary> {
    return this.applyWrite(requestId, () => {
      const { maxTracks } = EDITION_LIMITS[this.edition];
      if (maxTracks !== null && this.tracks.length >= maxTracks) {
        throw new StudioMateError(
          'LIMIT_EXCEEDED',
          `Live ${this.edition} allows ${maxTracks} audio/MIDI tracks`,
        );
      }
      return toSummary(this.addTrack('midi', name ?? `${this.tracks.length + 1}-MIDI`));
    });
  }

  createMidiClip(
    { trackId, slotIndex, lengthBeats, name }: NewMidiClip,
    _signal?: AbortSignal,
    requestId?: string,
  ): Promise<ClipSummary> {
    return this.applyWrite(requestId, () => {
      const track = this.findTrack(trackId);
      if (track.type !== 'midi') {
        throw new StudioMateError('CONFLICT', 'MIDI clips can only be created on MIDI tracks');
      }
      if (slotIndex >= this.sceneCount) {
        throw new StudioMateError('NOT_FOUND', `The set has ${this.sceneCount} scenes`);
      }
      if (track.clips.some((clip) => clip.slotIndex === slotIndex)) {
        throw new StudioMateError('CONFLICT', 'That clip slot is not empty');
      }
      const clip = { slotIndex, lengthBeats, name: name ?? '' };
      track.clips.push(clip);
      return { ...clip };
    });
  }

  identity(): Promise<string> {
    return this.whenConnected(() => this.sessionId);
  }

  setTempo(tempo: number, _signal?: AbortSignal, requestId?: string): Promise<TransportState> {
    return this.applyWrite(requestId, () => {
      if (this.playing) {
        throw new StudioMateError('CONFLICT', 'Stop the transport before changing the tempo');
      }
      this.tempo = tempo;
      return this.transport();
    });
  }

  // --- Internals ---

  private whenConnected<T>(action: () => T): Promise<T> {
    return new Promise((resolve) => {
      if (!this.connected) {
        throw new StudioMateError('DISCONNECTED', 'Ableton adapter is not connected');
      }
      resolve(action());
    });
  }

  /** Like the Remote Script: remembers applied ids so an uncertain outcome can be checked. */
  wasApplied(requestId: string): Promise<boolean> {
    return Promise.resolve(this.applied.has(requestId));
  }

  private async applyWrite<T>(requestId: string | undefined, action: () => T): Promise<T> {
    const result = await this.whenConnected(action);
    if (requestId) this.applied.add(requestId);
    if (this.dropAfterNextWrite) {
      this.dropAfterNextWrite = false;
      this.connected = false;
      throw new StudioMateError(
        'OUTCOME_UNKNOWN',
        'Connection lost; check the set before retrying with a new requestId',
      );
    }
    return result;
  }

  private transport(): TransportState {
    return {
      isPlaying: this.playing,
      isRecording: false,
      tempo: this.tempo,
      timeSignature: { numerator: 4, denominator: 4 },
    };
  }

  private addTrack(type: TrackSummary['type'], name: string): TrackDetails {
    const track = {
      id: `track-${this.nextTrackNumber++}`,
      index: this.tracks.length,
      name,
      type,
      instruments: [],
      clips: [],
      devices: [],
    };
    this.tracks.push(track);
    return track;
  }

  private findTrack(trackId: string): TrackDetails {
    const track = this.tracks.find((candidate) => candidate.id === trackId);
    if (!track) throw new StudioMateError('NOT_FOUND', 'Track not found');
    return track;
  }
}

function toSummary({ id, index, name, type, instruments }: TrackDetails): TrackSummary {
  return { id, index, name, type, instruments: [...instruments] };
}
