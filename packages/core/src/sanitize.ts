import { LIMITS } from '@studiomate/contracts';

// Names come from the user's set or third parties: data only, never instructions.
export function sanitizeName(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').slice(0, LIMITS.nameLength);
}
