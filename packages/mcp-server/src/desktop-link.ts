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

/**
 * Sends one request to StudioMate Desktop and waits for its answer. Desktop decides
 * everything (policy, approvals); this side only carries lines.
 */
export class DesktopLink {
  constructor(
    private readonly client: string,
    private readonly directory: string = stateDir(),
    private readonly timeoutMs = 30_000,
  ) {}

  request(body: Body, signal?: AbortSignal): Promise<unknown> {
    const id = randomUUID();
    const line = `${JSON.stringify({ ...body, id, client: this.client })}\n`;
    return new Promise((resolve, reject) => {
      const socket = createConnection({ path: desktopSocketPath(this.directory) });
      const fail = (error: StudioMateError) => {
        socket.destroy();
        reject(error);
      };
      const timer = setTimeout(() => {
        fail(new StudioMateError('TIMEOUT', 'StudioMate Desktop did not answer in time'));
      }, this.timeoutMs);
      signal?.addEventListener('abort', () => {
        fail(new StudioMateError('CANCELLED', 'Cancelled'));
      });
      socket.on('error', () => {
        fail(new StudioMateError('DISCONNECTED', 'Open StudioMate Desktop to use it from here'));
      });
      socket.on('close', () => {
        clearTimeout(timer);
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
        socket.end();
        const parsed = linkResponseSchema.safeParse(safeJson(buffer.slice(0, end)));
        if (!parsed.success || parsed.data.id !== id) {
          reject(new StudioMateError('INTERNAL', 'Unexpected answer from StudioMate Desktop'));
        } else if (parsed.data.ok) {
          resolve(parsed.data.result ?? null);
        } else {
          const { code = 'INTERNAL', message = 'Error' } = parsed.data.error ?? {};
          reject(new StudioMateError(code as ErrorCode, message));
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
