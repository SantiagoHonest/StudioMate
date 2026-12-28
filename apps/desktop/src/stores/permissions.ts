import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { PolicyView, Profile, Rule, Track } from '../types';
import { request } from './request';

/** Profile, rules, temporary authorizations, protected tracks and the write lock. */
export const usePermissionsStore = defineStore('permissions', () => {
  const view = ref<PolicyView | null>(null);
  const now = ref(Date.now());

  const writesLocked = computed(() => view.value?.policy.writesLocked ?? false);
  const profile = computed<Profile>(() => view.value?.policy.profile ?? 'observer');
  const grants = computed(() => view.value?.grants ?? []);
  /** Minutes left of the authorization that ends last; null when one lasts the session. */
  const autonomyMinutes = computed(() => {
    if (!grants.value.length) return undefined;
    if (grants.value.some((grant) => grant.expiresAt === null)) return null;
    const end = Math.max(...grants.value.map((grant) => grant.expiresAt ?? 0));
    return Math.max(1, Math.ceil((end - now.value) / 60_000));
  });

  function apply(next: PolicyView | null): void {
    if (next) view.value = next;
  }

  const refresh = async () => {
    apply(await request<PolicyView>('getPolicy'));
  };
  const setProfile = async (next: Profile) => {
    apply(await request<PolicyView>('setProfile', { profile: next }));
  };
  const setRule = async (operation: string, rule: Rule) => {
    apply(await request<PolicyView>('setRule', { operation, rule }));
  };
  const lock = async () => {
    apply(await request<PolicyView>('lockWrites'));
  };
  const unlock = async () => {
    apply(await request<PolicyView>('unlockWrites'));
  };
  const revokeGrant = async (id: string) => {
    apply(await request<PolicyView>('revokeGrant', { id }));
  };

  async function grant(operations: string[], minutes: number | null): Promise<boolean> {
    const next = await request<PolicyView>('grant', { operations, minutes });
    apply(next);
    return next !== null;
  }

  async function protect(track: Pick<Track, 'id' | 'name'>, locked: boolean): Promise<void> {
    apply(
      await request<PolicyView>('setTrackLock', {
        track: { id: track.id, name: track.name },
        locked,
      }),
    );
  }

  function tick(): void {
    now.value = Date.now();
  }

  return {
    view,
    writesLocked,
    profile,
    grants,
    autonomyMinutes,
    refresh,
    setProfile,
    setRule,
    lock,
    unlock,
    grant,
    revokeGrant,
    protect,
    tick,
  };
});
