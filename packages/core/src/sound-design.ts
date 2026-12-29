/**
 * Musical intents as bounded parameter changes (M2.5). Deterministic: the same set and intent
 * give the same plan. Every change stays inside the parameter's range and moves at most
 * SOUND_AMOUNTS[amount] of it; switches, quantized and unknown parameters are never touched.
 */
import {
  SOUND_AMOUNTS,
  StudioMateError,
  type DeviceParameter,
  type DeviceSnapshot,
  type ParameterRole,
  type SoundIntent,
  type SoundWorkflow,
} from '@studiomate/contracts';
import type { PlanStepInput } from './plans.js';
import type { WorkflowPlan } from './workflow-music.js';
import type { WorkflowContext } from './workflow-reader.js';

/** Name patterns of Live's native devices (English UI names); the first match wins. */
const ROLE_PATTERNS: [RegExp, ParameterRole][] = [
  [/^device on$|on\/off|bypass/i, 'switch'],
  [/macro/i, 'macro'],
  [/(filter )?(freq|frequency|cutoff)/i, 'filter-cutoff'],
  [/reso(nance)?|\bq\b/i, 'filter-resonance'],
  [/attack/i, 'attack'],
  [/decay/i, 'decay'],
  [/release|decay time|reverb time/i, 'release'],
  [/dry\/wet|mix\b|wet/i, 'mix'],
  [/drive|saturat|distort/i, 'drive'],
  [/volume|gain|level|output/i, 'level'],
];

export function classifyParameter(name: string): ParameterRole {
  return ROLE_PATTERNS.find(([pattern]) => pattern.test(name))?.[1] ?? 'other';
}

/** Which roles each intent moves, and which way. `mix` only on effects (more space = wetter). */
const INTENT_RULES: Record<
  SoundIntent,
  { role: ParameterRole; direction: 1 | -1; effectsOnly?: true }[]
> = {
  brighter: [{ role: 'filter-cutoff', direction: 1 }],
  darker: [{ role: 'filter-cutoff', direction: -1 }],
  'softer-attack': [{ role: 'attack', direction: 1 }],
  'sharper-attack': [{ role: 'attack', direction: -1 }],
  'more-space': [{ role: 'mix', direction: 1, effectsOnly: true }],
  'less-space': [{ role: 'mix', direction: -1, effectsOnly: true }],
  'longer-tail': [{ role: 'release', direction: 1 }],
  'shorter-tail': [{ role: 'release', direction: -1 }],
  'more-drive': [{ role: 'drive', direction: 1 }],
  cleaner: [{ role: 'drive', direction: -1 }],
};

/** At most this many parameters change for one intent: small, reviewable plans. */
const MAX_CHANGES = 4;
const PARAMETER_PAGE = 50;

export interface BoundedChange {
  deviceIndex: number;
  deviceName: string;
  parameterIndex: number;
  parameterName: string;
  from: number;
  to: number;
}

/** The new value: one bounded step in the intent's direction, or null if it cannot move. */
export function boundedValue(
  parameter: DeviceParameter,
  direction: 1 | -1,
  fraction: number,
): number | null {
  const { value, min, max } = parameter;
  if (value === null || min === null || max === null || max <= min) return null;
  if (parameter.isQuantized === true || parameter.items !== undefined) return null;
  const next = Math.min(max, Math.max(min, value + direction * fraction * (max - min)));
  const rounded = Math.round(next * 10_000) / 10_000;
  return Math.abs(rounded - value) < 1e-6 ? null : rounded;
}

async function allParameters(context: WorkflowContext, trackId: string, deviceIndex: number) {
  const parameters: DeviceParameter[] = [];
  for (let total = Infinity; parameters.length < total;) {
    const page = await context.live.getDeviceParameters(
      trackId,
      deviceIndex,
      parameters.length,
      PARAMETER_PAGE,
      context.signal,
    );
    total = page.total;
    if (page.parameters.length === 0) break;
    parameters.push(...page.parameters);
  }
  return parameters;
}

export async function shapeSound(
  context: WorkflowContext,
  workflow: SoundWorkflow,
): Promise<WorkflowPlan> {
  const track = await context.findTrack(workflow.track);
  const devices = track.devices.filter(
    (device) =>
      workflow.device === undefined || device.name.toLowerCase() === workflow.device.toLowerCase(),
  );
  if (devices.length === 0) {
    throw new StudioMateError('NOT_FOUND', `"${track.name}" has no device to shape this way`);
  }
  const fraction = SOUND_AMOUNTS[workflow.amount];
  const changes: BoundedChange[] = [];
  const snapshots: DeviceSnapshot[] = [];
  for (const device of devices) {
    const parameters = await allParameters(context, track.id, device.index);
    const before = changes.length;
    for (const rule of INTENT_RULES[workflow.intent]) {
      if (rule.effectsOnly && device.type !== 'audio_effect') continue;
      for (const parameter of parameters) {
        if (changes.length >= MAX_CHANGES || classifyParameter(parameter.name) !== rule.role)
          continue;
        const to = boundedValue(parameter, rule.direction, fraction);
        if (to === null || parameter.value === null) continue;
        changes.push({
          deviceIndex: device.index,
          deviceName: device.name,
          parameterIndex: parameter.index,
          parameterName: parameter.name,
          from: parameter.value,
          to,
        });
      }
    }
    if (changes.length > before)
      snapshots.push(snapshotOf(track.id, device.index, device.name, parameters));
  }
  if (changes.length === 0) {
    throw new StudioMateError(
      'UNSUPPORTED',
      `No parameter of "${track.name}" can do "${workflow.intent}": the devices do not expose one, or it is already at its limit`,
    );
  }
  const steps: PlanStepInput[] = changes.map((change, index) => ({
    id: `sound-${String(index + 1)}`,
    operation: 'set_device_parameter',
    args: {
      trackId: track.id,
      deviceIndex: change.deviceIndex,
      parameterIndex: change.parameterIndex,
      parameterName: change.parameterName,
      value: change.to,
    },
  }));
  return {
    goal: `Sonido de ${track.name}: ${workflow.intent} (${workflow.amount})`,
    steps,
    facts: {
      intent: workflow.intent,
      amount: workflow.amount,
      changes,
      // The values before: enough to put these parameters back, not the whole device.
      snapshots,
      restoreLimit:
        'Only these exposed parameters can be put back; samples, wavetables, modulation and plugin state are not captured.',
    },
  };
}

export function snapshotOf(
  trackId: string,
  deviceIndex: number,
  deviceName: string,
  parameters: DeviceParameter[],
): DeviceSnapshot {
  return {
    trackId,
    deviceIndex,
    deviceName,
    takenAt: new Date().toISOString(),
    parameters: parameters
      .filter(
        (parameter): parameter is DeviceParameter & { value: number } => parameter.value !== null,
      )
      .map(({ index, name, value, display }) => ({ index, name, value, display: display ?? null })),
    complete: false,
  };
}
