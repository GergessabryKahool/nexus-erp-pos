import assert from 'node:assert/strict';
import test from 'node:test';
import { actionDate, parseActionInput } from '../src/lib/domain/action-input';
import { actions } from '../src/lib/server/actions';
import { actionForActor, executeAction } from '../src/lib/server/action-controller';
import type { Actor } from '../src/lib/server/auth';

const id = '22222222-2222-4222-8222-222222222222';
const requestKey = '33333333-3333-4333-8333-333333333333';
const actor: Actor = { id, username: 'limited', displayName: 'Limited', branchId: id, permissions: ['products.view'] };
const payment = { requestKey, id, amount: 25, method: 'BANK' };

test('all action definitions share the strict validated input boundary', () => {
  for (const config of Object.values(actions)) {
    const body = Object.fromEntries(config.fields.map(field => [field.key,
      !field.required ? null : field.reference ? id : field.type === 'number' ? Math.max(field.min ?? 0, 1)
        : field.type === 'date' ? '2026-10-20' : field.type === 'datetime-local' ? '2026-10-20T12:00:00Z'
          : field.options?.[0] ?? 'example']));
    const parsed = parseActionInput(config.fields, { ...body, requestKey });
    assert.equal(parsed.requestKey, requestKey);
    assert.deepEqual(Object.keys(parsed.values).sort(), config.fields.map(field => field.key).sort());
  }
});

test('action payment payloads reject unknown keys, missing replay keys and coercion', () => {
  for (const value of [null, [], {}, { ...payment, requestKey: undefined }, { ...payment, requestKey: 'bad' },
    { ...payment, amount: true }, { ...payment, amount: [] }, { ...payment, amount: '' },
    { ...payment, amount: -1 }, { ...payment, amount: '1e3' }, { ...payment, amount: '0.00001' },
    { ...payment, amount: Infinity }, { ...payment, method: 'COURIER' }, { ...payment, branchId: id }]) {
    assert.throws(() => parseActionInput(actions['customer-payment'].fields, value));
  }
});

test('replay input canonicalizes property order, optional absence and decimal strings', () => {
  const first = parseActionInput(actions['customer-payment'].fields, payment);
  const second = parseActionInput(actions['customer-payment'].fields, { method: 'BANK', amount: '25.0000', id, requestKey, reference: '' });
  assert.equal(JSON.stringify(first.values), JSON.stringify(second.values));
  assert.equal(first.number('amount'), 25);
  assert.equal(first.string('id'), id);
  assert.equal(first.optionalString('reference'), null);
  assert.throws(() => first.number('id'));
  assert.throws(() => first.string('amount'));
});

test('unknown operation names and unauthorized actors fail before processing or database access', async () => {
  for (const operation of ['__proto__', 'constructor', '../expense', 'expense?x=1']) assert.throws(() => actionForActor(operation, actor));
  assert.throws(() => actionForActor('customer-payment', actor), /permission/);
  await assert.rejects(executeAction('customer-payment', payment, actor), /permission/);
  assert.equal(actionForActor('customer-payment', { ...actor, permissions: ['cash.move'] }).permission, 'cash.move');
});

test('strict dates reject impossible calendar dates and reversed ranges', () => {
  assert.equal(actionDate('2024-02-29', 'Date'), '2024-02-29');
  for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-01', 'today', 1]) assert.throws(() => actionDate(value, 'Date'));
  assert.throws(() => parseActionInput(actions['leave-request'].fields, { requestKey, employeeId: id, leaveType: 'ANNUAL', from: '2026-10-21', to: '2026-10-20' }));
});

test('reservation timestamps require a timezone and real calendar date', () => {
  const body = { requestKey, tableId: id, guestName: 'Example', partySize: 2, duration: 30, startsAt: '2026-10-20T12:00:00+03:00' };
  assert.equal(parseActionInput(actions['reservation-create'].fields, body).string('startsAt'), '2026-10-20T09:00:00.000Z');
  for (const startsAt of ['2026-10-20T12:00', '2026-02-30T12:00:00Z', '2026-10-20T24:00:00Z', 'not-a-date']) assert.throws(() => parseActionInput(actions['reservation-create'].fields, { ...body, startsAt }));
});

test('optional free text still rejects objects, controls and excessive length', () => {
  for (const reference of [{}, true, ['text'], '\u0000', 'x'.repeat(1001)]) assert.throws(() => parseActionInput(actions['customer-payment'].fields, { ...payment, reference }));
});

test('negative bank statement balances remain valid while stock quantities remain nonnegative', () => {
  assert.equal(parseActionInput(actions['bank-reconcile'].fields, { requestKey, branchId: id, bankId: id, date: '2026-10-20', statementBalance: '-500.2500' }).number('statementBalance'), -500.25);
  assert.throws(() => parseActionInput(actions['stock-reserve'].fields, { requestKey, warehouseId: id, productId: id, quantity: -1, reference: 'ORDER-1' }));
});

test('optional form fields accept omitted, empty and null values while required numeric strings are normalized', () => {
  for (const expiresOn of [undefined, '', null]) {
    const body = { requestKey, branchId: id, value: '100.5000', method: 'CARD', expiresOn };
    const parsed = parseActionInput(actions['gift-issue'].fields, body);
    assert.equal(parsed.optionalString('expiresOn'), null);
    assert.equal(parsed.number('value'), 100.5);
    assert.equal(parsed.string('method'), 'CARD');
  }
  assert.throws(() => parseActionInput(actions['gift-issue'].fields, { requestKey, branchId: id, value: '', method: 'CARD' }));
  for (const receiptId of [undefined, '', null]) {
    assert.equal(parseActionInput(actions['supplier-invoice'].fields, { requestKey, branchId: id, supplierId: id, number: 'INV-EXAMPLE', date: '2026-10-20', amount: '25', receiptId }).optionalString('receiptId'), null);
  }
  // The select placeholder is valid only when the reference is optional.
  assert.throws(() => parseActionInput(actions['supplier-invoice'].fields, { requestKey, branchId: id, supplierId: '', number: 'INV-EXAMPLE', date: '2026-10-20', amount: '25' }));
});
