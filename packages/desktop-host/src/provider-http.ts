import { StudioMateError } from '@studiomate/contracts';

/** The only places the chat may reach. A compatible endpoint is the person's own choice. */
export const ENDPOINTS = {
  ollama: 'http://127.0.0.1:11434',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
} as const;

/** https anywhere, or plain http only on this computer (a local server like LM Studio). */
export function isAllowedBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password || url.search || url.hash) return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
}

export interface HttpRequest {
  base: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal: AbortSignal;
}

/**
 * The single network call of the chat. No redirects (a key never follows one), JSON in,
 * and the answer body for the caller to read or stream. Errors never include the body,
 * which might echo a key.
 */
export async function send({ base, path, headers = {}, body, signal }: HttpRequest) {
  if (!isAllowedBaseUrl(base))
    throw new StudioMateError('INVALID_ARGUMENTS', 'Endpoint not allowed');
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'error',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal,
    });
  } catch {
    if (signal.aborted) throw new StudioMateError('CANCELLED', 'Cancelled');
    throw new StudioMateError('DISCONNECTED', `Cannot reach ${new URL(base).host}`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new StudioMateError(codeOf(response.status), `The provider answered ${response.status}`);
  }
  return response;
}

function codeOf(status: number) {
  if (status === 401 || status === 403) return 'PERMISSION_DENIED' as const;
  if (status === 404) return 'NOT_FOUND' as const;
  if (status === 429) return 'RATE_LIMITED' as const;
  return 'UNSUPPORTED' as const;
}

/** Lines of a streamed body, as they arrive. */
export async function* lines(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk as Uint8Array, { stream: true });
    let index: number;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trimEnd();
      buffer = buffer.slice(index + 1);
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.trim();
}

/** Server-sent events: the JSON of each `data:` line, until [DONE]. */
export async function* events(response: Response): AsyncGenerator<Record<string, unknown>> {
  for await (const line of lines(response)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return;
    yield parse(data);
  }
}

export function parse(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object') return value as Record<string, unknown>;
  } catch {
    // fall through: malformed provider output
  }
  throw new StudioMateError('UNSUPPORTED', 'The provider sent an unreadable answer');
}
