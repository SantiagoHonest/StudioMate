import { StudioMateError } from '@studiomate/contracts';
import { PROFILES, RULES, WRITE_OPERATIONS } from '@studiomate/core';
import * as z from 'zod/v4';
import type { Assistant } from './assistant.js';
import { clientExamples, PROVIDERS } from './connections.js';
import type { OllamaClient } from './ollama.js';
import type { StudioSession } from './session.js';

const none = z.strictObject({});
const requestId = z.strictObject({ requestId: z.string().max(128) });

/**
 * Closed list of what the interface can ask for. There is no generic command, no path and no
 * shell: each entry maps to one method of the session.
 */
export function createMethods(session: StudioSession, assistant: Assistant, ollama: OllamaClient) {
  return {
    status: method(none, () => session.status()),
    connect: method(z.strictObject({ target: z.enum(['simulator', 'ableton']) }), ({ target }) =>
      session.connect(target),
    ),
    disconnect: method(none, () => session.disconnect()),
    studio: method(none, () => session.studio()),
    pairBegin: method(none, () => session.pairBegin()),
    pairFinish: method(z.strictObject({ code: z.string().max(12) }), ({ code }) =>
      session.pairFinish(code),
    ),
    getPolicy: method(none, () => session.getPolicy()),
    setProfile: method(z.strictObject({ profile: z.enum(PROFILES) }), ({ profile }) =>
      session.setProfile(profile),
    ),
    setRule: method(
      z.strictObject({ operation: z.enum(WRITE_OPERATIONS), rule: z.enum(RULES) }),
      ({ operation, rule }) => session.setRule(operation, rule),
    ),
    setTrackLock: method(
      z.strictObject({
        track: z.strictObject({ id: z.string().max(64), name: z.string().max(128) }),
        locked: z.boolean(),
      }),
      ({ track, locked }) => session.setTrackLock(track, locked),
    ),
    lockWrites: method(none, () => session.lockWrites()),
    unlockWrites: method(none, () => session.unlockWrites()),
    execute: method(
      z.strictObject({
        operation: z.string().max(64),
        args: z.record(z.string(), z.unknown()).default({}),
      }),
      ({ operation, args }) => session.execute(operation, args, 'manual'),
    ),
    proposals: method(none, () => session.listProposals()),
    approve: method(requestId, ({ requestId: id }) => session.approve(id)),
    reject: method(requestId, ({ requestId: id }) => {
      session.reject(id);
    }),
    previewPlan: method(
      z.strictObject({
        steps: z
          .array(
            z.strictObject({
              operation: z.string().max(64),
              args: z.record(z.string(), z.unknown()),
            }),
          )
          .max(10),
      }),
      ({ steps }) => session.previewPlan(steps),
    ),
    history: method(none, () => session.getHistory()),
    scriptStatus: method(none, () => session.scriptStatus()),
    installScript: method(none, () => session.installReadOnlyScript()),
    uninstallScript: method(none, () => session.uninstallScript()),
    restoreScript: method(none, () => session.restoreScript()),
    connections: method(none, () => ({ ...clientExamples(), providers: PROVIDERS })),
    ollamaModels: method(none, () => ollama.models()),
    assistantSend: method(
      z.strictObject({ model: z.string().min(1).max(128), text: z.string().min(1).max(2_000) }),
      async ({ model, text }) => {
        const { policy } = session.getPolicy();
        const status = await session.status();
        if (!status.target) throw new StudioMateError('DISCONNECTED', 'Choose a target first');
        return assistant.send(model, text, policy, status.simulated ? 'simulator' : 'live');
      },
    ),
    assistantReset: method(none, () => {
      assistant.reset();
    }),
  };
}

export type Methods = ReturnType<typeof createMethods>;

interface Method {
  run(params: unknown): Promise<unknown>;
}

function method<S extends z.ZodType>(schema: S, action: (params: z.output<S>) => unknown): Method {
  return {
    run(params) {
      const parsed = schema.safeParse(params ?? {});
      if (!parsed.success) {
        return Promise.reject(new StudioMateError('INVALID_ARGUMENTS', 'Invalid parameters'));
      }
      return Promise.resolve().then(() => action(parsed.data));
    },
  };
}

const lineSchema = z.strictObject({
  id: z.int().min(0),
  method: z.string().max(64),
  params: z.unknown().optional(),
});

/** Handles one line from the interface and returns the line to answer with. */
export async function handleLine(methods: Methods, line: string): Promise<string | null> {
  let request: z.output<typeof lineSchema>;
  try {
    request = lineSchema.parse(JSON.parse(line));
  } catch {
    return null; // not ours: ignore rather than echo anything back
  }
  const { id } = request;
  const entry = Object.hasOwn(methods, request.method)
    ? (methods as Record<string, Method>)[request.method]
    : undefined;
  try {
    if (!entry) throw new StudioMateError('UNKNOWN_OPERATION', 'Unknown method');
    return JSON.stringify({ id, ok: true, result: (await entry.run(request.params)) ?? null });
  } catch (error) {
    const known = error instanceof StudioMateError;
    return JSON.stringify({
      id,
      ok: false,
      error: {
        code: known ? error.code : 'INTERNAL',
        message: known ? error.message : 'Unexpected internal error',
      },
    });
  }
}
