import { checkoutAttemptAfterFailure, type CheckoutAttempt } from '@/lib/client/checkout-attempt';

type AttemptState = Readonly<{ attempt: CheckoutAttempt; submitting: boolean }>;

/** Coordinates retries across POS mounts without persisting payment evidence to browser storage. */
export function createCheckoutAttemptStore() {
  const pending = new Map<string, AttemptState>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  return {
    get: (cashierId: string) => pending.get(cashierId) || null,
    hasPending: () => pending.size > 0,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    begin(cashierId: string, candidate: CheckoutAttempt): CheckoutAttempt | null {
      const current = pending.get(cashierId);
      if (current?.submitting) return null;
      const attempt = current?.attempt || candidate;
      pending.set(cashierId, Object.freeze({ attempt, submitting: true }));
      notify();
      return attempt;
    },
    succeeded(cashierId: string, attempt: CheckoutAttempt) {
      if (pending.get(cashierId)?.attempt.sale.requestKey !== attempt.sale.requestKey) return;
      pending.delete(cashierId);
      notify();
    },
    failed(cashierId: string, attempt: CheckoutAttempt, cause: unknown) {
      const current = pending.get(cashierId);
      if (!current || current.attempt.sale.requestKey !== attempt.sale.requestKey) return;
      const retained = checkoutAttemptAfterFailure(current.attempt, cause);
      if (retained) pending.set(cashierId, Object.freeze({ attempt: retained, submitting: false }));
      else pending.delete(cashierId);
      notify();
    },
  };
}
