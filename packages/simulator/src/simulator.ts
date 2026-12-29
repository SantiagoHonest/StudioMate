import {
  EDITION_LIMITS,
  SCRIPT_04_CHANGES,
  SCRIPT_05_CHANGES,
  StudioMateError,
  type AbletonAdapter,
  type AdapterCapabilities,
  type BrowserCategory,
  type BrowserPage,
  type BrowserQuery,
  type ArrangementClip,
  type ChangeRequest,
  type ChangeResult,
  type ClipSummary,
  type Edition,
  type LibrarySearch,
  type LiveSetSummary,
  type MidiNote,
  type NewMidiClip,
  type NotePage,
  type ParameterPage,
  type PerformanceReading,
  type SessionSettings,
  type TrackDetails,
  type TrackRouting,
  type TrackPage,
  type TrackSummary,
  type TransportState,
} from '@studiomate/contracts';
import {
  formatDb,
  formatPan,
  formatParameter,
  libraryChildren,
  libraryItem,
  searchLibrary,
  type SimDevice,
} from './library.js';
import { SimLiveSettings } from './live-settings.js';

export interface SimulatorOptions {
  edition?: Edition;
  sceneCount?: number;
}

interface SimClip {
  slotIndex: number;
  name: string;
  lengthBeats: number;
  isMidi: boolean;
  notes: MidiNote[];
  loopStart: number;
  loopEnd: number;
}

interface SimTrack {
  id: string;
  name: string;
  type: 'midi' | 'audio';
  color: string;
  mute: boolean;
  solo: boolean;
  arm: boolean;
  volumeDb: number;
  pan: number;
  sendsDb: number[];
  clips: SimClip[];
  devices: SimDevice[];
  /** The Arrangement, for imports (simulated: an audio file is never read). */
  arrangement: ArrangementClip[];
}

const RETURNS = ['A-Reverb', 'B-Delay'];
/** Every change kind: the simulator stands for the newest Remote Script. */
const CHANGE_KINDS: ChangeRequest['kind'][] = [
  'set_tempo',
  'create_track',
  'create_midi_clip',
  'transport',
  'fire_clip',
  'fire_scene',
  'set_song_loop',
  'rename_track',
  'set_track_color',
  'set_track_switch',
  'set_track_level',
  'set_track_pan',
  'select_track',
  'create_scene',
  'duplicate_scene',
  'duplicate_clip',
  'add_notes',
  'write_clip_copy',
  'set_clip_loop',
  'load_device',
  'set_device_parameter',
  ...SCRIPT_04_CHANGES,
  ...SCRIPT_05_CHANGES,
];
const DEFAULT_COLOR = '#ff9447';
/** Changes that need the transport stopped, as in the Remote Script. */
const NEEDS_STOPPED = new Set<ChangeRequest['kind']>([
  'set_time_signature',
  'add_locator',
  'set_tempo',
  'create_track',
  'create_scene',
  'duplicate_scene',
  'load_device',
  'import_midi_clip',
  'import_audio_clip',
]);

/**
 * In-memory stand-in for Ableton Live. It models only what StudioMate needs and
 * says nothing about how real Live behaves.
 */
export class SimulatedAbletonAdapter implements AbletonAdapter {
  readonly info = { kind: 'simulator', name: 'StudioMate simulator' } as const;

  private readonly edition: Edition;
  private tempo = 120;
  private playing = false;
  private songTime = 0;
  private loop = { enabled: false, startBeats: 0, lengthBeats: 16 };
  private readonly scenes: string[];
  private readonly applied = new Map<string, ChangeResult>();
  /** Changes per Live session, like the Remote Script's session id. */
  private readonly sessionId = `simulator-${Math.random().toString(36).slice(2)}`;
  private nextTrackNumber = 1;
  private readonly tracks: SimTrack[] = [];
  private selected: string | null = null;
  private connected = true;
  private dropAfterNextWrite = false;
  private readonly live = new SimLiveSettings();

