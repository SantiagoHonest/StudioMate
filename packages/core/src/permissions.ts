import { StudioMateError, type Effect, type PermissionMode } from '@studiomate/contracts';

const ALLOWED_EFFECTS: Record<PermissionMode, readonly Effect[]> = {
  'read-only': ['read'],
  // Changes in assisted mode are only proposals until a person approves them.
  assisted: ['read', 'create', 'modify'],
  creative: ['read', 'create', 'modify'],
  administration: ['read', 'administrative'],
};

export function isAllowed(mode: PermissionMode, effect: Effect): boolean {
  return ALLOWED_EFFECTS[mode].includes(effect);
}

/**
 * Approval channel for destructive actions. It must reach a human directly:
 * nothing the model sends can satisfy it.
 */
export type ConfirmDestructive = (operation: string) => Promise<boolean>;

export const denyDestructive: ConfirmDestructive = () => Promise.resolve(false);

/** Gate for destructive operations: a writing mode AND an explicit human approval. */
export async function assertConfirmed(
  mode: PermissionMode,
  operation: string,
  confirmDestructive: ConfirmDestructive = denyDestructive,
): Promise<void> {
  if ((mode !== 'creative' && mode !== 'assisted') || !(await confirmDestructive(operation))) {
    throw new StudioMateError('CONFIRMATION_REQUIRED', 'The user did not confirm this action');
  }
}
