export type ErrorCode =
  | 'INVALID_ARGUMENTS'
  | 'UNKNOWN_OPERATION'
  | 'PERMISSION_DENIED'
  /** Writing to real Live needs StudioMate Desktop paired with it (never paired, or lost). */
  | 'NOT_PAIRED'
  /** The person switched writing off with the lock. */
  | 'WRITES_LOCKED'
  /** Live opened another set or restarted since this was reviewed: review it again. */
  | 'SESSION_CHANGED'
  | 'CONFIRMATION_REQUIRED'
  | 'APPROVAL_REQUIRED'
  | 'UNSUPPORTED'
  | 'LIMIT_EXCEEDED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  /** Another change is waiting for the person's decision. */
  | 'BUSY'
  | 'RATE_LIMITED'
  | 'DISCONNECTED'
  /** Live is busy with a long change (loading an instrument…): nothing failed, try later. */
  | 'LIVE_BUSY'
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'OUTCOME_UNKNOWN'
  | 'INTERNAL';

export class StudioMateError extends Error {
  override readonly name = 'StudioMateError';

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
