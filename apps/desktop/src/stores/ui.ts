import { defineStore } from 'pinia';
import { ref } from 'vue';
import { native } from './request';

export type SettingsSection =
  | 'general'
  | 'ableton'
  | 'ai'
  | 'performance'
  | 'permissions'
  | 'integrations'
  | 'controllers'
  | 'history'
  | 'diagnostics';

const ONBOARDED = 'studiomate.onboarded';
const COMPACT = 'studiomate.compact';
const THEME = 'studiomate.theme';

export type Theme = 'light' | 'dark' | 'auto';

/** Where the person is in the interface. Nothing here is a permission. */
export const useUiStore = defineStore('ui', () => {
  const settingsOpen = ref(false);
  const section = ref<SettingsSection>('general');
  const inspectorOpen = ref(window.innerWidth >= 1100);
  const compact = ref(localStorage.getItem(COMPACT) === 'true');
  const onTop = ref(false);
  const onboarding = ref(localStorage.getItem(ONBOARDED) !== 'true');
  const toast = ref<string | null>(null);
  const openPairing = ref(false);
  const theme = ref<Theme>((localStorage.getItem(THEME) as Theme | null) ?? 'light');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function openSettings(next: SettingsSection = section.value): void {
    section.value = next;
    settingsOpen.value = true;
  }

  function finishOnboarding(): void {
    localStorage.setItem(ONBOARDED, 'true');
    onboarding.value = false;
  }

  function restartOnboarding(): void {
    settingsOpen.value = false;
    onboarding.value = true;
  }

  async function setCompact(next: boolean, keepOnTop = onTop.value): Promise<void> {
    compact.value = next;
    onTop.value = next && keepOnTop;
    localStorage.setItem(COMPACT, String(next));
    if (next) inspectorOpen.value = false;
    await native('window_mode', { compact: next, onTop: onTop.value });
  }

  /** Warm ivory by default; dark is the same design with other token values. */
  function setTheme(next: Theme): void {
    theme.value = next;
    localStorage.setItem(THEME, next);
    document.documentElement.dataset.theme = next;
  }

  function notify(text: string): void {
    toast.value = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.value = null), 6_000);
  }

  return {
    settingsOpen,
    section,
    inspectorOpen,
    compact,
    onTop,
    onboarding,
    toast,
    openPairing,
    theme,
    setTheme,
    openSettings,
    finishOnboarding,
    restartOnboarding,
    setCompact,
    notify,
  };
});
