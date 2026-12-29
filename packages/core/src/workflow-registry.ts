import {
  StudioMateError,
  WORKFLOWS,
  isWorkflowName,
  type ClipWorkflow,
  type WorkflowName,
} from '@studiomate/contracts';
import { MusicError } from '@studiomate/music';
import * as z from 'zod/v4';
import { analyzeClip, compareClips, inspectSignalChain } from './workflow-inspect.js';
import { prepareLoopingSession, preparePerformanceSession } from './workflow-live.js';
import { shapeSound } from './sound-design.js';
import { prepareTemplate } from './workflow-template.js';
import {
  createClipVariations,
  createRhythmPattern,
  createSceneVariation,
  humanizeClip,
  organizeSession,
  prepareChordProgression,
  prepareInstrumentTrack,
  type WorkflowPlan,
} from './workflow-music.js';
import { WorkflowContext, type LiveReader } from './workflow-reader.js';
import { clipPlanSteps, sessionPlanSteps } from './workflows.js';

export type WorkflowResult =
  { kind: 'plan'; plan: WorkflowPlan } | { kind: 'read'; result: unknown };

type Runner = (context: WorkflowContext, input: never) => Promise<unknown>;

/** The code behind each declared workflow. A test checks both lists match. */
const RUNNERS: Record<WorkflowName, Runner> = {
  prepare_session: (_context, input) => Promise.resolve(sessionPlan(input)),
  prepare_clip: (context, input) => chordClipPlan(context, input),
  prepare_chord_progression: prepareChordProgression,
  create_rhythm_pattern: createRhythmPattern,
  humanize_clip: humanizeClip,
  create_clip_variations: createClipVariations,
  create_scene_variation: createSceneVariation,
  prepare_instrument_track: prepareInstrumentTrack,
  organize_session: organizeSession,
  prepare_template: prepareTemplate,
  prepare_looping_session: prepareLoopingSession,
  prepare_performance_session: preparePerformanceSession,
  shape_sound: shapeSound,
  analyze_clip: analyzeClip,
  compare_clips: compareClips,
  inspect_signal_chain: inspectSignalChain,
};

export const WORKFLOW_RUNNER_NAMES = Object.keys(RUNNERS);

/**
 * Validates the values, reads what the workflow needs from Live and returns its plan (to be
 * proposed like any other) or its answer. Never writes. Music errors become INVALID_ARGUMENTS.
 */
export async function runWorkflow(
  name: string,
  args: unknown,
  live: LiveReader,
  signal: AbortSignal,
): Promise<WorkflowResult> {
  if (!isWorkflowName(name)) throw new StudioMateError('NOT_FOUND', `Unknown workflow "${name}"`);
  const declaration = WORKFLOWS[name];
  const parsed = declaration.input.safeParse(args);
  if (!parsed.success)
    throw new StudioMateError('INVALID_ARGUMENTS', z.prettifyError(parsed.error).slice(0, 800));
  try {
    const value = await RUNNERS[name](new WorkflowContext(live, signal), parsed.data as never);
    return declaration.kind === 'plan'
      ? { kind: 'plan', plan: value as WorkflowPlan }
      : { kind: 'read', result: value };
  } catch (error) {
    if (error instanceof MusicError) throw new StudioMateError('INVALID_ARGUMENTS', error.message);
    throw error;
  }
}

function sessionPlan(input: never): WorkflowPlan {
  const workflow = input as Parameters<typeof sessionPlanSteps>[0];
  const tempo = workflow.tempo === undefined ? '' : ` a ${String(workflow.tempo)} BPM`;
  return {
    goal: `Sesión${tempo}: ${workflow.tracks.join(', ')}`.slice(0, 300),
    steps: sessionPlanSteps(workflow),
    facts: {},
  };
}

/** prepare_clip: chord names into a free scene of an existing track (E2). */
async function chordClipPlan(context: WorkflowContext, input: never): Promise<WorkflowPlan> {
  const workflow = input as ClipWorkflow;
  const track = await context.findTrack(workflow.track);
  const keepsInstrument = workflow.instrument !== undefined && track.instruments.length > 0;
  const instrument =
    workflow.instrument !== undefined && !keepsInstrument
      ? await context.findInstrument(workflow.instrument)
      : null;
  const steps = clipPlanSteps(workflow, {
    track,
    sceneCount: await context.sceneCount(),
    beatsPerBar: await context.beatsPerBar(),
    instrument,
  });
  return {
    goal: `Acordes ${workflow.chords.join(' ')} en ${track.name} (${String(workflow.bars)} compases)`.slice(
      0,
      200,
    ),
    steps,
    facts: keepsInstrument ? { keptInstrument: track.instruments[0] } : {},
  };
}
