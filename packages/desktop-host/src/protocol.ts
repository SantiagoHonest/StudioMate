import { StudioMateError } from '@studiomate/contracts';
import { PROFILES, RULES, WRITE_OPERATIONS, type ImportChoices } from '@studiomate/core';
import * as z from 'zod/v4';
import type { Assistant } from './assistant.js';
import { clientExamples } from './connections.js';
import { detectClientConfigs, testExternalLink } from './integrations.js';
import { performanceSchema } from './performance.js';
import { SHARE_LEVELS } from './provider-settings.js';
import { PROVIDER_IDS } from './providers.js';
import type { StudioSession } from './session.js';
import { listCandidates, previewImport, startImport, summaryOf } from './synthmate-import.js';

const none = z.strictObject({});
const requestId = z.strictObject({ requestId: z.string().max(128) });
const planId = z.strictObject({ planId: z.string().max(64) });
/** Added by the app from the keychain for this one call; the host never stores it. */
const credential = z.strictObject({
  key: z.string().max(512),
  baseUrl: z.string().max(256).nullable().optional(),
});

const withoutUndefined = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

/** A SynthMate package the person chose: the only path the interface ever sends. */
const smxPath = z
  .string()
  .min(2)
  .max(1024)
  .regex(/\.smx$/i);
const importChoices = z.strictObject({
  mode: z.enum(['sound', 'editing', 'hybrid']),
  layers: z.record(z.string().max(40), z.enum(['audio', 'midi', 'both', 'skip'])).optional(),
  midiSources: z.record(z.string().max(40), z.enum(['performed', 'written'])).optional(),
  locators: z.boolean().optional(),
  sectionScenes: z.boolean().optional(),
  mixReference: z.boolean().optional(),
});

/**
 * Closed list of what the interface can ask for. There is no generic command and no shell;
 * the only path is a chosen .smx package. Each entry maps to one method of the session.
 */
