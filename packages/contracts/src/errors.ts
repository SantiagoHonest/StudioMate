export type ErrorCode =
  | 'INVALID_ARGUMENTS'
  | 'UNKNOWN_OPERATION'
  | 'PERMISSION_DENIED'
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
