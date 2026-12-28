import { EventEmitter } from 'node:events';

/** What the host pushes to the interface without being asked. Never secrets or arguments. */
export interface HostEvents {
  /** Proposals or their states changed: the interface asks for the list again. */
  proposals: [];
  plans: [];
  policy: [];
  /** Live's state changed (another set, a restart, pairing lost or recovered). */
  connection: [];
  /** A piece of an assistant answer while it streams. */
  'assistant.delta': [{ turnId: string; text: string }];
  /** An external client (MCP) asked for something that needs the person. */
  external: [{ client: string; operation: string }];
  /** Performance mode was turned on or off: the interface changes how often it asks Live. */
  performance: [];
}

export class HostEventBus extends EventEmitter<HostEvents> {}
