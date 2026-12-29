import {
  MUSICAL_PROFILES,
  SESSION_TEMPLATES,
  StudioMateError,
  type LibraryMatch,
  type MusicalProfile,
  type SessionTemplate,
  type SoundRole,
  type TemplateTrack,
  type TemplateWorkflow,
} from '@studiomate/contracts';
import type { PlanStepInput } from './plans.js';
import type { WorkflowContext } from './workflow-reader.js';
import type { WorkflowPlan } from './workflow-music.js';

/**
 * prepare_template (Prompt 07 §12): a declarative session template, not an .als file. It adds
 * tracks next to what the set has (never removing or renaming existing material), uses the
 * native sounds this Live has, and leaves out the last tracks when the edition has no room.
 */
export async function prepareTemplate(
  context: WorkflowContext,
  workflow: TemplateWorkflow,
): Promise<WorkflowPlan> {
  const template: SessionTemplate = templateById(workflow.template);
  const profile: MusicalProfile = profileById(workflow.profile ?? template.profile);
  const [tracks, set, capabilities] = await Promise.all([
    context.allTracks(),
    context.live.getLiveSet(context.signal),
    context.live.getCapabilities(context.signal),
  ]);

  const free =
    capabilities.limits.maxTracks === null
      ? Infinity
      : capabilities.limits.maxTracks - tracks.length;
  if (free <= 0) {
    throw new StudioMateError(
      'LIMIT_EXCEEDED',
      `The set already uses the ${String(capabilities.limits.maxTracks)} tracks of this Live edition: nothing is removed automatically`,
    );
  }
  const taken = new Set(tracks.map((track) => track.name.toLowerCase()));
  const wanted = template.tracks.filter((track) => !taken.has(track.name.toLowerCase()));
  const kept = template.tracks
    .filter((track) => taken.has(track.name.toLowerCase()))
    .map((track) => track.name);
  const chosen = wanted.slice(0, free);
  const leftOut = wanted.slice(chosen.length).map((track) => track.name);

  const sounds = new Map<string, LibraryMatch | null>();
  const missing: string[] = [];
  for (const track of chosen) {
    if (track.type !== 'midi' || track.role === undefined) continue;
    const found = await findSound(context, profile, track.role);
    sounds.set(track.name, found);
    if (!found) missing.push(`${track.name} (${track.role})`);
  }

  const steps: PlanStepInput[] = [
    {
      id: 'tempo',
      operation: 'set_tempo',
      args: { tempo: workflow.tempo ?? profile.tempo.default },
    },
    { id: 'metronome', operation: 'set_metronome', args: { enabled: template.metronome } },
    {
      id: 'launch',
      operation: 'set_launch_quantization',
      args: { value: workflow.launchQuantization ?? profile.launchQuantization },
    },
  ];
  let armed = false;
  chosen.forEach((track, index) => {
    const id = `track-${String(index + 1)}`;
    steps.push(...trackSteps(id, track, sounds.get(track.name) ?? null, !armed));
    if (track.type === 'audio' && track.monitoring !== 'off') armed = true;
  });
  steps.push(...sceneSteps(template.scenes, set.sceneNames));

  return {
    goal: `Plantilla ${template.name} (${profile.name})`,
    steps,
    facts: {
      kind: 'template',
      template: template.name,
      profile: profile.name,
      tracks: chosen.map((track) => ({
        name: track.name,
        type: track.type,
        sound: sounds.get(track.name)?.name ?? null,
      })),
      alreadyThere: kept,
      leftOut,
      missingSounds: missing,
      manualSteps: chosen.flatMap((track) => (track.manual ? [track.manual] : [])),
      notes: [
        ...template.notes,
        'Es una plantilla declarativa: para reutilizarla en Live, guarda el set con «Archivo › Guardar Live Set como plantilla».',
      ],
    },
  };
}

function templateById(id: string): SessionTemplate {
  const template = SESSION_TEMPLATES.find((item) => item.id === id);
  if (!template) throw new StudioMateError('NOT_FOUND', `Unknown template "${id}"`);
  return template;
}

function profileById(id: string): MusicalProfile {
  const profile = MUSICAL_PROFILES.find((item) => item.id === id);
  if (!profile) throw new StudioMateError('NOT_FOUND', `Unknown profile "${id}"`);
  return profile;
}

/** The first native sound of the role this Live has, or null (said in the plan). */
async function findSound(
  context: WorkflowContext,
  profile: MusicalProfile,
  role: SoundRole,
): Promise<LibraryMatch | null> {
  for (const query of profile.sounds[role] ?? []) {
    try {
      return await context.findInstrument(query);
    } catch (error) {
      if (!(error instanceof StudioMateError) || error.code !== 'NOT_FOUND') throw error;
    }
  }
  return null;
}

function trackSteps(
  id: string,
  track: TemplateTrack,
  sound: LibraryMatch | null,
  mayArm: boolean,
): PlanStepInput[] {
  const trackId = { $ref: `${id}.trackId` };
  const steps: PlanStepInput[] = [
    {
      id,
      operation: track.type === 'audio' ? 'create_audio_track' : 'create_midi_track',
      args: { name: track.name },
    },
  ];
  if (sound) {
    steps.push({
      id: `${id}-sound`,
      operation: 'load_instrument',
      args: { trackId, category: sound.category, path: sound.path, itemName: sound.name },
    });
  }
  if (track.type === 'audio' && track.monitoring) {
    steps.push({
      id: `${id}-monitoring`,
      operation: 'set_track_monitoring',
      args: { trackId, monitoring: track.monitoring },
    });
    // One armed audio track at most: several would record at once.
    if (mayArm && track.monitoring !== 'off') {
      steps.push({ id: `${id}-arm`, operation: 'set_track_arm', args: { trackId, armed: true } });
    }
  }
  return steps;
}

/** Names the first empty-named scenes; scenes that already have a name are left alone. */
function sceneSteps(names: readonly string[], current: string[]): PlanStepInput[] {
  const steps: PlanStepInput[] = [];
  names.forEach((name, sceneIndex) => {
    if (sceneIndex >= current.length) return;
    const existing = (current[sceneIndex] ?? '').trim();
    if (existing !== '' && !/^\d+$/.test(existing)) return;
    steps.push({
      id: `scene-${String(sceneIndex + 1)}`,
      operation: 'rename_scene',
      args: { sceneIndex, name },
    });
  });
  return steps;
}
