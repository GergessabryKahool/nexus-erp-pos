import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateReturnAmount, returnAllocation } from '../src/lib/domain/returns';

test('partial refunds total the exact line amount across repeated returns', () => {
  for (const [quantity, value, splits] of [
    [3, 299, [1, 1, 1]],
    [3, 41.86, [1, 1, 1]],
    [7, 0.1, [2, 4, 1]],
    [0.3, 0.01, [0.1, 0.1, 0.1]],
  ] as const) {
    let returned = 0, refunded = 0;
    for (const part of splits) {
      refunded += Math.round(10000 * calculateReturnAmount(quantity, returned, part, value));
      assert.ok(refunded <= Math.round(value * 10000), 'refund exceeds the original line amount');
      returned += part;
    }
    assert.equal(refunded, Math.round(value * 10000));
  }
});

test('a final refund uses the amount already posted on older receipts', () => {
  assert.equal(calculateReturnAmount(3, 2, 1, 299, 199.3334), 99.6666);
  assert.equal(calculateReturnAmount(3, 2, 1, 41.86, 27.9066), 13.9534);
  assert.throws(() => calculateReturnAmount(3, 2, 1, 30, 30.0001));
});

test('small VAT shares can round to zero without blocking the return', () => {
  assert.deepEqual([0, 1, 2].map(prior => returnAllocation(3, prior, 1, 0.0001)), [0, 0.0001, 0]);
});
