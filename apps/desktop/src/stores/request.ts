import { ref } from 'vue';
import { errorOf, host, type HostError } from '../host';

/** The last error of the interface, shown as a contextual notice with a way to continue. */
export const lastError = ref<HostError | null>(null);

/** Calls the trusted process; a failure is recorded and returns null instead of throwing. */
export async function request<T>(
  method: string,
  params?: Record<string, unknown>,
): Promise<T | null> {
  try {
    return await host().call<T>(method, params);
  } catch (failure) {
    lastError.value = errorOf(failure);
    return null;
  }
}

/** Same for native commands (keychain, window). */
export async function native<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T | null> {
  try {
    return await host().native<T>(command, args);
  } catch (failure) {
    lastError.value = errorOf(failure);
    return null;
  }
}
