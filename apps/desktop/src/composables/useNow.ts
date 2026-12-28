import { onBeforeUnmount, onMounted, ref } from 'vue';

/** The current time, refreshed every few seconds, for countdowns. */
export function useNow(intervalMs = 10_000) {
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => (now.value = Date.now()), intervalMs);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
  });
  return now;
}
