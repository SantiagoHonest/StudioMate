import * as z from 'zod/v4';

const workflowSchema = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        operation: z.string(),
        args: z.record(z.string(), z.unknown()).default({}),
      }),
    )
    .min(1)
    .max(100),
});

export type Step = z.output<typeof workflowSchema>['steps'][number];

/** A workflow is pure data: a list of typed operations, never code. */
export function parseWorkflow(source: string): Step[] {
  return workflowSchema.parse(JSON.parse(source)).steps;
}
