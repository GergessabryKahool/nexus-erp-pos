import assert from 'node:assert/strict';
import test from 'node:test';
import { ServerApiError } from '../src/lib/client-api';
import { checkoutAttemptAfterFailure, snapshotCheckoutAttempt } from '../src/lib/client/checkout-attempt';
import { saveCheckout, type CheckoutRequest } from '../src/lib/client/checkout';

const sale = (): CheckoutRequest => ({ requestKey: 'original-key', branchId: 'branch', warehouseId: 'warehouse', items: [{ productId: 'product', unitId: 'unit', quantity: 1 }], payments: [{ method: 'WALLET', amount: 100 }], expectedTotal: 100 });
const wallet = () => ({ provider: 'VODAFONE_CASH' as const, senderPhone: '01012345678', amount: 100, referenceNumber: 'ORIGINAL-REF', confirmed: false });

test('checkout attempt owns a deep immutable copy of sale lines and payment evidence', () => {
  const original = sale(), evidence = wallet();
  const attempt = snapshotCheckoutAttempt(original, evidence);
  original.items[0].quantity = 5;
  original.payments[0].amount = 500;
  evidence.referenceNumber = 'CHANGED';
  assert.equal(attempt.sale.items[0].quantity, 1);
  assert.equal(attempt.sale.payments[0].amount, 100);
  assert.equal(attempt.wallet?.referenceNumber, 'ORIGINAL-REF');
  assert.ok(Object.isFrozen(attempt.sale.items[0]));
  assert.ok(Object.isFrozen(attempt.wallet));
});

test('a definitive initial validation/auth rejection allows correction with a new key', () => {
  for (const status of [400, 401, 403, 404, 413, 422, 429]) {
    assert.equal(checkoutAttemptAfterFailure(snapshotCheckoutAttempt(sale()), new ServerApiError('Rejected', status)), null);
  }
});

test('network failures, malformed successful responses, server errors and conflicts retain the original attempt', () => {
  const attempt = snapshotCheckoutAttempt(sale(), wallet());
  for (const cause of [new TypeError('Network interrupted'), new Error('Response could not be verified'), ...[408, 409, 425, 500, 503].map(status => new ServerApiError('Uncertain', status))]) {
    const pending = checkoutAttemptAfterFailure(attempt, cause);
    assert.ok(pending?.uncertain);
    assert.equal(pending.sale, attempt.sale);
    assert.equal(pending.wallet, attempt.wallet);
  }
  assert.equal(checkoutAttemptAfterFailure(attempt, new ServerApiError('Conflict', 409))?.conflict, true);
});

test('an initial unknown result stays locked after a later validation or authentication rejection', () => {
  const pending = checkoutAttemptAfterFailure(snapshotCheckoutAttempt(sale()), new TypeError('Connection lost'))!;
  for (const status of [400, 401, 403, 409, 422, 429]) {
    assert.equal(checkoutAttemptAfterFailure(pending, new ServerApiError('Rejected', status))?.sale.requestKey, 'original-key');
  }
});

test('retry sends byte-identical original JSON after the cart and wallet evidence change', async () => {
  const originalFetch = globalThis.fetch;
  const bodies: string[] = [];
  const original = sale(), evidence = wallet();
  let attempt = snapshotCheckoutAttempt(original, evidence);
  try {
    globalThis.fetch = async (_input, init) => {
      bodies.push(String(init?.body));
      if (bodies.length === 1) throw new TypeError('Connection lost after commit');
      return Response.json({ sale: { id: 'one-sale', saleNumber: 'INV-1', total: 100 }, wallet: { status: 'PENDING' } });
    };
    try { await saveCheckout(attempt.sale, attempt.wallet); }
    catch (cause) { attempt = checkoutAttemptAfterFailure(attempt, cause)!; }
    original.items[0].quantity = 6;
    evidence.confirmed = true;
    evidence.referenceNumber = 'DIFFERENT';
    assert.equal((await saveCheckout(attempt.sale, attempt.wallet)).sale.id, 'one-sale');
    assert.equal(bodies[0], bodies[1]);
    assert.equal(bodies.length, 2);
  } finally { globalThis.fetch = originalFetch; }
});
