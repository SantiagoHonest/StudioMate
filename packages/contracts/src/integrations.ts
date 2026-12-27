/**
 * PRELIMINARY contracts for optional integrations (SynthMate, MusicLens).
 * Nothing implements them yet and they assume nothing about those projects' internals.
 * See docs/architecture/INTEGRATION_CONTRACTS.md.
 */

export const INTEGRATION_CONTRACT_VERSION = '0.1-draft';

/** Musical position in quarter-note beats from the start of the session. */
export interface MusicalPosition {
  beats: number;
}

export interface TransportSnapshot {
  isPlaying: boolean;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
  position: MusicalPosition;
}

export interface MidiNoteEvent {
  pitch: number;
  velocity: number;
  start: MusicalPosition;
  durationBeats: number;
  channel: number;
}

/** Performed (original) and machine-made (generated) notes are never mixed implicitly. */
export type MidiEventOrigin = 'original' | 'generated';

export interface MidiEventSequence {
  origin: MidiEventOrigin;
  notes: MidiNoteEvent[];
}

/** Opaque to StudioMate: only the instrument that produced it can interpret `data`. */
export interface SerializedInstrumentState {
  instrumentId: string;
  format: string;
  data: string;
}

export interface AutomationLane {
  parameterId: string;
  points: { position: MusicalPosition; value: number }[];
}

/** A reference to user-chosen audio; contracts never carry raw audio or arbitrary paths. */
export interface RenderedAudioRef {
  assetId: string;
  sampleRate: number;
  channels: number;
  durationSeconds: number;
}

export interface MusicalLayer {
  id: string;
  name: string;
  sequences: MidiEventSequence[];
  instrumentState?: SerializedInstrumentState;
  automations: AutomationLane[];
  audio?: RenderedAudioRef;
}

export interface SessionState {
  contractVersion: typeof INTEGRATION_CONTRACT_VERSION;
  transport: TransportSnapshot;
  layers: MusicalLayer[];
}

export interface Scene {
  name: string;
  layerIds: string[];
}

export interface SessionSource {
  readSession(signal: AbortSignal): Promise<SessionState>;
}

export interface SceneTarget {
  transferScene(scene: Scene, layers: MusicalLayer[], signal: AbortSignal): Promise<void>;
}

export interface LayerExporter {
  exportLayers(layerIds: string[], signal: AbortSignal): Promise<RenderedAudioRef[]>;
}

export interface AudioAnalyzer {
  analyze(audio: RenderedAudioRef, signal: AbortSignal): Promise<{ summary: string }>;
}
