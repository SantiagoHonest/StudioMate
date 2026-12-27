import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createConnection, type Socket } from 'node:net';
import { StudioMateError, type ErrorCode } from '@studiomate/contracts';
import * as z from 'zod/v4';
import { socketPath, tokenPath } from './paths.js';

const PROTOCOL_VERSION = 1;
const MAX_RESPONSE_BYTES = 512 * 1024;

const responseSchema = z.object({
  v: z.literal(PROTOCOL_VERSION),
  id: z.string().nullable(),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  elapsedMs: z.number().optional(),
});

const BRIDGE_ERRORS: Record<string, ErrorCode> = {
  NOT_FOUND: 'NOT_FOUND',
  UNSUPPORTED: 'UNSUPPORTED',
  UNAUTHORIZED: 'DISCONNECTED',
  VERSION: 'UNSUPPORTED',
  NOT_PAIRED: 'PERMISSION_DENIED',
  UNAUTHORIZED_CHANGE: 'PERMISSION_DENIED',
  LOCKED: 'PERMISSION_DENIED',
  WRONG_CODE: 'INVALID_ARGUMENTS',
  INVALID: 'INVALID_ARGUMENTS',
  CONFLICT: 'CONFLICT',
  BUSY: 'CONFLICT',
  EXPIRED: 'CONFLICT',
  LIMIT: 'LIMIT_EXCEEDED',
};

interface Pending {
  resolve: (result: unknown) => void;
  reject: (error: StudioMateError) => void;
}

/** Persistent connection to the Remote Script; reconnects on the next request after a failure. */
export class BridgeClient {
  private socket: Socket | null = null;
  private connecting: Promise<Socket> | null = null;
  private readonly pending = new Map<string, Pending>();
  /** Time the last request spent inside Live's main thread, as measured by the script. */
  lastElapsedMs: number | null = null;

  constructor(private readonly directory: string) {}

  async request<S extends z.ZodType>(
    method: string,
    params: Record<string, unknown>,
    schema: S,
    signal: AbortSignal,
  ): Promise<z.output<S>> {
    const token = await this.readToken();
    const socket = await this.connect();
    signal.throwIfAborted();

    const id = randomUUID();
    const result = await new Promise<unknown>((resolve, reject) => {
      const abort = (): void => {
        this.pending.delete(id);
        this.releaseWhenIdle();
        reject(new StudioMateError('TIMEOUT', 'Ableton did not answer in time'));
      };
      signal.addEventListener('abort', abort, { once: true });
      this.pending.set(id, {
        resolve: (value) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        },
        reject,
      });
      // Keep the process alive only while an answer is expected.
      socket.ref();
      socket.write(`${JSON.stringify({ v: PROTOCOL_VERSION, id, token, method, params })}\n`);
    });

    const parsed = schema.safeParse(result);
    if (!parsed.success) {
      throw new StudioMateError('UNSUPPORTED', 'Ableton returned data in an unexpected shape');
    }
    return parsed.data;
  }

  close(): void {
    this.drop('Connection closed');
  }

  private async readToken(): Promise<string> {
    try {
      return (await readFile(tokenPath(this.directory), 'utf8')).trim();
    } catch {
      throw new StudioMateError(
        'DISCONNECTED',
        'StudioMateProbe is not installed. Run "studiomate ableton status".',
      );
    }
  }

  private connect(): Promise<Socket> {
    if (this.socket) return Promise.resolve(this.socket);
    this.connecting ??= new Promise<Socket>((resolve, reject) => {
      const socket = createConnection({ path: socketPath(this.directory) });
      let buffer = '';

      socket.setEncoding('utf8');
      socket.once('connect', () => {
        this.socket = socket;
        this.connecting = null;
        resolve(socket);
      });
      socket.on('data', (chunk: string) => {
        buffer += chunk;
        if (buffer.length > MAX_RESPONSE_BYTES) {
          this.drop('Response from Ableton was too large');
          return;
        }
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) this.receive(line);
      });
      socket.on('error', () => {
        this.connecting = null;
        reject(
          new StudioMateError(
            'DISCONNECTED',
            'Cannot reach Ableton. Is Live open with StudioMateProbe selected as Control Surface?',
          ),
        );
      });
      socket.on('close', () => {
        if (this.socket === socket) this.drop('Ableton closed the connection');
      });
    });
    return this.connecting;
  }

  private receive(line: string): void {
    let response;
    try {
      response = responseSchema.parse(JSON.parse(line));
    } catch {
      this.drop('Ableton sent a malformed response');
      return;
    }
    // An error without id (authentication, version) concerns every pending request.
    const ids = response.id === null ? [...this.pending.keys()] : [response.id];
    for (const id of ids) {
      const waiting = this.pending.get(id);
      if (!waiting) continue;
      this.pending.delete(id);
      this.releaseWhenIdle();
      this.lastElapsedMs = response.elapsedMs ?? null;
      if (response.ok) {
        waiting.resolve(response.result);
      } else {
        const code = BRIDGE_ERRORS[response.error?.code ?? ''] ?? 'INTERNAL';
        waiting.reject(new StudioMateError(code, response.error?.message ?? 'Bridge error'));
      }
    }
  }

  private releaseWhenIdle(): void {
    if (this.pending.size === 0) this.socket?.unref();
  }

  private drop(reason: string): void {
    this.socket?.destroy();
    this.socket = null;
    for (const { reject } of this.pending.values()) {
      reject(new StudioMateError('DISCONNECTED', reason));
    }
    this.pending.clear();
  }
}
