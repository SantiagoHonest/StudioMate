/**
 * The musical side of a plan card, built from the plan the trusted process sent: workflow facts
 * (chords, patterns, variations…) and the notes inside its steps. Pure functions: no store, no
 * host. Anything unexpected is skipped, never guessed.
 */
import type { Plan } from './types';

export interface RollNote {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
}

export interface ClipPreview {
  stepId: string;
  notes: RollNote[];
  /** Beats shown: the clip length when the plan says it, else the end of the last note. */
  lengthBeats: number;
}

export interface RhythmRow {
  voice: string;
  /** One cell per step: 'accent', 'hit', 'ghost' or 'rest'. */
  cells: ('accent' | 'hit' | 'ghost' | 'rest')[];
}

export interface MusicSummary {
  key: string | null;
  bars: number | null;
  chords: string[];
  rhythm: RhythmRow[];
  variationBars: number[];
  variations: { number: number; description: string; notes: number | null }[];
  sceneTracks: { track: string; change: string }[];
  scenes: string[];
  markers: { bar: number; name: string }[];
  loopers: { name: string; type: string }[];
  keptInstrument: string | null;
  notes: string[];
  clips: ClipPreview[];
  /** shape_sound: each parameter with its value before and after. */
  soundChanges: { device: string; parameter: string; from: number; to: number }[];
  restoreLimit: string | null;
}

const MAX_CLIPS = 3;
const BEATS_PER_BAR = 4;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function rollNote(value: unknown): RollNote | null {
  if (!isRecord(value)) return null;
  const { pitch, start, duration, velocity } = value;
  if (typeof pitch !== 'number' || typeof start !== 'number' || typeof duration !== 'number') {
    return null; // note names are possible in hand-made plans: not drawn
  }
  return { pitch, start, duration, velocity: typeof velocity === 'number' ? velocity : 100 };
}

/** Notes of every add_notes_to_clip step, with the length of the clip created for it. */
export function clipPreviews(plan: Plan): ClipPreview[] {
  const previews: ClipPreview[] = [];
  for (const step of plan.steps) {
    if (step.excluded || step.operation !== 'add_notes_to_clip') continue;
    const notes = (Array.isArray(step.args.notes) ? step.args.notes : [])
      .map(rollNote)
      .filter((note): note is RollNote => note !== null);
    if (notes.length === 0) continue;
    const clip = plan.steps.find(
      (other) =>
        other.operation === 'create_empty_midi_clip' &&
        other.args.slotIndex === step.args.slotIndex &&
        JSON.stringify(other.args.trackId) === JSON.stringify(step.args.trackId),
    );
    const bars = count(clip?.args.lengthBars);
    const end = Math.max(...notes.map((note) => note.start + note.duration));
    previews.push({
      stepId: step.id,
      notes,
      lengthBeats: bars !== null ? bars * BEATS_PER_BAR : Math.ceil(end),
    });
    if (previews.length === MAX_CLIPS) break;
  }
  return previews;
}

function rhythmRows(value: unknown): RhythmRow[] {
  if (!isRecord(value)) return [];
  const cell = (char: string) =>
    char === 'X' ? 'accent' : char === 'x' ? 'hit' : char === 'o' ? 'ghost' : 'rest';
  return Object.entries(value)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([voice, pattern]) => ({ voice, cells: Array.from(pattern, cell) }));
}

export function musicSummary(plan: Plan): MusicSummary {
  const facts = plan.facts ?? {};
  const variations = Array.isArray(facts.variations) ? facts.variations.filter(isRecord) : [];
  const tracks = Array.isArray(facts.tracks) ? facts.tracks.filter(isRecord) : [];
  const markers = Array.isArray(facts.markers) ? facts.markers.filter(isRecord) : [];
  const loopers = Array.isArray(facts.loopers) ? facts.loopers.filter(isRecord) : [];
  const changes = Array.isArray(facts.changes) ? facts.changes.filter(isRecord) : [];
  return {
    key: text(facts.key),
    bars: count(facts.bars),
    chords: strings(facts.chords),
    rhythm: rhythmRows(facts.patterns),
    variationBars: Array.isArray(facts.variationBars)
      ? facts.variationBars.filter((bar): bar is number => typeof bar === 'number')
      : [],
    variations: variations.map((item, index) => ({
      number: count(item.number) ?? index + 1,
      description: text(item.description) ?? '',
      notes: count(item.notes),
    })),
    sceneTracks: tracks.map((item) => ({
      track: text(item.track) ?? '',
      change: text(item.change) ?? '',
    })),
    scenes: strings(facts.scenes),
    markers: markers
      .map((item) => ({ bar: count(item.bar) ?? 0, name: text(item.name) ?? '' }))
      .filter((marker) => marker.bar > 0),
    loopers: loopers.map((item) => ({ name: text(item.name) ?? '', type: text(item.type) ?? '' })),
    keptInstrument: text(facts.keptInstrument),
    notes: strings(facts.notes),
    clips: clipPreviews(plan),
    soundChanges: changes
      .map((item) => ({
        device: text(item.deviceName) ?? '',
        parameter: text(item.parameterName) ?? '',
        from: count(item.from),
        to: count(item.to),
      }))
      .filter(
        (item): item is { device: string; parameter: string; from: number; to: number } =>
          item.from !== null && item.to !== null,
      ),
    restoreLimit: text(facts.restoreLimit),
  };
}

export const hasMusic = (summary: MusicSummary): boolean =>
  summary.chords.length > 0 ||
  summary.rhythm.length > 0 ||
  summary.variations.length > 0 ||
  summary.sceneTracks.length > 0 ||
  summary.scenes.length > 0 ||
  summary.markers.length > 0 ||
  summary.loopers.length > 0 ||
  summary.notes.length > 0 ||
  summary.clips.length > 0 ||
  summary.soundChanges.length > 0;

/** Pitch range drawn by the roll, with a minimum of one octave so few notes stay readable. */
export function pitchRange(notes: RollNote[]): { low: number; high: number } {
  const pitches = notes.map((note) => note.pitch);
  let low = Math.min(...pitches);
  let high = Math.max(...pitches);
  while (high - low < 12) {
    if (low > 0) low -= 1;
    if (high - low < 12 && high < 127) high += 1;
  }
  return { low, high };
}
