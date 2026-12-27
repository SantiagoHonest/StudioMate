import { invoke } from '@tauri-apps/api/core';

export interface HostError {
  code: string;
  message: string;
}

/** The only way the interface talks to StudioMate: named methods of the trusted process. */
export interface HostTransport {
  call<T>(method: string, params?: Record<string, unknown>): Promise<T>;
}

class HostCallError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const insideTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export const tauriTransport: HostTransport = {
  async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!insideTauri()) {
      throw new HostCallError('NO_HOST', 'Not running inside StudioMate Desktop');
    }
    return invoke<T>('host_call', { method, params });
  },
};

export function errorOf(error: unknown): HostError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    return { code: String(error.code), message: String(error.message) };
  }
  if (typeof error === 'string') {
    try {
      const parsed = JSON.parse(error) as HostError;
      if (parsed.code) return parsed;
    } catch {
      return { code: 'INTERNAL', message: error };
    }
  }
  return { code: 'INTERNAL', message: 'Unexpected error' };
}
