/**
 * The sound before and after each approved change of device parameters, so the person can
 * go back (A) or forward (B). Only parameters Live exposes are kept: samples, modulation and
 * plugin state are not, and the app says so. Kept in memory for the current Live session.
 */
import type { AbletonAdapter } from '@studiomate/contracts';
import type { PlanStepInput } from '@studiomate/core';

export interface ParameterChange {
  trackId: string;
  deviceIndex: number;
  parameterIndex: number;
  name: string;
  before: number;
  after: number;
}

export interface SoundEntry {
  id: string;
  planId: string;
  goal: string;
  at: number;
  changes: ParameterChange[];
  /** Which side Live holds now, as far as StudioMate changed it. */
  side: 'A' | 'B';
}

export type Side = 'A' | 'B';

const MAX_ENTRIES = 20;
const SAME = 1e-6;

/** Reads one parameter's value now; null when Live does not give one. */
export async function parameterValue(
  adapter: AbletonAdapter,
  trackId: string,
  deviceIndex: number,
  parameterIndex: number,
  signal: AbortSignal,
): Promise<number | null> {
  const page = await adapter.getDeviceParameters(trackId, deviceIndex, parameterIndex, 1, signal);
  const found = page.parameters.find((parameter) => parameter.index === parameterIndex);
  return found?.value ?? null;
}

export class SoundMemory {
  private entries: SoundEntry[] = [];

  record(entry: Omit<SoundEntry, 'id' | 'side'>): SoundEntry {
    const saved: SoundEntry = { ...entry, id: `sound-${entry.planId}`, side: 'B' };
    this.entries = [saved, ...this.entries.filter((e) => e.planId !== entry.planId)].slice(
      0,
      MAX_ENTRIES,
    );
    return saved;
  }

  list(): SoundEntry[] {
    return this.entries.map((entry) => ({ ...entry, changes: [...entry.changes] }));
  }

  get(id: string): SoundEntry | undefined {
    return this.entries.find((entry) => entry.id === id);
  }

  setSide(id: string, side: Side): void {
    const entry = this.get(id);
    if (entry) entry.side = side;
  }

  clear(): void {
    this.entries = [];
  }
}

/**
 * The steps that take one entry to a side. A parameter is only moved if it still holds the
 * other side's value: one the person changed afterwards is left alone and listed.
 */
export function stepsToSide(
  entry: SoundEntry,
  side: Side,
  current: (change: ParameterChange) => number | null,
): { steps: PlanStepInput[]; kept: string[]; already: number } {
  const steps: PlanStepInput[] = [];
  const kept: string[] = [];
  let already = 0;
  entry.changes.forEach((change, index) => {
    const target = side === 'A' ? change.before : change.after;
    const other = side === 'A' ? change.after : change.before;
    const now = current(change);
    if (now !== null && Math.abs(now - target) < SAME) {
      already++;
    } else if (now !== null && Math.abs(now - other) < SAME) {
      steps.push({
        id: `p${String(index + 1)}`,
        operation: 'set_device_parameter',
        args: {
          trackId: change.trackId,
          deviceIndex: change.deviceIndex,
          parameterIndex: change.parameterIndex,
          parameterName: change.name,
          value: target,
        },
      });
    } else {
      kept.push(change.name);
    }
  });
  return { steps, kept, already };
}
