import assert from 'node:assert/strict';
import test from 'node:test';
import { ServerApiError } from '../src/lib/client-api';
import { snapshotCheckoutAttempt } from '../src/lib/client/checkout-attempt';
import { createCheckoutAttemptStore } from '../src/lib/client/checkout-attempt-store';

const attempt = (requestKey = 'original') => snapshotCheckoutAttempt({ requestKey, branchId: 'branch', warehouseId: 'warehouse', items: [], payments: [] });

test('a remounted POS sees the active request and cannot start a concurrent retry', () => {
  const store = createCheckoutAttemptStore();
  const original = store.begin('cashier', attempt())!;
  assert.equal(store.get('cashier')?.submitting, true);
  assert.equal(store.begin('cashier', attempt('replacement')), null);
  store.failed('cashier', original, new TypeError('Interrupted'));
  assert.equal(store.get('cashier')?.submitting, false);
  assert.equal(store.begin('cashier', attempt('replacement')), store.get('cashier')?.attempt);
  assert.equal(store.get('cashier')?.attempt.sale.requestKey, 'original');
});

test('settlement notifies the remounted POS and a later 4xx cannot forget an earlier unknown result', () => {
  const store = createCheckoutAttemptStore();
  const original = store.begin('cashier', attempt())!;
  const observed: Array<{ key?: string; uncertain?: boolean; submitting?: boolean }> = [];
  const unsubscribe = store.subscribe(() => {
    const current = store.get('cashier');
    observed.push({ key: current?.attempt.sale.requestKey, uncertain: current?.attempt.uncertain, submitting: current?.submitting });
  });
  store.failed('cashier', original, new TypeError('Response lost after commit'));
  const retry = store.begin('cashier', attempt('new-cart'))!;
  store.failed('cashier', retry, new ServerApiError('Session expired', 401));
  assert.deepEqual(observed, [
    { key: 'original', uncertain: true, submitting: false },
    { key: 'original', uncertain: true, submitting: true },
    { key: 'original', uncertain: true, submitting: false },
  ]);
  unsubscribe();
  store.succeeded('cashier', retry);
  assert.equal(observed.length, 3);
  assert.equal(store.get('cashier'), null);
});

test('known success clears retained payment data and cannot be resurrected by a later UI callback error', () => {
  const store = createCheckoutAttemptStore();
  const original = store.begin('cashier', attempt())!;
  store.succeeded('cashier', original);
  store.failed('cashier', original, new Error('UI callback failed after successful commit'));
  assert.equal(store.get('cashier'), null);
  assert.equal(store.hasPending(), false);
});

test('cashiers cannot see or settle another cashier attempt, and stale responses cannot replace a newer request', () => {
  const store = createCheckoutAttemptStore();
  const original = store.begin('first', attempt())!;
  assert.equal(store.get('second'), null);
  store.succeeded('second', original);
  assert.equal(store.get('first')?.attempt, original);
  store.failed('first', original, new ServerApiError('Validation rejected', 400));
  const newer = store.begin('first', attempt('corrected'))!;
  store.succeeded('first', original);
  store.failed('first', original, new TypeError('Old request failed'));
  assert.equal(store.get('first')?.attempt, newer);
});
