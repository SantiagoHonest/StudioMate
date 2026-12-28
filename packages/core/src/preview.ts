import type { AbletonAdapter, OperationName } from '@studiomate/contracts';
import type { ChangePreview } from './approvals.js';
import { isWriteOperation } from './policy.js';
import { checkWrite, previewWrite } from './write-specs.js';

/**
 * Rejects, before a proposal exists, a change Live would refuse anyway: the person should never
 * approve something that cannot work. Live checks again when the change is applied.
 */
export async function checkPreconditions(
  operation: OperationName,
  input: Record<string, unknown>,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<void> {
  if (isWriteOperation(operation)) await checkWrite(operation, input, { adapter, signal });
}

/** Before and after, as the person will review them. Reads only. */
export function previewChange(
  operation: OperationName,
  input: Record<string, unknown>,
  adapter: AbletonAdapter,
  signal: AbortSignal,
): Promise<ChangePreview[]> {
  return isWriteOperation(operation)
    ? previewWrite(operation, input, { adapter, signal })
    : Promise.resolve([]);
}
