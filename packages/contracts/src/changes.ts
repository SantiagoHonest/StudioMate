import type { LaunchQuantization, MidiNote, MonitoringState, RecordQuantization } from './live.js';

/**
 * Every change an adapter can apply, as a closed list. There is no generic "set property"
 * or "call method": each kind is a named, checked function in the simulator and in the
 * Remote Script. Values are already converted by the core (bars to beats, note names to
 * pitches, transformed notes), so adapters do no musical arithmetic.
 */
export type ChangeRequest =
  | { kind: 'set_tempo'; tempo: number }
  | { kind: 'create_track'; trackType: 'midi' | 'audio'; name?: string | undefined }
  | {
      kind: 'create_midi_clip';
      trackId: string;
      slotIndex: number;
      lengthBeats: number;
      name?: string | undefined;
    }
  | { kind: 'transport'; action: 'play' | 'stop' }
  | { kind: 'fire_clip'; trackId: string; slotIndex: number }
  | { kind: 'fire_scene'; sceneIndex: number }
  | { kind: 'set_song_loop'; enabled: boolean; startBeats: number; lengthBeats: number }
  | { kind: 'rename_track'; trackId: string; name: string }
  | { kind: 'set_track_color'; trackId: string; color: string }
  | { kind: 'set_track_switch'; trackId: string; property: 'mute' | 'solo' | 'arm'; value: boolean }
  | {
      kind: 'set_track_level';
      trackId: string;
      property: 'volume' | 'send';
      db: number;
      sendIndex?: number | undefined;
    }
  | { kind: 'set_track_pan'; trackId: string; pan: number }
  | { kind: 'select_track'; trackId: string }
  | { kind: 'create_scene'; name?: string | undefined }
  | { kind: 'duplicate_scene'; sceneIndex: number }
  | {
      kind: 'duplicate_clip';
      trackId: string;
      slotIndex: number;
      targetTrackId: string;
      targetSlotIndex: number;
    }
  | { kind: 'add_notes'; trackId: string; slotIndex: number; notes: MidiNote[] }
  | {
      kind: 'write_clip_copy';
      trackId: string;
      slotIndex: number;
      targetTrackId: string;
      targetSlotIndex: number;
      /** The source's notes after the transformation, computed by the core. */
      notes: MidiNote[];
      /** Notes the source had when the copy was computed: a different count is a conflict. */
      sourceNoteCount: number;
      name?: string | undefined;
    }
  | {
      kind: 'set_clip_loop';
      trackId: string;
      slotIndex: number;
      startBeats: number;
      endBeats: number;
    }
  | {
      kind: 'load_device';
      trackId: string;
      role: 'instrument' | 'effect';
      category: string;
      path: number[];
      /** Name the browser item had when it was found: a different one is a conflict. */
      itemName: string;
    }
  | {
      kind: 'set_device_parameter';
      trackId: string;
      deviceIndex: number;
      parameterIndex: number;
      value: number;
      parameterName: string;
    }
  // --- Remote Script 0.4: playing live ---
  | { kind: 'set_time_signature'; numerator: number; denominator: 1 | 2 | 4 | 8 | 16 }
  | { kind: 'set_quantization'; target: 'launch'; value: LaunchQuantization }
  | { kind: 'set_quantization'; target: 'record'; value: RecordQuantization }
  | { kind: 'set_metronome'; enabled: boolean }
  | { kind: 'add_locator'; timeBeats: number; name?: string | undefined }
  | { kind: 'rename_scene'; sceneIndex: number; name: string }
  | { kind: 'stop_track_clips'; trackId: string }
  | { kind: 'stop_all' }
  | { kind: 'set_track_monitoring'; trackId: string; monitoring: MonitoringState }
  | { kind: 'capture_midi' }
  // --- Remote Script 0.5: importing into the Arrangement (StudioMate Desktop only) ---
  | {
      kind: 'import_midi_clip';
      trackId: string;
      startBeats: number;
      lengthBeats: number;
      notes: MidiNote[];
      name?: string | undefined;
    }
  | {
      kind: 'import_audio_clip';
      trackId: string;
      /** Folder of one import under StudioMate's imports folder, and a file in it. */
      importId: string;
      file: string;
      startBeats: number;
      /** Expected length, to refuse a place where the track already has a clip. */
      lengthBeats: number;
      name?: string | undefined;
    };

/** Change kinds that need Remote Script 0.4: older scripts answer them as unknown. */
export const SCRIPT_04_CHANGES = [
  'set_time_signature',
  'set_quantization',
  'set_metronome',
  'add_locator',
  'rename_scene',
  'stop_track_clips',
  'stop_all',
  'set_track_monitoring',
  'capture_midi',
] as const satisfies readonly ChangeRequest['kind'][];

/** Change kinds that need Remote Script 0.5. */
export const SCRIPT_05_CHANGES = [
  'import_midi_clip',
  'import_audio_clip',
] as const satisfies readonly ChangeRequest['kind'][];

export type ChangeKind = ChangeRequest['kind'];

/** What the adapter reports back; the core reads the set again to verify it. */
export type ChangeResult = Record<string, unknown>;
