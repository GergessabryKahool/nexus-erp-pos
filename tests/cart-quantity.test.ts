import assert from 'node:assert/strict';
import test from 'node:test';
import { cartQuantityRules, clampCartQuantity } from '../src/lib/client/cart-quantity';

test('piece quantities stop at one instead of creating a fractional piece', () => {
  const rules = cartQuantityRules(0);
  assert.equal(clampCartQuantity(1 - 1, rules), 1);
  assert.equal(clampCartQuantity(2 - 1, rules), 1);
  assert.equal(clampCartQuantity(1 + 1, rules), 2);
});
test('weighted units retain their configured fractional precision', () => {
  const rules = cartQuantityRules(3);
  assert.equal(rules.minimum, .001);
  assert.equal(clampCartQuantity(.25, rules), .25);
  assert.equal(clampCartQuantity(-.75, rules), .001);
  assert.equal(clampCartQuantity(.1 + .2, rules), .3);
});
test('identified devices and device bundles cannot request another unit from a single serial', () => {
  for (const bundled of [true, false]) {
    const rules = cartQuantityRules(3, bundled, true);
    assert.equal(clampCartQuantity(2, rules), 1);
    assert.equal(clampCartQuantity(0, rules), 1);
  }
  assert.equal(clampCartQuantity(2, cartQuantityRules(3, true)), 2);
});
test('missing unit metadata retains fractional compatibility and invalid input stays finite', () => {
  const rules = cartQuantityRules();
  assert.equal(rules.minimum, .001);
  assert.equal(clampCartQuantity(NaN, rules), .001);
  assert.equal(clampCartQuantity(Infinity, rules), .001);
});
