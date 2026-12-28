import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { OperationResult, Plan, ProposalCardData } from '../types';
import { request } from './request';

/**
 * Proposals and plans as the trusted process reports them. Cards in the chat show these
 * objects by id, so a card always reflects the real state and never what a model wrote.
 */
export const useActivityStore = defineStore('activity', () => {
  const proposals = ref<ProposalCardData[]>([]);
  const plans = ref<Plan[]>([]);
  /** Ids with an action on its way: their buttons stay disabled, so nothing runs twice. */
  const busy = ref<Set<string>>(new Set());

  const pendingCount = computed(
    () =>
      proposals.value.filter((card) => card.status === 'pending').length +
      plans.value.filter((plan) => plan.status === 'draft').length,
  );

  const proposal = (id: string) => proposals.value.find((card) => card.requestId === id);
  const plan = (id: string) => plans.value.find((entry) => entry.id === id);
  const isBusy = (id: string) => busy.value.has(id);

  async function refresh(): Promise<void> {
    const [nextProposals, nextPlans] = await Promise.all([
      request<ProposalCardData[]>('proposals'),
      request<Plan[]>('plans'),
    ]);
    if (nextProposals) proposals.value = nextProposals;
    if (nextPlans) plans.value = nextPlans;
  }

  /** Runs one action per id at a time and refreshes afterwards. */
  async function guarded<T>(id: string, action: () => Promise<T>): Promise<T | null> {
    if (busy.value.has(id)) return null;
    busy.value = new Set(busy.value).add(id);
    try {
      return await action();
    } finally {
      const next = new Set(busy.value);
      next.delete(id);
      busy.value = next;
      await refresh();
    }
  }

  const approve = (id: string) =>
    guarded(id, () => request<OperationResult>('approve', { requestId: id }));
  const reject = (id: string) => guarded(id, () => request('reject', { requestId: id }));

  /** A new version of a change: the old proposal is rejected and the new one asks again. */
  async function modify(
    id: string,
    operation: string,
    args: Record<string, unknown>,
  ): Promise<OperationResult | null> {
    return guarded(id, async () => {
      await request('reject', { requestId: id });
      return request<OperationResult>('execute', { operation, args });
    });
  }

  const approvePlan = (target: Plan) =>
    guarded(target.id, () =>
      request<Plan>('planApprove', { planId: target.id, fingerprint: target.fingerprint }),
    );
  /** Checks what really happened and proposes the rest as a new plan; nothing runs. */
  const resumePlan = (id: string) => guarded(id, () => request<Plan>('planResume', { planId: id }));
  const cancelPlan = (id: string) => guarded(id, () => request('planCancel', { planId: id }));
  const refreshPlan = (id: string) =>
    guarded(id, () => request<Plan>('planRefresh', { planId: id }));

  async function editStep(
    planId: string,
    stepId: string,
    change: { args?: Record<string, unknown>; excluded?: boolean },
  ): Promise<boolean> {
    return (
      (await guarded(planId, () => request<Plan>('planEdit', { planId, stepId, ...change }))) !==
      null
    );
  }

  async function execute(
    operation: string,
    args: Record<string, unknown>,
  ): Promise<OperationResult | null> {
    const result = await request<OperationResult>('execute', { operation, args });
    await refresh();
    return result;
  }

  return {
    proposals,
    plans,
    busy,
    pendingCount,
    proposal,
    plan,
    isBusy,
    refresh,
    approve,
    reject,
    modify,
    approvePlan,
    resumePlan,
    cancelPlan,
    refreshPlan,
    editStep,
    execute,
  };
});
