import { OPERATIONS, clipWorkflowSchema, sessionWorkflowSchema } from '@studiomate/contracts';
import type { WriteOperation } from '@studiomate/core';
import * as z from 'zod/v4';
import type { ToolSpec } from './providers.js';

export const PLAN_TOOL = 'propose_plan';
export const SESSION_TOOL = 'prepare_session';
export const CLIP_TOOL = 'prepare_clip';

interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  anyOf?: JsonSchema[];
  minimum?: number;
  exclusiveMinimum?: number;
  maximum?: number;
}

/**
 * The only change tool the chat model gets. Every change, even a single one, becomes a plan the
 * person reviews in one card. Arguments are described as one compact line per operation, so the
 * tool fits in a local model's context; the core validates every step again and explains errors.
 */
export function planToolSpec(writes: readonly WriteOperation[]): ToolSpec {
  return {
    name: PLAN_TOOL,
    description: [
      'Proposes the changes the person asked for as ONE ordered plan, even a single change.',
      'The person reviews and approves it in StudioMate; nothing changes before that.',
      'Each step is {"id": short id, "operation": name, "args": {…}}. Operations and their args',
      '(? = optional):',
      ...writes.map(signature),
      'To use what an earlier step creates, write {"$ref":"<step id>.trackId"} as trackId',
      '(after create_midi_track or create_audio_track) or {"$ref":"<step id>.sceneIndex"} as',
      'slotIndex (after create_scene).',
    ].join('\n'),
    parameters: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'The goal in the person’s words' },
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short id: lowercase letters, digits, "-"' },
              operation: { type: 'string', enum: [...writes] },
              args: { type: 'object', description: 'Arguments of the operation' },
            },
            required: ['id', 'operation', 'args'],
          },
        },
      },
      required: ['goal', 'steps'],
    },
  };
}

/** Flat values for a new composition session; the core builds the plan from them. */
export function sessionToolSpec(): ToolSpec {
  return {
    name: SESSION_TOOL,
    description:
      'Prepares a composition session as one plan the person approves: optional tempo, new MIDI tracks by name, an optional empty clip of N bars in scene 1 of each new track, and optionally one new track armed to play. Existing material is never changed.',
    parameters: toolParameters(sessionWorkflowSchema),
  };
}

export function clipToolSpec(): ToolSpec {
  return {
    name: CLIP_TOOL,
    description:
      'Writes a chord progression into a new clip of an existing MIDI track, as one plan the person approves: optionally loads a native instrument if the track has none, creates the clip in the first empty scene, writes the chords and can launch it. Give chord names only; StudioMate computes the notes. Existing clips and instruments are never changed.',
    parameters: toolParameters(clipWorkflowSchema),
  };
}

/** One operation as a line, e.g. "create_empty_midi_clip(trackId, slotIndex: 0–…, lengthBars: 1–64, name?)". */
export function signature(operation: WriteOperation): string {
  const schema = toolParameters(OPERATIONS[operation].input) as JsonSchema;
  const required = new Set(schema.required ?? []);
  const args = Object.entries(schema.properties ?? {}).map(
    ([name, property]) => `${name}${required.has(name) ? '' : '?'}${typeOf(property)}`,
  );
  return `- ${operation}(${args.join(', ')})`;
}

function typeOf(property: JsonSchema): string {
  if (property.enum) return `: ${property.enum.join('|')}`;
  if (property.anyOf)
    return `: ${property.anyOf.map((option) => typeOf(option).slice(2)).join(' or ')}`;
  if (property.type === 'integer' || property.type === 'number') return `: ${rangeOf(property)}`;
  if (property.type === 'boolean') return ': true|false';
  if (property.type === 'array' && property.items?.properties) {
    return `: [{${Object.keys(property.items.properties).join(', ')}}]`;
  }
  if (property.type === 'array') return ': [string]';
  return '';
}

function rangeOf({ type, minimum: inclusive, exclusiveMinimum, maximum }: JsonSchema): string {
  const word = type === 'integer' ? 'integer' : 'number';
  const minimum = inclusive ?? exclusiveMinimum;
  const huge = maximum !== undefined && maximum > 1e6;
  if (minimum === undefined && (maximum === undefined || huge)) return word;
  if (maximum === undefined || huge) return `${word} ≥ ${String(minimum)}`;
  return `${word} ${String(minimum ?? '')}–${String(maximum)}`;
}

/** JSON schema of an operation's input as a tool parameter list, without requestId. */
export function toolParameters(input: z.ZodType): Record<string, unknown> {
  // "input": arguments with a default are optional for whoever writes them.
  const schema = z.toJSONSchema(input, { io: 'input' }) as Record<string, unknown>;
  const properties = { ...(schema.properties as Record<string, unknown> | undefined) };
  delete properties.requestId;
  const required = Array.isArray(schema.required)
    ? (schema.required as string[]).filter((key) => key !== 'requestId')
    : [];
  return { ...schema, properties, required };
}
