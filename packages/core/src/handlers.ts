import {
  OPERATIONS,
  type AbletonAdapter,
  type OperationName,
  type TrackSummary,
} from '@studiomate/contracts';
import type * as z from 'zod/v4';
import { decide, type Policy } from './policy.js';
import { beatsPerBar } from './preview.js';
import { sanitizeName } from './sanitize.js';

export interface HandlerContext {
  adapter: AbletonAdapter;
  /** Mode (CLI, MCP) or profile (StudioMate Desktop), for display. */
  mode: string;
  policy: Policy;
  allowLiveWrites: boolean;
  signal: AbortSignal;
}

type Input<N extends OperationName> = z.output<(typeof OPERATIONS)[N]['input']>;

type Handlers = {
  [N in OperationName]: (input: Input<N>, context: HandlerContext) => Promise<unknown>;
};

const safeName = <T extends { name: string }>(item: T): T => ({
  ...item,
  name: sanitizeName(item.name),
});

const safeTrack = <T extends TrackSummary>(track: T): T => ({
  ...safeName(track),
  instruments: track.instruments.map(sanitizeName),
});

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Ableton's convention: MIDI pitch 60 is C3. */
function noteName(pitch: number): string {
  return `${PITCH_CLASSES[pitch % 12] ?? ''}${Math.floor(pitch / 12) - 2}`;
}

async function readLiveSet({ adapter, signal }: HandlerContext) {
  const liveSet = await adapter.getLiveSet(signal);
  return {
    ...liveSet,
    sceneNames: liveSet.sceneNames.map(sanitizeName),
    returnTracks: liveSet.returnTracks.map(safeName),
    masterTrack: liveSet.masterTrack && safeName(liveSet.masterTrack),
  };
}

export const handlers: Handlers = {
  async get_studio_state(_input, context) {
    const { adapter, mode, signal } = context;
    const { connected, edition, liveVersion } = await adapter.getCapabilities(signal);
    return {
      connected,
      edition,
      liveVersion,
      permissionMode: mode,
      liveSet: await readLiveSet(context),
      transport: await adapter.getTransport(signal),
    };
  },

  async get_capabilities(_input, { adapter, mode, policy, allowLiveWrites, signal }) {
    const target = adapter.info.kind;
    const operations = Object.entries(OPERATIONS).map(([name, { effect }]) => {
      const rule = decide(policy, { operation: name as OperationName, target }).rule;
      const reachable = effect === 'read' || target === 'simulator' || allowLiveWrites;
      return { name, allowed: reachable && rule !== 'block', needsApproval: rule === 'ask' };
    });
    return { ...(await adapter.getCapabilities(signal)), permissionMode: mode, operations };
  },

  get_live_set: (_input, context) => readLiveSet(context),

  async list_tracks({ offset, limit }, { adapter, signal }) {
    const { tracks, total } = await adapter.listTracks(offset, limit, signal);
    return { total, offset, tracks: tracks.map(safeTrack) };
  },

  async get_track_details({ trackId }, { adapter, signal }) {
    const track = await adapter.getTrack(trackId, signal);
    // Bars computed here: small models get beats-to-bars wrong.
    const { numerator, denominator } = (await adapter.getTransport(signal)).timeSignature;
    const perBar = beatsPerBar(numerator, denominator);
    return {
      ...safeTrack(track),
      clips: track.clips.map((clip) => ({
        ...safeName(clip),
        lengthBars: Math.round((clip.lengthBeats / perBar) * 100) / 100,
      })),
      devices: track.devices.map((device) => ({
        ...safeName(device),
        chains: device.chains.map((chain) => ({
          name: sanitizeName(chain.name),
          devices: chain.devices.map(sanitizeName),
        })),
      })),
    };
  },

  async get_device_parameters({ trackId, deviceIndex, offset, limit }, { adapter, signal }) {
    const page = await adapter.getDeviceParameters(trackId, deviceIndex, offset, limit, signal);
    return { total: page.total, offset, parameters: page.parameters.map(safeName) };
  },

  async get_clip_notes({ trackId, slotIndex, offset, limit }, { adapter, signal }) {
    const page = await adapter.getClipNotes(trackId, slotIndex, offset, limit, signal);
    // Models get pitch names wrong when they only see numbers, so compute them here.
    const notes = page.notes.map((note) => ({ name: noteName(note.pitch), ...note }));
    return { total: page.total, offset, notes };
  },

  async browse_library(query, { adapter, signal }) {
    const page = await adapter.browseLibrary(query, signal);
    return { total: page.total, offset: query.offset, items: page.items.map(safeName) };
  },

  get_transport_state: (_input, { adapter, signal }) => adapter.getTransport(signal),

  async create_midi_track({ name, requestId }, { adapter, signal }) {
    return safeTrack(await adapter.createMidiTrack(name, signal, requestId));
  },

  async create_empty_midi_clip(
    { trackId, slotIndex, lengthBars, name, requestId },
    { adapter, signal },
  ) {
    // Bars are what a musician means; Live measures clips in beats of the current signature.
    const { numerator, denominator } = (await adapter.getTransport(signal)).timeSignature;
    const lengthBeats = lengthBars * beatsPerBar(numerator, denominator);
    const clip = await adapter.createMidiClip(
      { trackId, slotIndex, lengthBeats, name },
      signal,
      requestId,
    );
    return { ...safeName(clip), lengthBars };
  },

  set_tempo: ({ tempo, requestId }, { adapter, signal }) =>
    adapter.setTempo(tempo, signal, requestId),
};
