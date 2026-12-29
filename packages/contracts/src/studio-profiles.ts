/**
 * Musical profiles and session templates (Prompt 07 §11–12). Plain data: each role lists
 * native Live sounds to look for, best first; the template uses the first one this Live has
 * and says which ones are missing. Nothing here installs or buys anything.
 */
import * as z from 'zod/v4';
import { LAUNCH_QUANTIZATIONS, type LaunchQuantization } from './live.js';
import { LIMITS } from './operations.js';

export const SOUND_ROLES = ['piano', 'keys', 'pad', 'bass', 'lead', 'drums', 'texture'] as const;
export type SoundRole = (typeof SOUND_ROLES)[number];

export interface MusicalProfile {
  id: string;
  name: string;
  tempo: { min: number; max: number; default: number };
  launchQuantization: LaunchQuantization;
  /** Browser searches per role, tried in order (native Live first; plugins never loaded). */
  sounds: Partial<Record<SoundRole, string[]>>;
}

export const MUSICAL_PROFILES = [
  {
    id: 'piano-intimo',
    name: 'Piano íntimo',
    tempo: { min: 50, max: 90, default: 66 },
    launchQuantization: '1 bar',
    sounds: {
      piano: ['Grand Piano', 'Piano', 'Keys'],
      pad: ['Pad', 'Strings'],
      texture: ['Ambient', 'Texture'],
    },
  },
  {
    id: 'minimalismo-neoclasico',
    name: 'Minimalismo neoclásico',
    tempo: { min: 60, max: 110, default: 80 },
    launchQuantization: '1 bar',
    sounds: {
      piano: ['Grand Piano', 'Piano'],
      keys: ['Celesta', 'Mallet', 'Keys'],
      pad: ['Strings', 'Pad'],
    },
  },
  {
    id: 'piano-mecanico',
    name: 'Piano mecánico',
    tempo: { min: 90, max: 140, default: 112 },
    launchQuantization: '1/4',
    sounds: { piano: ['Piano', 'Keys'], keys: ['Mallet', 'Bell'], drums: ['Kit', 'Drum Rack'] },
  },
  {
    id: 'electronica-organica',
    name: 'Electrónica orgánica',
    tempo: { min: 90, max: 124, default: 108 },
    launchQuantization: '1 bar',
    sounds: {
      keys: ['Electric Piano', 'Keys'],
      bass: ['Drift', 'Bass'],
      pad: ['Drift', 'Pad'],
      drums: ['Kit', 'Drum Rack'],
      texture: ['Texture', 'Ambient'],
    },
  },
  {
    id: 'ambient',
    name: 'Ambient',
    tempo: { min: 50, max: 90, default: 70 },
    launchQuantization: '2 bars',
    sounds: { pad: ['Pad', 'Drift'], texture: ['Texture', 'Ambient'], keys: ['Keys', 'Bell'] },
  },
  {
    id: 'electronica-ritmica',
    name: 'Electrónica rítmica',
    tempo: { min: 110, max: 135, default: 122 },
    launchQuantization: '1 bar',
    sounds: {
      drums: ['Kit', 'Drum Rack'],
      bass: ['Bass', 'Drift'],
      lead: ['Lead', 'Drift'],
      pad: ['Pad', 'Drift'],
    },
  },
  {
    id: 'acid-house',
    name: 'Acid y house',
    tempo: { min: 118, max: 130, default: 124 },
    launchQuantization: '1 bar',
    sounds: {
      drums: ['909', 'House Kit', 'Kit'],
      bass: ['Acid', 'Bass', 'Drift'],
      keys: ['Organ', 'Keys'],
      pad: ['Pad', 'Drift'],
    },
  },
  {
    id: 'improvisacion-libre',
    name: 'Improvisación libre',
    tempo: { min: 40, max: 200, default: 90 },
    launchQuantization: 'none',
    sounds: { keys: ['Keys', 'Piano'], texture: ['Texture', 'Pad'], drums: ['Kit', 'Drum Rack'] },
  },
] as const satisfies readonly MusicalProfile[];

export type MusicalProfileId = (typeof MUSICAL_PROFILES)[number]['id'];
export const MUSICAL_PROFILE_IDS = MUSICAL_PROFILES.map((profile) => profile.id) as [
  MusicalProfileId,
  ...MusicalProfileId[],
];

