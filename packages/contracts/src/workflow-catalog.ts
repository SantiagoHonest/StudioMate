import { templateWorkflowSchema } from './studio-profiles.js';
import type * as z from 'zod/v4';
import type { OperationName } from './operations.js';
import {
  analyzeClipWorkflowSchema,
  clipWorkflowSchema,
  compareClipsWorkflowSchema,
  humanizeWorkflowSchema,
  instrumentTrackWorkflowSchema,
  loopingWorkflowSchema,
  organizeWorkflowSchema,
  performanceWorkflowSchema,
  progressionWorkflowSchema,
  rhythmWorkflowSchema,
  sceneVariationWorkflowSchema,
  sessionWorkflowSchema,
  signalChainWorkflowSchema,
  variationsWorkflowSchema,
} from './workflows.js';
import { soundWorkflowSchema } from './sound-design.js';

/**
 * Every workflow declares what it is for and what it may do. A plan workflow only reads Live,
 * computes the steps and proposes them as one plan the person approves; a read workflow only
 * answers. The model fills flat values; notes, voicings and references come from the core.
 */
export interface WorkflowDeclaration {
  title: string;
  /** For the model, in English like the operation tools. */
  description: string;
  kind: 'plan' | 'read';
  input: z.ZodObject;
  /** Operations its plan may contain (none for read workflows). */
  produces: OperationName[];
  /** Checked before proposing; a failure is explained, nothing is guessed. */
  preconditions: string[];
  /** How the result is checked after it runs. */
  verification: string;
  /** What happens if a step fails. */
  failure: string;
  /** What to suggest when it cannot run. */
  alternatives: string[];
  /** Words in a request that make this workflow relevant (Spanish and English, lowercase). */
  keywords: string[];
}

const PLAN_FAILURE =
  'The plan stops at the failed step; done steps stay and the card offers to continue after checking the set.';
const PLAN_VERIFICATION =
  'Each step is confirmed by Live; the plan card shows every step done or why it stopped.';

