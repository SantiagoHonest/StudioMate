import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as z from 'zod/v4';
import { PROVIDER_IDS, type ProviderId } from './providers.js';

/**
 * What a remote model may read through the tools. The question typed and the previews of the
 * changes it proposes always travel with it.
 *  - minimal: tempo, transport and capabilities.
 *  - names: also tracks, clips, devices and library names.
 *  - full: also the notes of MIDI clips.
 */
export const SHARE_LEVELS = ['minimal', 'names', 'full'] as const;
export type ShareLevel = (typeof SHARE_LEVELS)[number];

const entry = z.strictObject({
  enabled: z.boolean(),
  share: z.enum(SHARE_LEVELS),
  model: z.string().max(128).nullable(),
});
const settingsSchema = z.strictObject({
  selected: z.enum(PROVIDER_IDS),
  providers: z.strictObject({
    ollama: entry,
    openai: entry,
    anthropic: entry,
    compatible: entry,
  }),
});
export type ProviderSettings = z.output<typeof settingsSchema>;

export const PROVIDER_INFO: Record<
  ProviderId,
  { name: string; location: 'local' | 'remote'; billing: 'free' | 'api'; needsKey: boolean }
> = {
  ollama: { name: 'Ollama', location: 'local', billing: 'free', needsKey: false },
  openai: { name: 'OpenAI', location: 'remote', billing: 'api', needsKey: true },
  anthropic: { name: 'Anthropic', location: 'remote', billing: 'api', needsKey: true },
  // A local server (LM Studio, llama.cpp) or a remote service: the endpoint says which.
  compatible: {
    name: 'Compatible con OpenAI',
    location: 'remote',
    billing: 'api',
    needsKey: false,
  },
};

/** Remote providers start disabled and share the least. Nothing here is secret. */
export function defaultSettings(): ProviderSettings {
  const off = { enabled: false, share: 'minimal' as const, model: null };
  return {
    selected: 'ollama',
    providers: {
      ollama: { enabled: true, share: 'full', model: null },
      openai: off,
      anthropic: off,
      compatible: { ...off },
    },
  };
}

/**
 * Kept in the state folder. Keys and the compatible endpoint are not here: they live in the
 * macOS keychain, read by the app for each request, so editing this file cannot redirect a key.
 */
export class ProviderSettingsStore {
  private readonly path: string;

  constructor(directory: string) {
    this.path = join(directory, 'providers.json');
  }

  load(): ProviderSettings {
    try {
      const stored = settingsSchema.parse(JSON.parse(readFileSync(this.path, 'utf8')));
      // Ollama never leaves the computer: it always reads everything.
      stored.providers.ollama = { ...stored.providers.ollama, enabled: true, share: 'full' };
      return stored;
    } catch {
      return defaultSettings();
    }
  }

  save(settings: ProviderSettings): void {
    writeFileSync(this.path, JSON.stringify(settingsSchema.parse(settings), null, 2), {
      mode: 0o600,
    });
  }
}
