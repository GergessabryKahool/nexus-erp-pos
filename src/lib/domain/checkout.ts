import { transaction } from '@/lib/server/db';
import { assertActorBranch, assertActorPermission, type Actor } from '@/lib/server/auth';
import { completeSale } from '@/lib/domain/sales';
import { assertWalletPermission, createPendingWalletTransfer, publishWalletTransfer, walletVerifyPermissions } from '@/lib/domain/wallet-payments';
import type { AtomicCheckoutInput } from '@/lib/domain/checkout-request';
import { createHash } from 'node:crypto';

/** Sale, stock, ledger, idempotency record and wallet evidence commit together. */
export async function completeCheckout(input: AtomicCheckoutInput, actor: Actor) {
  assertActorPermission(actor, 'sales.create');
  assertActorBranch(actor, input.sale.branchId);
  if (input.wallet?.confirmed) assertWalletPermission(actor, walletVerifyPermissions);
  const result = await transaction(async client => {
    // Bind the complete payment evidence to the sale's idempotency key.
    // The public sale DTO never accepts this internal digest from a client.
    const checkoutContextHash = createHash('sha256').update(JSON.stringify(input.wallet ?? null)).digest('hex');
    const sale = await completeSale({ ...input.sale, checkoutContextHash }, actor.id, client);
    const transfer = input.wallet
      ? await createPendingWalletTransfer({ ...input.wallet, saleId: sale.id }, actor, client)
      : null;
    return { sale, transfer };
  });
  if (result.transfer) publishWalletTransfer(result.transfer);
  return { sale: result.sale, wallet: result.transfer ? { kind: 'registered' as const, status: result.transfer.status } : null };
}
