import type {
  AnalyzeClipWorkflow,
  CompareClipsWorkflow,
  SignalChainWorkflow,
} from '@studiomate/contracts';
import { analyzeHarmony, compareNotes, noteStats } from '@studiomate/music';
import type { WorkflowContext } from './workflow-reader.js';

/** Read-only workflows: an answer about the set, never a change. */

/** E9: the notes of a clip as harmony: key, chords per window, numerals, connections. */
export async function analyzeClip(context: WorkflowContext, workflow: AnalyzeClipWorkflow) {
  const track = await context.findTrack(workflow.track);
  const { notes, lengthBeats } = await context.clipNotes(track, workflow.scene - 1);
  const harmony = analyzeHarmony(notes, lengthBeats, workflow.windowBeats);
  return {
    track: track.name,
    scene: workflow.scene,
    lengthBeats,
    stats: noteStats(notes, lengthBeats),
    key: harmony.key
      ? {
          name: harmony.key.name,
          confidence: harmony.key.correlation,
          ambiguous: harmony.keyAmbiguous,
        }
      : null,
    chords: harmony.chords,
    connections: harmony.connections,
    note: 'Estimates from the notes, not a score: ambiguous readings list alternatives.',
  };
}

export async function compareClips(context: WorkflowContext, workflow: CompareClipsWorkflow) {
  const first = await context.findTrack(workflow.track);
  const second = workflow.otherTrack ? await context.findTrack(workflow.otherTrack) : first;
  const a = await context.clipNotes(first, workflow.scene - 1);
  const b = await context.clipNotes(second, workflow.otherScene - 1);
  return {
    a: { track: first.name, scene: workflow.scene, stats: noteStats(a.notes, a.lengthBeats) },
    b: { track: second.name, scene: workflow.otherScene, stats: noteStats(b.notes, b.lengthBeats) },
    comparison: compareNotes(a.notes, b.notes, Math.max(a.lengthBeats, b.lengthBeats)),
  };
}

/** The devices of a track in order, with their first parameters as Live shows them. */
export async function inspectSignalChain(context: WorkflowContext, workflow: SignalChainWorkflow) {
  const track = await context.findTrack(workflow.track);
  const devices = [];
  for (const device of track.devices.slice(0, 12)) {
    const page = await context.live.getDeviceParameters(
      track.id,
      device.index,
      0,
      12,
      context.signal,
    );
    devices.push({
      ...device,
      parameters: page.parameters,
      moreParameters: Math.max(0, page.total - page.parameters.length),
    });
  }
  return { track: track.name, type: track.type, devices, mixer: track.mixer ?? null };
}
