import { defineStore } from 'pinia';
import { ref } from 'vue';
import { request } from './request';

export interface PerformanceSettings {
  enabled: boolean;
  localThreads: number | null;
  unloadAfterReply: boolean;
}

/**
 * Performance mode ("modo directo"), decided and stored by the trusted process. The interface
 * only reflects it: it asks Live less often while it is on.
 */
export const usePerformanceStore = defineStore('performance', () => {
  const settings = ref<PerformanceSettings>({
    enabled: false,
    localThreads: 4,
    unloadAfterReply: false,
  });
  const unloading = ref(false);

  async function load(): Promise<void> {
    const loaded = await request<PerformanceSettings>('performanceGet');
    if (loaded) settings.value = loaded;
  }

  async function update(change: Partial<PerformanceSettings>): Promise<void> {
    const saved = await request<PerformanceSettings>('performanceSet', change);
    if (saved) settings.value = saved;
  }

  async function toggle(): Promise<void> {
    await update({ enabled: !settings.value.enabled });
  }

  /** Frees the local model's memory now; the next answer takes longer to start. */
  async function unloadModel(): Promise<void> {
    unloading.value = true;
    await request('localModelUnload');
    unloading.value = false;
  }

  return { settings, unloading, load, update, toggle, unloadModel };
});
