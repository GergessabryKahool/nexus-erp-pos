import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCheckoutRequest } from '../src/lib/domain/checkout-request';
import { completeCheckout } from '../src/lib/domain/checkout';
import type { Actor } from '../src/lib/server/auth';

const id = '22222222-2222-4222-8222-222222222222';
const sale = { requestKey: id, branchId: id, warehouseId: id, items: [{ productId: id, unitId: id, quantity: 1 }], payments: [{ method: 'WALLET', amount: 100 }] };
const wallet = { provider: 'INSTAPAY', senderPhone: '01012345678', amount: 100, referenceNumber: 'IP-TEST', confirmed: false };
const actor: Actor = { id, username: 'cashier', displayName: 'Cashier', branchId: id, permissions: ['sales.create'] };

test('atomic checkout binds a strict wallet draft to the wallet portion of a valid sale', () => {
  const parsed = parseCheckoutRequest({ sale, wallet });
  assert.equal(parsed.wallet?.amount, 100);
  assert.equal(parsed.sale.requestKey, id);
  const split = parseCheckoutRequest({ sale: { ...sale, payments: [{ method: 'WALLET', amount: 50 }, { method: 'CARD', amount: 50 }] }, wallet: { ...wallet, amount: 50 } });
  assert.equal(split.wallet?.amount, 50);
  assert.equal(parseCheckoutRequest({ sale: { ...sale, payments: [{ method: 'CARD', amount: 100 }] } }).wallet, undefined);
});

test('atomic checkout rejects injected targets, private sale fields, missing evidence and mismatched amounts', () => {
  for (const input of [
    { sale }, { sale, wallet: { ...wallet, amount: 99 } }, { sale, wallet: { ...wallet, saleId: id } },
    { sale, wallet: { ...wallet, onlineOrderId: id } }, { sale, wallet: { ...wallet, verifiedBy: id } },
    { sale: { ...sale, checkoutContextHash: 'forged' }, wallet }, { sale, wallet, userId: id },
    { sale: { ...sale, payments: [{ method: 'CARD', amount: 100 }] }, wallet },
  ]) assert.throws(() => parseCheckoutRequest(input));
});

test('unauthorized atomic checkout and self-confirmation fail before opening a database transaction', async () => {
  const input = parseCheckoutRequest({ sale, wallet });
  await assert.rejects(completeCheckout(input, { ...actor, permissions: ['online.create'] }), /permission/);
  await assert.rejects(completeCheckout({ ...input, wallet: { ...input.wallet!, confirmed: true } }, actor), /permission/);
  await assert.rejects(completeCheckout(input, { ...actor, branchId: '33333333-3333-4333-8333-333333333333' }), /branch/i);
});