  constructor({ edition = 'lite', sceneCount = 8 }: SimulatorOptions = {}) {
    this.edition = edition;
    const scenes = Math.min(sceneCount, EDITION_LIMITS[edition].maxScenes ?? sceneCount);
    this.scenes = Array.from({ length: scenes }, () => '');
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
      changes: [...CHANGE_KINDS],
    });
  }

  // --- Remote Script 0.4 reads ---

  getSessionSettings(): Promise<SessionSettings> {
    return this.whenConnected(() => this.live.settings(this.playing));
  }

  getPerformanceReading(): Promise<PerformanceReading> {
    // The simulator has no audio engine: no CPU and silent meters, never invented numbers.
    return this.whenConnected(() => ({
      liveCpu: { average: null, peak: null },
      tracks: this.tracks.map((track) => ({
        id: track.id,
        left: 0,
        right: 0,
        playingSlot: null,
        firedSlot: null,
      })),
      master: { left: 0, right: 0 },
    }));
  }

  getTrackRouting(trackId: string): Promise<TrackRouting> {
    return this.whenConnected(() => {
      const track = this.findTrack(trackId);
      return {
        input: track.type === 'midi' ? 'All Ins' : 'Ext. In',
        inputChannel: track.type === 'midi' ? 'All Channels' : '1',
        output: 'Main',
        monitoring: this.live.monitoringOf(track.id),
        canBeArmed: true,
        arm: track.arm,
      };
    });
  }

  identity(): Promise<string> {
    return this.whenConnected(() => this.sessionId);
  }

  getLiveSet(): Promise<LiveSetSummary> {
    return this.whenConnected(() => ({
      trackCount: this.tracks.length,
      sceneCount: this.scenes.length,
      returnTrackCount: RETURNS.length,
      sceneNames: [...this.scenes],
      returnTracks: RETURNS.map((name, index) => ({ id: `return-${index}`, name })),
      masterTrack: { id: 'master', name: 'Main' },
    }));
  }

  getTransport(): Promise<TransportState> {
    return this.whenConnected(() => this.transport());
  }

  listTracks(offset: number, limit: number): Promise<TrackPage> {
    return this.whenConnected(() => ({
      tracks: this.tracks.slice(offset, offset + limit).map((track) => this.summary(track)),
      total: this.tracks.length,
    }));
  }

  getTrack(trackId: string): Promise<TrackDetails> {
    return this.whenConnected(() => {
      const track = this.findTrack(trackId);
      return {
        ...this.summary(track),
        clips: track.clips.map(clipSummary),
        devices: track.devices.map(({ parameters: _parameters, ...device }, index) => ({
          ...structuredClone(device),
          index,
        })),
        mixer: {
          volume: formatDb(track.volumeDb),
          pan: formatPan(track.pan),
          sends: track.sendsDb.map((db, index) => ({
            index,
            name: RETURNS[index] ?? '',
            display: formatDb(db),
          })),
        },
      };
    });
  }

  getDeviceParameters(
    trackId: string,
    deviceIndex: number,
    offset: number,
    limit: number,
  ): Promise<ParameterPage> {
    return this.whenConnected(() => {
      const device = this.findDevice(trackId, deviceIndex);
      return {
        total: device.parameters.length,
        parameters: device.parameters.slice(offset, offset + limit).map((parameter, index) => ({
          index: offset + index,
          name: parameter.name,
          value: parameter.value,
          min: parameter.min,
          max: parameter.max,
          display: formatParameter(parameter),
          isQuantized: Boolean(parameter.items),
          items: parameter.items ? [...parameter.items] : undefined,
        })),
      };
    });
  }

  getClipNotes(
    trackId: string,
    slotIndex: number,
    offset: number,
    limit: number,
  ): Promise<NotePage> {
    return this.whenConnected(() => {
      const clip = this.findClip(trackId, slotIndex);
      const notes = [...clip.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      return { total: notes.length, notes: structuredClone(notes.slice(offset, offset + limit)) };
    });
  }

  browseLibrary({ category, path, offset, limit }: BrowserQuery): Promise<BrowserPage> {
    return this.whenConnected(() => {
      const children = libraryChildren(category, path);
      if (!children) throw new StudioMateError('NOT_FOUND', 'Browser folder not found');
      return {
        total: children.length,
        items: children.slice(offset, offset + limit).map((node, index) => ({
          index: offset + index,
          name: node.name,
          isFolder: Boolean(node.children),
          isLoadable: Boolean(node.device),
          isDevice: Boolean(node.device),
        })),
      };
    });
  }

  searchLibrary(category: BrowserCategory, query: string, limit: number): Promise<LibrarySearch> {
    return this.whenConnected(() => ({
      truncated: false,
      matches: searchLibrary(category, query, limit).map(({ path, node }) => ({
        category,
        path,
        name: node.name,
        isLoadable: Boolean(node.device),
        isDevice: Boolean(node.device),
      })),
    }));
  }

  selectedTrackId(): Promise<string | null> {
    return this.whenConnected(() => this.selected);
  }

  /** Like the Remote Script: remembers applied ids so an uncertain outcome can be checked. */
  wasApplied(requestId: string): Promise<boolean> {
    return Promise.resolve(this.applied.has(requestId));
  }

  // --- Writes ---

  async applyChange(
    change: ChangeRequest,
    _signal?: AbortSignal,
    requestId?: string,
  ): Promise<ChangeResult> {
    const previous = requestId ? this.applied.get(requestId) : undefined;
    if (previous) return { ...previous, replayed: true };
    const result = await this.whenConnected(() => {
      if (this.playing && NEEDS_STOPPED.has(change.kind)) {
        throw new StudioMateError('CONFLICT', 'Stop the transport first');
      }
      return this.apply(change);
    });
    if (requestId) this.applied.set(requestId, result);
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

  /** Shortcuts kept for tests and scripts. */
  async createMidiTrack(name: string | undefined, signal?: AbortSignal, requestId?: string) {
    const { trackId } = await this.applyChange(
      { kind: 'create_track', trackType: 'midi', name },
      signal,
      requestId,
    );
    return this.summary(this.findTrack(String(trackId)));
  }

  async createMidiClip(
    clip: NewMidiClip,
    signal?: AbortSignal,
    requestId?: string,
  ): Promise<ClipSummary> {
    await this.applyChange({ kind: 'create_midi_clip', ...clip }, signal, requestId);
    return clipSummary(this.findClip(clip.trackId, clip.slotIndex));
  }

  async setTempo(tempo: number, signal?: AbortSignal, requestId?: string) {
    await this.applyChange({ kind: 'set_tempo', tempo }, signal, requestId);
    return this.transport();
  }

  // --- Internals ---

  /** One branch per change kind, mirroring changes.py in the Remote Script. */
  private apply(change: ChangeRequest): ChangeResult {
    switch (change.kind) {
      case 'set_tempo':
        this.tempo = change.tempo;
        return { tempo: this.tempo };
      case 'transport':
        this.playing = change.action === 'play';
        if (!this.playing) this.songTime = 0;
        return { isPlaying: this.playing };
      case 'fire_clip':
        this.findClip(change.trackId, change.slotIndex);
        this.playing = true;
        return { fired: true };
      case 'fire_scene':
        this.sceneAt(change.sceneIndex);
        this.playing = true;
        return { fired: true };
      case 'set_song_loop':
        this.loop = {
          enabled: change.enabled,
          startBeats: change.startBeats,
          lengthBeats: change.lengthBeats,
        };
        return { ...this.loop };
      case 'create_track':
        return this.createTrack(change.trackType, change.name);
      case 'rename_track':
        this.findTrack(change.trackId).name = change.name;
        return { name: change.name };
      case 'set_track_color':
        this.findTrack(change.trackId).color = change.color;
        return { color: change.color };
      case 'set_track_switch':
        this.findTrack(change.trackId)[change.property] = change.value;
        return { [change.property]: change.value };
      case 'set_track_level':
        return this.setLevel(change);
      case 'set_track_pan':
        this.findTrack(change.trackId).pan = change.pan;
        return { pan: change.pan };
      case 'select_track':
        this.selected = this.findTrack(change.trackId).id;
        return { selectedTrackId: this.selected };
      case 'create_scene':
        this.assertSceneRoom();
        this.scenes.push(change.name ?? '');
        return { sceneIndex: this.scenes.length - 1 };
      case 'duplicate_scene':
        return this.duplicateScene(change.sceneIndex);
      case 'create_midi_clip':
        return this.createClip(change);
      case 'duplicate_clip':
        return this.copyClip(change, (source) => structuredClone(source.notes), undefined);
      case 'write_clip_copy':
        return this.copyClip(
          change,
          () => structuredClone(change.notes),
          change.name,
          change.sourceNoteCount,
        );
      case 'add_notes':
        return this.addNotes(change.trackId, change.slotIndex, change.notes);
      case 'set_clip_loop': {
        const clip = this.findClip(change.trackId, change.slotIndex);
        clip.loopStart = change.startBeats;
        clip.loopEnd = change.endBeats;
        return { loopStart: clip.loopStart, loopEnd: clip.loopEnd };
      }
      case 'load_device':
        return this.loadDevice(change);
      case 'set_device_parameter':
        return this.setParameter(change);
      case 'set_time_signature':
      case 'set_quantization':
      case 'set_metronome':
      case 'add_locator':
        return this.live.apply(change);
      case 'set_track_monitoring':
        this.findTrack(change.trackId);
        return this.live.apply(change);
      case 'rename_scene':
        this.sceneAt(change.sceneIndex);
        this.scenes[change.sceneIndex] = change.name;
        return { name: change.name };
      case 'stop_track_clips':
        this.findTrack(change.trackId);
        return { stopped: true };
      case 'stop_all':
        this.playing = false;
        return { stopped: true };
      case 'capture_midi':
        throw new StudioMateError('CONFLICT', 'Live has nothing to capture');
      case 'import_midi_clip':
      case 'import_audio_clip':
        return this.importClip(change);
    }
  }

  getArrangementClips(trackId: string): Promise<ArrangementClip[]> {
    return this.whenConnected(() =>
      this.findTrack(trackId).arrangement.map((clip) => ({ ...clip })),
    );
  }

  /** As the Remote Script: refuses a busy range or the wrong track type, never covers a clip. */
  private importClip(
    change: Extract<ChangeRequest, { kind: 'import_midi_clip' | 'import_audio_clip' }>,
  ): ChangeResult {
    const track = this.findTrack(change.trackId);
    const isAudio = change.kind === 'import_audio_clip';
    if (track.type !== (isAudio ? 'audio' : 'midi')) {
      throw new StudioMateError(
        'CONFLICT',
        isAudio ? 'Audio files go on an audio track' : 'MIDI parts go on a MIDI track',
      );
    }
    const start = change.startBeats;
    const end = start + change.lengthBeats;
    if (
      track.arrangement.some((clip) => clip.startBeats < end - 1e-6 && clip.endBeats > start + 1e-6)
    ) {
      throw new StudioMateError(
        'CONFLICT',
        'That track already has a clip there in the Arrangement',
      );
    }
    track.arrangement.push({
      name: change.name ?? (isAudio ? change.file : 'MIDI'),
      startBeats: start,
      endBeats: end,
      isAudio,
      noteCount: isAudio ? null : change.notes.length,
      warping: isAudio ? false : null,
    });
    track.arrangement.sort((a, b) => a.startBeats - b.startBeats);
    return { trackId: track.id, startBeats: start };
  }

  private createTrack(type: 'midi' | 'audio', name: string | undefined): ChangeResult {
    const { maxTracks } = EDITION_LIMITS[this.edition];
    if (maxTracks !== null && this.tracks.length >= maxTracks) {
      throw new StudioMateError(
        'LIMIT_EXCEEDED',
        `Live ${this.edition} allows ${maxTracks} audio/MIDI tracks`,
      );
    }
    const fallback = `${this.tracks.length + 1}-${type === 'midi' ? 'MIDI' : 'Audio'}`;
    return { trackId: this.addTrack(type, name ?? fallback).id };
  }

  private createClip({ trackId, slotIndex, lengthBeats, name }: NewMidiClip): ChangeResult {
    const track = this.findTrack(trackId);
    if (track.type !== 'midi') {
      throw new StudioMateError('CONFLICT', 'MIDI clips can only be created on MIDI tracks');
    }
    this.assertEmptySlot(track, slotIndex);
    track.clips.push({
      slotIndex,
      lengthBeats,
      name: name ?? '',
      isMidi: true,
      notes: [],
      loopStart: 0,
      loopEnd: lengthBeats,
    });
    return { slotIndex };
  }

  private copyClip(
    change: { trackId: string; slotIndex: number; targetTrackId: string; targetSlotIndex: number },
    notesOf: (source: SimClip) => MidiNote[],
    name: string | undefined,
    sourceNoteCount?: number,
  ): ChangeResult {
    const source = this.findClip(change.trackId, change.slotIndex);
    if (sourceNoteCount !== undefined && source.notes.length !== sourceNoteCount) {
      throw new StudioMateError('CONFLICT', 'The original clip changed');
    }
    const target = this.findTrack(change.targetTrackId);
    if (target.type !== this.findTrack(change.trackId).type) {
      throw new StudioMateError('CONFLICT', 'The copy needs a track of the same type');
    }
    this.assertEmptySlot(target, change.targetSlotIndex);
    target.clips.push({
      ...structuredClone(source),
      slotIndex: change.targetSlotIndex,
      name: name ?? source.name,
      notes: notesOf(source),
    });
    return { slotIndex: change.targetSlotIndex };
  }

  private addNotes(trackId: string, slotIndex: number, notes: MidiNote[]): ChangeResult {
    const clip = this.findClip(trackId, slotIndex);
    if (!clip.isMidi) throw new StudioMateError('CONFLICT', 'That clip is not a MIDI clip');
    if (clip.notes.length > 0) throw new StudioMateError('CONFLICT', 'That clip already has notes');
    clip.notes = structuredClone(notes);
    return { noteCount: notes.length };
  }

  private loadDevice(change: Extract<ChangeRequest, { kind: 'load_device' }>): ChangeResult {
    const track = this.findTrack(change.trackId);
    const item = libraryItem(change.category as BrowserCategory, change.path);
    if (!item?.device || item.name !== change.itemName) {
      throw new StudioMateError('CONFLICT', 'The library item changed');
    }
    const device = item.device();
    if (change.role === 'instrument') {
      if (track.type !== 'midi' || device.type !== 'instrument') {
        throw new StudioMateError('CONFLICT', 'Instruments go on MIDI tracks');
      }
      if (track.devices.some((existing) => existing.type === 'instrument')) {
        throw new StudioMateError('CONFLICT', 'The track already has an instrument');
      }
      track.devices.unshift(device);
    } else {
      if (device.type === 'instrument')
        throw new StudioMateError('CONFLICT', 'That is not an effect');
      track.devices.push(device);
    }
    return { deviceCount: track.devices.length };
  }

  private setParameter(
    change: Extract<ChangeRequest, { kind: 'set_device_parameter' }>,
  ): ChangeResult {
    const parameter = this.findDevice(change.trackId, change.deviceIndex).parameters[
      change.parameterIndex
    ];
    if (!parameter || parameter.name !== change.parameterName) {
      throw new StudioMateError('CONFLICT', 'The parameter changed');
    }
    if (change.value < parameter.min || change.value > parameter.max) {
      throw new StudioMateError('INVALID_ARGUMENTS', 'Value out of range');
    }
    parameter.value = parameter.items ? Math.round(change.value) : change.value;
    return { display: formatParameter(parameter) };
  }

  private setLevel(change: Extract<ChangeRequest, { kind: 'set_track_level' }>): ChangeResult {
    const track = this.findTrack(change.trackId);
    if (change.property === 'volume') {
      track.volumeDb = change.db;
      return { volume: formatDb(change.db) };
    }
    const index = change.sendIndex ?? 0;
    if (index >= track.sendsDb.length)
      throw new StudioMateError('NOT_FOUND', 'That send does not exist');
    track.sendsDb[index] = change.db;
    return { send: formatDb(change.db) };
  }

  private duplicateScene(sceneIndex: number): ChangeResult {
    this.sceneAt(sceneIndex);
    this.assertSceneRoom();
    this.scenes.splice(sceneIndex + 1, 0, this.scenes[sceneIndex] ?? '');
    for (const track of this.tracks) {
      for (const clip of track.clips) if (clip.slotIndex > sceneIndex) clip.slotIndex++;
      const original = track.clips.find((clip) => clip.slotIndex === sceneIndex);
      if (original) track.clips.push({ ...structuredClone(original), slotIndex: sceneIndex + 1 });
    }
    return { sceneIndex: sceneIndex + 1 };
  }

  private assertSceneRoom(): void {
    const { maxScenes } = EDITION_LIMITS[this.edition];
    if (maxScenes !== null && this.scenes.length >= maxScenes) {
      throw new StudioMateError(
        'LIMIT_EXCEEDED',
        `Live ${this.edition} allows ${maxScenes} scenes`,
      );
    }
  }

  private assertEmptySlot(track: SimTrack, slotIndex: number): void {
    if (slotIndex >= this.scenes.length) {
      throw new StudioMateError('NOT_FOUND', `The set has ${this.scenes.length} scenes`);
    }
    if (track.clips.some((clip) => clip.slotIndex === slotIndex)) {
      throw new StudioMateError('CONFLICT', 'That clip slot is not empty');
    }
  }

  private sceneAt(sceneIndex: number): string {
    const scene = this.scenes[sceneIndex];
    if (scene === undefined) throw new StudioMateError('NOT_FOUND', 'Scene not found');
    return scene;
  }

  private whenConnected<T>(action: () => T): Promise<T> {
    return new Promise((resolve) => {
      if (!this.connected) {
        throw new StudioMateError('DISCONNECTED', 'Ableton adapter is not connected');
      }
      resolve(action());
    });
  }

  private transport(): TransportState {
    return {
      isPlaying: this.playing,
      isRecording: false,
      tempo: this.tempo,
      timeSignature: { ...this.live.timeSignature },
      songTimeBeats: this.songTime,
      loop: { ...this.loop },
    };
  }

  private summary(track: SimTrack): TrackSummary {
    return {
      id: track.id,
      index: this.tracks.indexOf(track),
      name: track.name,
      type: track.type,
      instruments: track.devices.filter((d) => d.type === 'instrument').map((d) => d.name),
      color: track.color,
      mute: track.mute,
      solo: track.solo,
      arm: track.arm,
    };
  }

  private addTrack(type: 'midi' | 'audio', name: string): SimTrack {
    const track: SimTrack = {
      id: `track-${this.nextTrackNumber++}`,
      name,
      type,
      color: DEFAULT_COLOR,
      mute: false,
      solo: false,
      arm: false,
      volumeDb: 0,
      pan: 0,
      sendsDb: RETURNS.map(() => -70),
      clips: [],
      devices: [],
      arrangement: [],
    };
    this.tracks.push(track);
    return track;
  }

  private findTrack(trackId: string): SimTrack {
    const track = this.tracks.find((candidate) => candidate.id === trackId);
    if (!track) throw new StudioMateError('NOT_FOUND', 'Track not found');
    return track;
  }

  private findClip(trackId: string, slotIndex: number): SimClip {
    const clip = this.findTrack(trackId).clips.find(
      (candidate) => candidate.slotIndex === slotIndex,
    );
    if (!clip) throw new StudioMateError('NOT_FOUND', 'There is no clip in that slot');
    return clip;
  }

  private findDevice(trackId: string, deviceIndex: number): SimDevice {
    const device = this.findTrack(trackId).devices[deviceIndex];
    if (!device) throw new StudioMateError('NOT_FOUND', 'Device not found');
    return device;
  }
}

function clipSummary({ slotIndex, name, lengthBeats, isMidi }: SimClip): ClipSummary {
  return { slotIndex, name, lengthBeats, isMidi, isPlaying: false };
}
