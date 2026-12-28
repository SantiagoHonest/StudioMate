/**
 * Workflows for playing live (Remote Script 0.4). They only set Live up: recording, launching
 * and timing stay with the person, never with a model.
 */
import {
  StudioMateError,
  type LoopingWorkflow,
  type PerformanceWorkflow,
} from '@studiomate/contracts';
import type { PlanStepInput } from './plans.js';
import type { WorkflowPlan } from './workflow-music.js';
import type { WorkflowContext } from './workflow-reader.js';

/** Said with every looping plan: what Live does not let StudioMate set, and Lite's limits. */
const LOOPING_NOTES = [
  "Record loops with Live's Session Record button, a controller or a footswitch: StudioMate never starts recording.",
  'Fixed Length (the menu next to Session Record) is not reachable by Remote Scripts: set it by hand for loops of an exact length.',
  'Live Lite has no Looper device: loops go into Session clips.',
];

export async function prepareLoopingSession(
  context: WorkflowContext,
  workflow: LoopingWorkflow,
): Promise<WorkflowPlan> {
  const loopers = [
    ...workflow.audioLoopers.map((name) => ({ name, type: 'audio' as const })),
    ...workflow.midiLoopers.map((name) => ({ name, type: 'midi' as const })),
  ];
  if (loopers.length === 0) {
    throw new StudioMateError('INVALID_ARGUMENTS', 'Name at least one audio or MIDI looper track');
  }
  const instrument =
    workflow.instrument !== undefined && workflow.midiLoopers.length > 0
      ? await context.findInstrument(workflow.instrument)
      : null;

  const steps: PlanStepInput[] = [];
  if (workflow.tempo !== undefined) {
    steps.push({ id: 'tempo', operation: 'set_tempo', args: { tempo: workflow.tempo } });
  }
  steps.push(
    { id: 'metronome', operation: 'set_metronome', args: { enabled: workflow.metronome } },
    {
      id: 'launch',
      operation: 'set_launch_quantization',
      args: { value: workflow.launchQuantization },
    },
  );
  loopers.forEach((looper, index) => {
    const id = `looper-${String(index + 1)}`;
    const trackId = { $ref: `${id}.trackId` };
    steps.push({
      id,
      operation: looper.type === 'audio' ? 'create_audio_track' : 'create_midi_track',
      args: { name: looper.name },
    });
    if (looper.type === 'midi' && instrument) {
      steps.push({
        id: `${id}-instrument`,
        operation: 'load_instrument',
        args: {
          trackId,
          category: instrument.category,
          path: instrument.path,
          itemName: instrument.name,
        },
      });
    }
    steps.push({
      id: `${id}-monitoring`,
      operation: 'set_track_monitoring',
      args: { trackId, monitoring: 'auto' },
    });
    // Only the first one is armed: arming several would record on all of them at once.
    if (index === 0) {
      steps.push({ id: `${id}-arm`, operation: 'set_track_arm', args: { trackId, armed: true } });
    }
  });
  return {
    goal: `Sesión de looping: ${loopers.map((looper) => looper.name).join(', ')}`,
    steps,
    facts: {
      loopers,
      launchQuantization: workflow.launchQuantization,
      instrument: instrument?.name ?? null,
      notes: LOOPING_NOTES,
    },
  };
}

export async function preparePerformanceSession(
  context: WorkflowContext,
  workflow: PerformanceWorkflow,
): Promise<WorkflowPlan> {
  const { sceneCount, sceneNames } = await context.live.getLiveSet(context.signal);
  if (workflow.sceneNames.length > sceneCount) {
    throw new StudioMateError(
      'INVALID_ARGUMENTS',
      `The set has ${String(sceneCount)} scenes and ${String(workflow.sceneNames.length)} names were given`,
    );
  }
  const steps: PlanStepInput[] = [
    {
      id: 'launch',
      operation: 'set_launch_quantization',
      args: { value: workflow.launchQuantization },
    },
    { id: 'metronome', operation: 'set_metronome', args: { enabled: workflow.metronome } },
  ];
  workflow.sceneNames.forEach((name, sceneIndex) => {
    if (sceneNames[sceneIndex] === name) return; // already called that
    steps.push({
      id: `scene-${String(sceneIndex + 1)}`,
      operation: 'rename_scene',
      args: { sceneIndex, name },
    });
  });
  const bars = new Set<number>();
  for (const marker of workflow.markers) {
    if (bars.has(marker.bar)) continue; // one locator per bar
    bars.add(marker.bar);
    steps.push({ id: `marker-${String(marker.bar)}`, operation: 'add_locator', args: marker });
  }
  let armed: string | null = null;
  if (workflow.armTrack !== undefined) {
    const track = await context.findTrack(workflow.armTrack);
    if (track.arm === null)
      throw new StudioMateError('CONFLICT', `"${track.name}" cannot be armed`);
    armed = track.name;
    steps.push({ id: 'arm', operation: 'set_track_arm', args: { trackId: track.id, armed: true } });
  }
  return {
    goal: 'Set listo para tocar en directo',
    steps,
    facts: {
      launchQuantization: workflow.launchQuantization,
      scenes: workflow.sceneNames,
      markers: workflow.markers,
      armed,
      emergencyStop: 'El botón «Parar todo» de StudioMate para todos los clips y el transporte.',
    },
  };
}
