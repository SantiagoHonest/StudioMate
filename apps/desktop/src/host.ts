import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface HostError {
  code: string;
  message: string;
}

export interface HostEvent {
  event:
    | 'proposals'
    | 'plans'
    | 'policy'
    | 'connection'
    | 'external'
    | 'assistant.delta'
    | 'performance';
  data: unknown;
}

/**
 * The only ways the interface reaches the computer: named methods of the trusted process,
 * its events, and a few native commands (keychain, window). Tests and the design preview
 * replace it with a double.
 */
export interface HostTransport {
  call<T>(method: string, params?: Record<string, unknown>): Promise<T>;
  native<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  onEvent(listener: (event: HostEvent) => void): () => void;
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

function requireTauri(): void {
  if (!insideTauri()) throw new HostCallError('NO_HOST', 'Not running inside StudioMate Desktop');
}

export const tauriTransport: HostTransport = {
  call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    requireTauri();
    return invoke<T>('host_call', { method, params });
  },
  native<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    requireTauri();
    return invoke<T>(command, args);
  },
  onEvent(listener) {
    if (!insideTauri()) return () => undefined;
    const pending = listen<HostEvent>('host-event', (event) => {
      listener(event.payload);
    });
    return () =>
      void pending.then((unlisten) => {
        unlisten();
      });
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
    return { code: 'INTERNAL', message: error };
  }
  return { code: 'INTERNAL', message: 'Unexpected error' };
}

let transport: HostTransport = tauriTransport;

/** Tests and the design preview replace the trusted process with a double. */
export function useTransport(next: HostTransport): void {
  transport = next;
}

export const host = (): HostTransport => transport;

/**
 * Files dropped on the window (Tauri gives their paths). Outside StudioMate Desktop nothing
 * is ever dropped. Only the importer listens, and it only accepts .smx packages.
 */
export function onDroppedFiles(listener: (paths: string[]) => void): () => void {
  if (!('__TAURI_INTERNALS__' in window)) return () => undefined;
  let stop: (() => void) | null = null;
  let stopped = false;
  void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'drop') listener(event.payload.paths);
      })
      .then((unlisten) => {
        if (stopped) unlisten();
        else stop = unlisten;
      }),
  );
  return () => {
    stopped = true;
    stop?.();
  };
}
