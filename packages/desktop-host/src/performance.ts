import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as z from 'zod/v4';

/**
 * Performance mode ("modo directo"): while Live plays, StudioMate keeps out of the audio's way.
 * The local model waits for the transport to stop (unless the person insists), runs on fewer
 * CPU threads, and the interface asks Live less often. Nothing switches to a remote provider.
 */
export const performanceSchema = z.strictObject({
  enabled: z.boolean(),
  /** CPU threads for the local model in performance mode; null keeps Ollama's own choice. */
  localThreads: z.int().min(1).max(32).nullable(),
  /** Unload the local model right after each answer: memory back to Live, slower next start. */
  unloadAfterReply: z.boolean(),
});
export type PerformanceSettings = z.output<typeof performanceSchema>;

export const defaultPerformance = (): PerformanceSettings => ({
  enabled: false,
  localThreads: 4,
  unloadAfterReply: false,
});

export class PerformanceStore {
  private readonly path: string;
  private current: PerformanceSettings;

  constructor(directory: string) {
    this.path = join(directory, 'performance.json');
    this.current = this.read();
  }

  get(): PerformanceSettings {
    return { ...this.current };
  }

  update(change: Partial<PerformanceSettings>): PerformanceSettings {
    this.current = performanceSchema.parse({ ...this.current, ...change });
    writeFileSync(this.path, `${JSON.stringify(this.current, null, 2)}\n`, { mode: 0o600 });
    return this.get();
  }

  private read(): PerformanceSettings {
    try {
      return performanceSchema.parse(JSON.parse(readFileSync(this.path, 'utf8')));
    } catch {
      return defaultPerformance(); // missing or edited by hand: safe defaults
    }
  }
}

/** What the local model gets for one request, from the settings and Live's transport. */
export function localModelOptions(settings: PerformanceSettings): {
  threads: number | null;
  keepAlive: number | null;
} {
  return {
    threads: settings.enabled ? settings.localThreads : null,
    keepAlive: settings.unloadAfterReply ? 0 : null,
  };
}
