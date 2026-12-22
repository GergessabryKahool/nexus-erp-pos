import assert from 'node:assert/strict';
import test from 'node:test';
import { commissionState } from '../src/lib/domain/operations-rules';

test('commissionState requires exact collection and does not trigger DUE at 0.0001 short', () => {
  assert.equal(commissionState('DELIVERED', 99.9999, 100, false, false), 'EXPECTED');
  assert.equal(commissionState('DELIVERED', 100, 100, false, false), 'DUE');
  assert.equal(commissionState('DELIVERED', 100.0001, 100, false, false), 'DUE');
  assert.equal(commissionState('DELIVERED', 100, 100, true, false), 'PAID');
  assert.equal(commissionState('RETURNED', 100, 100, true, false), 'RECOVERY_DUE');
  assert.equal(commissionState('RETURNED', 100, 100, true, true), 'RECOVERED');
});
