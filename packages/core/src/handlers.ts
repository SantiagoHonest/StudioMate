import { arrangementClips } from './write-specs-import.js';
import {
  OPERATIONS,
  StudioMateError,
  isOperationAvailable,
  type AbletonAdapter,
  type OperationName,
  type TrackSummary,
} from '@studiomate/contracts';
import type * as z from 'zod/v4';
import { decide, WRITE_OPERATIONS, type Policy, type WriteOperation } from './policy.js';
import { applyWrite } from './write-specs.js';
import { beatsPerBar, beatsToBars, formatPosition, noteName } from './music.js';
import { sanitizeName } from './sanitize.js';
import { NEEDS_SCRIPT_04, sessionSettings, trackRouting } from './write-specs-live.js';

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
      selectedTrackId: (await adapter.selectedTrackId?.(signal)) ?? null,
    };
  },

  async get_capabilities(_input, { adapter, mode, policy, allowLiveWrites, signal }) {
    const target = adapter.info.kind;
    const capabilities = await adapter.getCapabilities(signal);
    const operations = Object.entries(OPERATIONS).map(([name, { effect }]) => {
      const rule = decide(policy, { operation: name as OperationName, target }).rule;
      const reachable = effect === 'read' || target === 'simulator' || allowLiveWrites;
      const available = isOperationAvailable(name as OperationName, capabilities.changes);
      return {
        name,
        allowed: reachable && available && rule !== 'block',
        needsApproval: rule === 'ask',
        ...(available ? {} : { needsScriptUpdate: true }),
      };
    });
    const { changes: _changes, ...summary } = capabilities;
    return { ...summary, permissionMode: mode, operations };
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
      mixer: track.mixer ? { ...track.mixer, sends: track.mixer.sends.map(safeName) } : null,
    };
  },

  async get_device_parameters({ trackId, deviceIndex, offset, limit }, { adapter, signal }) {
    const page = await adapter.getDeviceParameters(trackId, deviceIndex, offset, limit, signal);
    const parameters = page.parameters.map((parameter) => ({
      ...safeName(parameter),
      items: parameter.items?.map(sanitizeName),
    }));
    return { total: page.total, offset, parameters };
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

  async get_session_settings(_input, context) {
    const [settings, { timeSignature }] = await Promise.all([
      sessionSettings(context),
      context.adapter.getTransport(context.signal),
    ]);
    // Locators in bars, like everything else the model sees.
    const locators = settings.locators.map((locator) => ({
      name: sanitizeName(locator.name),
      bar: locator.timeBeats === null ? null : beatsToBars(locator.timeBeats, timeSignature) + 1,
    }));
    return { ...settings, locators };
  },

  async get_performance_meters(_input, { adapter, signal }) {
    if (!adapter.getPerformanceReading) {
      throw new StudioMateError('UNSUPPORTED', NEEDS_SCRIPT_04);
    }
    return adapter.getPerformanceReading(signal);
  },

  get_track_routing: ({ trackId }, context) => trackRouting(trackId, context),

  async get_arrangement_clips({ trackId }, context) {
    const [clips, { timeSignature }] = await Promise.all([
      arrangementClips(trackId, context),
      context.adapter.getTransport(context.signal),
    ]);
    return {
      trackId,
      clips: clips.map((clip) => ({
        name: sanitizeName(clip.name),
        startBar: beatsToBars(clip.startBeats, timeSignature) + 1,
        endBar: beatsToBars(clip.endBeats, timeSignature) + 1,
        isAudio: clip.isAudio,
        noteCount: clip.noteCount,
      })),
    };
  },

  async get_song_position(_input, { adapter, signal }) {
    const { isPlaying, songTimeBeats, loop, timeSignature, tempo } =
      await adapter.getTransport(signal);
    const beats = songTimeBeats ?? null;
    return {
      isPlaying,
      tempo,
      timeSignature,
      position: beats === null ? null : formatPosition(beats, timeSignature),
      beats,
      loop: loop
        ? {
            enabled: loop.enabled,
            startBar: beatsToBars(loop.startBeats, timeSignature) + 1,
            lengthBars: beatsToBars(loop.lengthBeats, timeSignature),
          }
        : null,
    };
  },

  async search_library({ category, query, limit }, { adapter, signal }) {
    const { matches, truncated } = await adapter.searchLibrary(category, query, limit, signal);
    return { truncated, matches: matches.map(safeName) };
  },

  ...writeHandlers(),
};

/** Every change goes through its spec: checked, applied as one step, read back. */
function writeHandlers() {
  return Object.fromEntries(
    WRITE_OPERATIONS.map((operation) => [
      operation,
      (input: Record<string, unknown>, { adapter, signal }: HandlerContext) =>
        applyWrite(operation, input, { adapter, signal }),
    ]),
  ) as unknown as Pick<Handlers, WriteOperation>;
}
