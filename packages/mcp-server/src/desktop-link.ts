import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import { desktopSocketPath, stateDir } from '@studiomate/ableton';
import {
  LINK_MAX_LINE_BYTES,
  linkResponseSchema,
  StudioMateError,
  type ErrorCode,
  type LinkRequest,
} from '@studiomate/contracts';

type Body = LinkRequest extends infer R
  ? R extends LinkRequest
    ? Omit<R, 'id' | 'client'>
    : never
  : never;

/** Requests one client process keeps open at once; the rest wait their turn. */
const MAX_IN_FLIGHT = 2;

/** The app is not running (no socket, or nobody listening on it). */
const NOT_RUNNING = new Set(['ENOENT', 'ECONNREFUSED']);

/**
 * Sends one request to StudioMate Desktop and waits for its answer. Desktop decides
 * everything (policy, approvals); this side only carries lines. Clients such as Claude call
 * tools in parallel: requests are queued so Desktop is never flooded.
 */
export class DesktopLink {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly client: string,
    private readonly directory: string = stateDir(),
    private readonly timeoutMs = 30_000,
  ) {}

  async request(body: Body, signal?: AbortSignal): Promise<unknown> {
    await this.takeTurn(signal);
    try {
      return await this.send(body, signal);
    } finally {
      this.endTurn();
    }
  }

  private takeTurn(signal?: AbortSignal): Promise<void> {
    if (this.active < MAX_IN_FLIGHT) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener('abort', cancel);
        this.active++;
        resolve();
      };
      const cancel = () => {
        this.waiting.splice(this.waiting.indexOf(start), 1);
        reject(new StudioMateError('CANCELLED', 'Cancelled'));
      };
      signal?.addEventListener('abort', cancel, { once: true });
      this.waiting.push(start);
    });
  }

  private endTurn(): void {
    this.active--;
    this.waiting.shift()?.();
  }

  private send(body: Body, signal?: AbortSignal): Promise<unknown> {
    signal?.throwIfAborted();
    const id = randomUUID();
    const line = `${JSON.stringify({ ...body, id, client: this.client })}\n`;
    return new Promise((resolve, reject) => {
      const socket = createConnection({ path: desktopSocketPath(this.directory) });
      // Exactly one outcome per request, whatever the socket does afterwards.
      let settled = false;
      const settle = (outcome: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        socket.destroy();
        outcome();
      };
      const fail = (error: StudioMateError) => {
        settle(() => {
          reject(error);
        });
      };
      const abort = () => {
        fail(new StudioMateError('CANCELLED', 'Cancelled'));
      };
      const timer = setTimeout(() => {
        fail(new StudioMateError('TIMEOUT', 'StudioMate Desktop did not answer in time'));
      }, this.timeoutMs);
      signal?.addEventListener('abort', abort, { once: true });

      socket.on('error', (error: NodeJS.ErrnoException) => {
        fail(
          NOT_RUNNING.has(error.code ?? '')
            ? new StudioMateError('DISCONNECTED', 'Open StudioMate Desktop to use it from here')
            : new StudioMateError('DISCONNECTED', 'Lost the connection to StudioMate Desktop'),
        );
      });
      // Closing without an answer must not leave the request hanging.
      socket.on('close', () => {
        fail(new StudioMateError('DISCONNECTED', 'StudioMate Desktop closed the connection'));
      });
      let buffer = '';
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (buffer.length > LINK_MAX_LINE_BYTES * 8) {
          fail(new StudioMateError('INTERNAL', 'Answer too large'));
          return;
        }
        const end = buffer.indexOf('\n');
        if (end < 0) return;
        const parsed = linkResponseSchema.safeParse(safeJson(buffer.slice(0, end)));
        if (!parsed.success || parsed.data.id !== id) {
          fail(new StudioMateError('INTERNAL', 'Unexpected answer from StudioMate Desktop'));
        } else if (parsed.data.ok) {
          const result = parsed.data.result ?? null;
          settle(() => {
            resolve(result);
          });
        } else {
          const { code = 'INTERNAL', message = 'Error' } = parsed.data.error ?? {};
          fail(new StudioMateError(code as ErrorCode, message));
        }
      });
      socket.write(line);
    });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
