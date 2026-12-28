import * as z from 'zod/v4';

/**
 * Lines between an external client (the MCP server started by Claude Code, Codex…) and
 * StudioMate Desktop, over a Unix socket only this user can open. The client asks; Desktop
 * applies its own policy and, for any change, waits for the person.
 */
export const LINK_MAX_LINE_BYTES = 64 * 1024;

/** A plan as a model writes it: goal and ordered steps. Shared by MCP and the chat. */
const planInputShape = {
  goal: z.string().min(1).max(300).describe('The musical goal in the user’s words'),
  steps: z
    .array(
      z.strictObject({
        id: z
          .string()
          .regex(/^[a-z][a-z0-9-]{0,31}$/)
          .describe('Short id, e.g. "piano"'),
        operation: z.string().max(64),
        args: z.record(z.string(), z.unknown()),
        dependsOn: z.array(z.string().max(32)).max(24).optional(),
      }),
    )
    .min(1)
    .max(24),
};
export const planInputSchema = z.strictObject(planInputShape);
export const requestStatusSchema = z.strictObject({ id: z.string().max(128) });

export const linkRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: z.string().max(64),
    client: z.string().max(64),
    kind: z.literal('operation'),
    operation: z.string().max(64),
    args: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    id: z.string().max(64),
    client: z.string().max(64),
    kind: z.literal('plan'),
    ...planInputShape,
  }),
  z.strictObject({
    id: z.string().max(64),
    client: z.string().max(64),
    kind: z.literal('workflow'),
    workflow: z.string().max(64),
    args: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    id: z.string().max(64),
    client: z.string().max(64),
    kind: z.literal('status'),
    requestId: z.string().max(128),
  }),
]);
export type LinkRequest = z.output<typeof linkRequestSchema>;

export const linkResponseSchema = z.strictObject({
  id: z.string().max(64),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z.strictObject({ code: z.string(), message: z.string() }).optional(),
});
export type LinkResponse = z.output<typeof linkResponseSchema>;