export function createMethods(session: StudioSession, assistant: Assistant) {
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
    emergencyStop: method(none, () => session.emergencyStop()),
    execute: method(
      z.strictObject({
        operation: z.string().max(64),
        args: z.record(z.string(), z.unknown()).default({}),
      }),
      ({ operation, args }) => session.execute(operation, args, 'manual'),
    ),
    trackDetails: method(z.strictObject({ trackId: z.string().max(64) }), ({ trackId }) =>
      session.trackDetails(trackId),
    ),
    grant: method(
      z.strictObject({
        operations: z.array(z.enum(WRITE_OPERATIONS)).min(1).max(WRITE_OPERATIONS.length),
        minutes: z.int().min(1).max(240).nullable(),
      }),
      ({ operations, minutes }) => session.grant(operations, minutes),
    ),
    revokeGrant: method(z.strictObject({ id: z.string().max(64) }), ({ id }) =>
      session.revokeGrant(id),
    ),
    proposals: method(none, () => session.listProposals()),
    approve: method(requestId, ({ requestId: id }) => session.approve(id)),
    reject: method(requestId, ({ requestId: id }) => {
      session.reject(id);
    }),
    plans: method(none, () => session.listPlans()),
    planEdit: method(
      z.strictObject({
        planId: z.string().max(64),
        stepId: z.string().max(64),
        args: z.record(z.string().max(64), z.unknown()).optional(),
        excluded: z.boolean().optional(),
      }),
      ({ planId, stepId, args, excluded }) =>
        session.editPlan(planId, {
          stepId,
          ...(args ? { args } : {}),
          ...(excluded === undefined ? {} : { excluded }),
        }),
    ),
    planRefresh: method(planId, ({ planId: id }) => session.refreshPlan(id)),
    planApprove: method(
      z.strictObject({ planId: z.string().max(64), fingerprint: z.string().max(128) }),
      ({ planId: id, fingerprint }) => session.approvePlan(id, fingerprint),
    ),
    planResume: method(planId, ({ planId: id }) => session.resumePlan(id)),
    planCancel: method(planId, ({ planId: id }) => {
      session.cancelPlan(id);
    }),
    history: method(none, () => session.getHistory()),
    scriptStatus: method(none, () => session.scripts.status()),
    scriptInstall: method(z.strictObject({ withWrites: z.boolean() }), ({ withWrites }) =>
      session.scripts.install(withWrites),
    ),
    scriptUninstall: method(none, () => session.scripts.uninstall()),
    scriptRestore: method(z.strictObject({ backup: z.string().max(64).optional() }), ({ backup }) =>
      session.scripts.restore(backup),
    ),
    connections: method(none, () => clientExamples()),
    integrationsStatus: method(none, () => ({
      configs: detectClientConfigs(),
      clients: session.recentExternalClients(),
    })),
    integrationTest: method(none, () => testExternalLink(session.directory)),
    soundEntries: method(none, () => session.soundEntries()),
    soundSwitch: method(
      z.strictObject({ entryId: z.string().max(80), side: z.enum(['A', 'B']) }),
      ({ entryId, side }) => session.soundSwitch(entryId, side),
    ),
    smxCandidates: method(none, () => listCandidates()),
    smxPreview: method(
      z.strictObject({ path: smxPath, choices: importChoices }),
      async ({ path, choices }) => {
        const { inspection, plan } = await previewImport(
          session,
          path,
          withoutUndefined(choices) as ImportChoices,
        );
        return {
          inspection: summaryOf(inspection),
          plan: { ...plan.facts, steps: plan.steps.length },
        };
      },
    ),
    smxImport: method(
      z.strictObject({ path: smxPath, choices: importChoices }),
      async ({ path, choices }) => {
        const { plan, folder } = await startImport(
          session,
          path,
          withoutUndefined(choices) as ImportChoices,
        );
        return { planId: plan.id, folder };
      },
    ),
    assistantSettings: method(none, () => assistant.getSettings()),
    providerUpdate: method(
      z.strictObject({
        provider: z.enum(PROVIDER_IDS),
        enabled: z.boolean().optional(),
        share: z.enum(SHARE_LEVELS).optional(),
        model: z.string().max(128).nullable().optional(),
        acceptCost: z.boolean().optional(),
      }),
      ({ provider, ...change }) => assistant.updateProvider(provider, withoutUndefined(change)),
    ),
    providerSelect: method(z.strictObject({ provider: z.enum(PROVIDER_IDS) }), ({ provider }) =>
      assistant.select(provider),
    ),
    providerModels: method(
      z.strictObject({ provider: z.enum(PROVIDER_IDS), credential: credential.optional() }),
      ({ provider, credential: key }) => assistant.models(provider, key),
    ),
    assistantSend: method(
      z.strictObject({
        provider: z.enum(PROVIDER_IDS),
        model: z.string().min(1).max(128),
        text: z.string().min(1).max(4_000),
        turnId: z.string().max(64),
        trackId: z.string().max(64).nullable().optional(),
        credential: credential.optional(),
        force: z.boolean().optional(),
      }),
      async (request) => {
        const status = await session.status();
        if (!status.target) throw new StudioMateError('DISCONNECTED', 'Choose a target first');
        return assistant.send(request);
      },
    ),
    assistantCancel: method(none, () => {
      assistant.cancel();
    }),
    assistantReset: method(none, () => {
      assistant.reset();
    }),
    performanceGet: method(none, () => assistant.getPerformance()),
    performanceSet: method(performanceSchema.partial(), (change) =>
      assistant.updatePerformance(withoutUndefined(change)),
    ),
    localModelUnload: method(none, () => assistant.unloadLocalModel()),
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
      // An action that returns nothing still answers: the interface reads null as a failure.
      return Promise.resolve()
        .then(() => action(parsed.data))
        .then((result) => (result === undefined ? { ok: true } : result));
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
