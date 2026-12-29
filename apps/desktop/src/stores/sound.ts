import { defineStore } from 'pinia';
import { ref } from 'vue';
import { t } from '../i18n';
import type { SoundEntry, SoundSwitchResult } from '../types';
import { request } from './request';
import { useUiStore } from './ui';

/** Sounds StudioMate changed in this Live session: go back (A) or forward (B). */
export const useSoundStore = defineStore('sound', () => {
  const ui = useUiStore();

  const entries = ref<SoundEntry[]>([]);
  const busy = ref<string | null>(null);

  function entryOf(planId: string): SoundEntry | undefined {
    return entries.value.find((entry) => entry.planId === planId);
  }

  async function refresh(): Promise<void> {
    entries.value = (await request<SoundEntry[]>('soundEntries')) ?? [];
  }

  async function switchTo(entryId: string, side: 'A' | 'B'): Promise<void> {
    busy.value = entryId;
    const result = await request<SoundSwitchResult>('soundSwitch', { entryId, side });
    busy.value = null;
    if (result && result.kept.length > 0)
      ui.notify(t('sound.kept', { names: result.kept.join(', ') }));
    await refresh();
  }

  return { entries, busy, entryOf, refresh, switchTo };
});