export interface TemplateTrack {
  name: string;
  type: 'midi' | 'audio';
  role?: SoundRole;
  /** Monitoring for audio tracks; only the first audio track is armed. */
  monitoring?: 'in' | 'auto' | 'off';
  /** A step the person does by hand (a plugin StudioMate does not load). */
  manual?: string;
}

export interface SessionTemplate {
  id: string;
  name: string;
  profile: MusicalProfileId;
  metronome: boolean;
  /** In priority order: with fewer free tracks, the last ones are left out. */
  tracks: TemplateTrack[];
  scenes: string[];
  notes: string[];
}

export const SESSION_TEMPLATES = [
  {
    id: 'free-sketch',
    name: 'Free Sketch',
    profile: 'improvisacion-libre',
    metronome: true,
    tracks: [
      { name: 'Idea', type: 'midi', role: 'keys' },
      { name: 'Ritmo', type: 'midi', role: 'drums' },
      { name: 'Textura', type: 'midi', role: 'texture' },
      { name: 'Grabación', type: 'audio', monitoring: 'auto' },
    ],
    scenes: [],
    notes: ['Para bocetar: graba en clips de Session y quédate con lo que funcione.'],
  },
  {
    id: 'organic-piano',
    name: 'Organic Piano',
    profile: 'piano-intimo',
    metronome: false,
    tracks: [
      { name: 'Piano', type: 'midi', role: 'piano' },
      { name: 'Cuerdas', type: 'midi', role: 'pad' },
      { name: 'Ambiente', type: 'midi', role: 'texture' },
      { name: 'Piano audio', type: 'audio', monitoring: 'auto' },
    ],
    scenes: ['Intro', 'Tema', 'Desarrollo', 'Final'],
    notes: [
      'Yamaha NP-32: toca por USB-MIDI en la pista «Piano»; «Piano audio» es para grabar su salida por la IXO22.',
    ],
  },
  {
    id: 'electronic-live',
    name: 'Electronic Live',
    profile: 'electronica-ritmica',
    metronome: false,
    tracks: [
      { name: 'Drums', type: 'midi', role: 'drums' },
      { name: 'Bass', type: 'midi', role: 'bass' },
      { name: 'Lead', type: 'midi', role: 'lead' },
      { name: 'Pad', type: 'midi', role: 'pad' },
      { name: 'Loop audio', type: 'audio', monitoring: 'auto' },
    ],
    scenes: ['Intro', 'A', 'B', 'Break'],
    notes: [
      'Launchkey Mini MK3: lanza escenas y clips desde sus pads (su propio script, que StudioMate no toca).',
    ],
  },
  {
    id: 'synthmate-studio',
    name: 'SynthMate Studio',
    profile: 'electronica-organica',
    metronome: false,
    tracks: [
      {
        name: 'SynthMate MIDI',
        type: 'midi',
        manual:
          'En su entrada MIDI elige el puerto IAC «SynthMate» (ver la guía de sincronización).',
      },
      {
        name: 'Surge XT',
        type: 'midi',
        manual: 'Arrastra Surge XT (Plug-ins › VST3) a la pista «Surge XT».',
      },
      { name: 'SynthMate audio', type: 'audio', monitoring: 'off' },
      { name: 'Referencia', type: 'audio', monitoring: 'off' },
    ],
    scenes: [],
    notes: [
      'Sincroniza el tempo con Ableton Link (activa Link en Live y en SynthMate): sin cables ni drivers.',
      '«SynthMate audio» graba la salida de SynthMate por la IXO22 con la monitorización apagada, para no oírla dos veces ni crear realimentación.',
    ],
  },
] as const satisfies readonly SessionTemplate[];

export type SessionTemplateId = (typeof SESSION_TEMPLATES)[number]['id'];
export const SESSION_TEMPLATE_IDS = SESSION_TEMPLATES.map((template) => template.id) as [
  SessionTemplateId,
  ...SessionTemplateId[],
];

export const templateWorkflowSchema = z.strictObject({
  template: z
    .enum(SESSION_TEMPLATE_IDS)
    .describe('free-sketch, organic-piano, electronic-live or synthmate-studio'),
  profile: z
    .enum(MUSICAL_PROFILE_IDS)
    .optional()
    .describe('Musical profile; by default the template’s own'),
  tempo: z.number().min(LIMITS.tempo.min).max(LIMITS.tempo.max).optional(),
  launchQuantization: z.enum(LAUNCH_QUANTIZATIONS).optional(),
});
export type TemplateWorkflow = z.output<typeof templateWorkflowSchema>;