export const WORKFLOWS = {
  prepare_session: {
    title: 'Prepare a session',
    description:
      'Prepares a composition session as one plan the person approves: optional tempo, new MIDI tracks by name, an optional empty clip of N bars in scene 1 of each new track, and optionally one new track armed to play. Existing material is never changed.',
    kind: 'plan',
    input: sessionWorkflowSchema,
    produces: ['set_tempo', 'create_midi_track', 'create_empty_midi_clip', 'set_track_arm'],
    preconditions: ['Transport stopped', 'Track limit of the edition (Lite: 8)'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['propose_plan with the same steps'],
    keywords: ['sesión', 'session', 'pistas', 'tracks', 'bpm', 'tempo', 'prepara', 'prepare'],
  },
  prepare_clip: {
    title: 'Chord clip',
    description:
      'Writes a chord progression into a new clip of an existing MIDI track, as one plan the person approves: optionally loads a native instrument if the track has none, creates the clip in the first empty scene, writes the chords and can launch it. Give chord names only; StudioMate computes the notes. Existing clips and instruments are never changed.',
    kind: 'plan',
    input: clipWorkflowSchema,
    produces: ['load_instrument', 'create_empty_midi_clip', 'add_notes_to_clip', 'fire_clip'],
    preconditions: [
      'The track exists and is MIDI',
      'A free scene on the track',
      'Transport stopped for loading',
    ],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['prepare_chord_progression for keys, numerals and voicings'],
    keywords: ['acordes', 'chords', 'clip', 'progresión', 'progression'],
  },
  prepare_chord_progression: {
    title: 'Chord progression',
    description:
      'Writes an original chord progression into a new clip, voiced by StudioMate with smooth voice leading: in a key, from chord names, Roman numerals (["i7","iv7","V7"]) or a mood. Goes to a free scene of an existing MIDI track or to a new track, optionally loading a native instrument. Options: sevenths, bars per chord, voicing (voice-led, close, open), rhythm (block, pulse, arpeggio), bass. Never changes existing clips.',
    kind: 'plan',
    input: progressionWorkflowSchema,
    produces: [
      'create_midi_track',
      'load_instrument',
      'create_empty_midi_clip',
      'add_notes_to_clip',
      'fire_clip',
    ],
    preconditions: [
      'A readable key and chords',
      'A free scene (or a new track)',
      'At most 256 notes',
    ],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: [
      'prepare_clip with plain chord names',
      'Fewer bars or block rhythm if too many notes',
    ],
    keywords: [
      'progresión',
      'progression',
      'acordes',
      'chords',
      'armonía',
      'harmony',
      'séptima',
      'seventh',
      'voicing',
      'voces',
      'tonalidad',
      'key',
      'menor',
      'mayor',
      'minor',
      'major',
    ],
  },
  create_rhythm_pattern: {
    title: 'Beat',
    description:
      'Writes an original drum beat into a new clip for a Drum Rack (C1 kick, D1 snare, D#1 clap, F#1 hat, A#1 open hat, G#1 percussion): style four-on-floor, broken, half-time or sparse, bars, density, swing, and a variation in the last bar of every phrase. Goes to an existing MIDI track or a new one (which tries to load a native kit). Same seed, same beat.',
    kind: 'plan',
    input: rhythmWorkflowSchema,
    produces: [
      'create_midi_track',
      'load_instrument',
      'create_empty_midi_clip',
      'add_notes_to_clip',
      'fire_clip',
    ],
    preconditions: ['4/4', 'A free scene (or a new track)', 'At most 256 notes'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['Fewer bars or lower density if too many notes'],
    keywords: [
      'beat',
      'ritmo',
      'rhythm',
      'batería',
      'drums',
      'bombo',
      'kick',
      'percusión',
      'percussion',
      'groove',
      'patrón',
      'pattern',
    ],
  },
  humanize_clip: {
    title: 'Humanize a copy',
    description:
      'Writes a humanized copy of a MIDI clip into a free scene of the same track: small timing, velocity and length deviations (subtle, natural or loose), chords kept together, same notes. The original is never changed.',
    kind: 'plan',
    input: humanizeWorkflowSchema,
    produces: ['create_empty_midi_clip', 'add_notes_to_clip', 'transform_clip_copy'],
    preconditions: ['A MIDI clip in that scene', 'A free scene on the track'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['transform_clip_copy with humanizeTiming'],
    keywords: [
      'humaniza',
      'humanize',
      'natural',
      'menos robótico',
      'robotic',
      'groove',
      'feel',
      'tocado',
    ],
  },
  create_clip_variations: {
    title: 'Clip variations',
    description:
      'Writes 1–4 variations of a MIDI clip (rhythmic, melodic, density or register), each as a new clip: in new scenes (default) or in free scenes of the same track. Comparable alternatives; the original is never changed.',
    kind: 'plan',
    input: variationsWorkflowSchema,
    produces: ['create_scene', 'create_empty_midi_clip', 'add_notes_to_clip'],
    preconditions: ['A MIDI clip of whole bars', 'Free scenes (or the scene limit of the edition)'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['duplicate_clip, then edit by hand'],
    keywords: [
      'variación',
      'variaciones',
      'variation',
      'variations',
      'alternativa',
      'alternative',
      'versión',
      'version',
    ],
  },
  create_scene_variation: {
    title: 'Lighter scene',
    description:
      'Adds a new scene that is a lower-density version of another: MIDI clips keep their strongest notes (density 0.2–0.9), audio clips are copied as they are. Works on every clip of the scene: no track is needed. The original scene is never changed.',
    kind: 'plan',
    input: sceneVariationWorkflowSchema,
    produces: ['create_scene', 'create_empty_midi_clip', 'add_notes_to_clip', 'duplicate_clip'],
    preconditions: ['The scene has clips', 'The scene limit of the edition (Lite: 16)'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['duplicate_scene, then mute parts by hand'],
    keywords: ['escena', 'scene', 'densidad', 'density', 'ligera', 'lighter', 'menos', 'breakdown'],
  },
  prepare_instrument_track: {
    title: 'Instrument track',
    description:
      'Creates a MIDI track with a native instrument or sound, optionally an empty clip, and arms it to play.',
    kind: 'plan',
    input: instrumentTrackWorkflowSchema,
    produces: ['create_midi_track', 'load_instrument', 'create_empty_midi_clip', 'set_track_arm'],
    preconditions: ['The instrument exists in the Live library', 'Track limit of the edition'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['search_library to choose another sound'],
    keywords: ['instrumento', 'instrument', 'pista nueva', 'new track', 'sonido', 'sound'],
  },
  organize_session: {
    title: 'Organize tracks',
    description:
      'Colours tracks by role found in their names and instruments (drums, bass, pads, keys, synths, vocals, fx). Changes colours only.',
    kind: 'plan',
    input: organizeWorkflowSchema,
    produces: ['set_track_color'],
    preconditions: ['Tracks with recognisable names or instruments'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['set_track_color one by one'],
    keywords: ['organiza', 'organize', 'colores', 'colors', 'ordena'],
  },
  prepare_template: {
    title: 'Session template',
    description:
      'Prepares a session from a template: free-sketch (sketching), organic-piano (piano, strings, ambience), electronic-live (drums, bass, lead, pad) or synthmate-studio (working next to SynthMate). Uses only the native sounds this Live has, fits the free tracks, never touches existing material and is not a saved .als: save it from Live as a template. Needs Remote Script 0.4.',
    kind: 'plan',
    input: templateWorkflowSchema,
    produces: [
      'set_tempo',
      'set_metronome',
      'set_launch_quantization',
      'create_midi_track',
      'create_audio_track',
      'load_instrument',
      'set_track_monitoring',
      'set_track_arm',
      'rename_scene',
    ],
    preconditions: [
      'Remote Script 0.4',
      'Transport stopped (new tracks, tempo)',
      'Track limit of the edition (Lite: 8)',
    ],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: [
      'prepare_session for named MIDI tracks only',
      'Save the result in Live with File › Save Live Set As Template',
    ],
    keywords: [
      'plantilla',
      'template',
      'sketch',
      'boceto',
      'piano',
      'electrónica',
      'electronic',
      'synthmate',
      'empezar',
      'sesión nueva',
    ],
  },
  prepare_looping_session: {
    title: 'Looping session',
    description:
      'Gets Session View ready to record loops with native Live only: new audio and/or MIDI looper tracks (monitoring auto, the first one armed), launch quantization, metronome and tempo. Recording and timing stay with the person (Live, a controller or a footswitch): never automatic. Needs Remote Script 0.4.',
    kind: 'plan',
    input: loopingWorkflowSchema,
    produces: [
      'set_tempo',
      'set_metronome',
      'set_launch_quantization',
      'create_audio_track',
      'create_midi_track',
      'load_instrument',
      'set_track_monitoring',
      'set_track_arm',
    ],
    preconditions: [
      'Remote Script 0.4',
      'Transport stopped (new tracks, tempo)',
      'Track limit of the edition (Lite: 8)',
    ],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['prepare_session for MIDI tracks only', 'SynthMate for its own looper'],
    keywords: ['loop', 'looping', 'looper', 'bucle', 'bucles', 'capas', 'layers', 'grabar en vivo'],
  },
  prepare_performance_session: {
    title: 'Ready to play live',
    description:
      'Gets an existing set ready to play live: launch quantization, metronome, names for scenes 1, 2, 3…, Arrangement markers and one armed track. Never deletes or moves material; the «Parar todo» button in the app stops everything. Needs Remote Script 0.4.',
    kind: 'plan',
    input: performanceWorkflowSchema,
    produces: [
      'set_launch_quantization',
      'set_metronome',
      'rename_scene',
      'add_locator',
      'set_track_arm',
    ],
    preconditions: ['Remote Script 0.4', 'Transport stopped for markers', 'The scenes exist'],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['rename_scene and add_locator one by one'],
    keywords: [
      'directo',
      'en vivo',
      'live set',
      'concierto',
      'actuación',
      'actuacion',
      'performance',
      'escenas',
      'marcadores',
      'locators',
      'markers',
    ],
  },
  shape_sound: {
    title: 'Shape a sound',
    description:
      'Turns a sound intent (brighter, darker, softer-attack, more-space, longer-tail, more-drive…) into at most 4 small parameter changes on the devices of one track, each within its range and moving at most 5/10/20 % of it (subtle/medium/clear). The card shows every value before and after; switches and unknown parameters are never touched.',
    kind: 'plan',
    input: soundWorkflowSchema,
    produces: ['set_device_parameter'],
    preconditions: [
      'The track has native devices that expose a matching parameter',
      'The parameter is not already at its limit',
    ],
    verification: PLAN_VERIFICATION,
    failure: PLAN_FAILURE,
    alternatives: ['get_device_parameters, then set_device_parameter one by one'],
    keywords: [
      'brillante',
      'bright',
      'oscuro',
      'dark',
      'ataque',
      'attack',
      'espacio',
      'reverb',
      'cola',
      'tail',
      'saturación',
      'drive',
      'sonido',
      'sound',
      'timbre',
      'filtro',
      'filter',
    ],
  },
  analyze_clip: {
    title: 'Analyze a clip',
    description:
      'Reads the notes of a MIDI clip and estimates its key, chords per window (with alternatives when ambiguous), Roman numerals and how chords connect. Read-only; estimates, not a score.',
    kind: 'read',
    input: analyzeClipWorkflowSchema,
    produces: [],
    preconditions: ['A MIDI clip in that scene'],
    verification: 'Read-only: nothing to verify in the set.',
    failure: 'Says which clip or track was not found.',
    alternatives: ['get_clip_notes for the raw notes'],
    keywords: [
      'analiza',
      'analyze',
      'acordes',
      'chords',
      'tonalidad',
      'key',
      'qué notas',
      'armonía',
      'harmony',
    ],
  },
  compare_clips: {
    title: 'Compare clips',
    description:
      'Compares two MIDI clips: notes, density, register and rhythmic similarity. Read-only.',
    kind: 'read',
    input: compareClipsWorkflowSchema,
    produces: [],
    preconditions: ['Two MIDI clips'],
    verification: 'Read-only: nothing to verify in the set.',
    failure: 'Says which clip or track was not found.',
    alternatives: ['analyze_clip on each'],
    keywords: ['compara', 'compare', 'diferencia', 'difference'],
  },
  inspect_signal_chain: {
    title: 'Signal chain',
    description:
      "Lists a track's devices in order with their first parameters as Live shows them, and its mixer. Read-only.",
    kind: 'read',
    input: signalChainWorkflowSchema,
    produces: [],
    preconditions: ['The track exists'],
    verification: 'Read-only: nothing to verify in the set.',
    failure: 'Says which track was not found.',
    alternatives: ['get_track_details and get_device_parameters'],
    keywords: [
      'cadena',
      'chain',
      'efectos',
      'effects',
      'dispositivos',
      'devices',
      'plugins',
      'parámetros',
      'parameters',
    ],
  },
} as const satisfies Record<string, WorkflowDeclaration>;

export type WorkflowName = keyof typeof WORKFLOWS;

export const isWorkflowName = (name: string): name is WorkflowName =>
  Object.hasOwn(WORKFLOWS, name);
