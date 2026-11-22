import { ServerApiError } from '@/lib/client-api';
import type { CheckoutRequest, CheckoutWalletDraft } from '@/lib/client/checkout';

export type CheckoutAttempt = Readonly<{
  sale: CheckoutRequest;
  wallet?: CheckoutWalletDraft;
  uncertain: boolean;
  conflict: boolean;
}>;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** Snapshot the exact JSON sent to the server, independently of editable cart objects. */
export function snapshotCheckoutAttempt(sale: CheckoutRequest, wallet?: CheckoutWalletDraft): CheckoutAttempt {
  return freeze({ ...JSON.parse(JSON.stringify({ sale, wallet })), uncertain: false, conflict: false }) as CheckoutAttempt;
}

/** A later rejection cannot establish whether an earlier interrupted request committed. */
export function checkoutAttemptAfterFailure(attempt: CheckoutAttempt, cause: unknown): CheckoutAttempt | null {
  const status = cause instanceof ServerApiError ? cause.status : 0;
  if (!attempt.uncertain && status >= 400 && status < 500 && ![408, 409, 425].includes(status)) return null;
  return Object.freeze({ ...attempt, uncertain: true, conflict: attempt.conflict || status === 409 });
}
