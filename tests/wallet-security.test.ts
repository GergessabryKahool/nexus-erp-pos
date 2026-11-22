import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeWalletWebhook } from '../src/lib/security/wallet-webhook';
import { parseEgyptianWalletSms, parseIncomingWalletSms, parseWalletAction, parseWalletCreate, parseWalletPage, walletAmount } from '../src/lib/domain/wallet-validation';
import { assertWalletPermission, createPendingWalletTransfer, manualVerifyWalletTransfer, nextWalletStatus, sameWalletRequest, walletVerifyPermissions } from '../src/lib/domain/wallet-payments';
import type { Actor } from '../src/lib/server/auth';
import type { WalletTransferRow } from '../src/lib/domain/wallet-types';

const saleId = '22222222-2222-4222-8222-222222222222';
const transferId = '33333333-3333-4333-8333-333333333333';
const input = { saleId, provider: 'VODAFONE_CASH', amount: 250, senderPhone: '01012345678', referenceNumber: 'VF982341' };
const cashier: Actor = { id: saleId, username: 'cashier', displayName: 'Cashier', branchId: saleId, permissions: ['sales.create'] };
const stored: WalletTransferRow = { id: transferId, provider: 'VODAFONE_CASH', merchant_phone: '', sender_phone: input.senderPhone,
  amount: '250.0000', reference_number: input.referenceNumber, status: 'PENDING', sale_id: saleId, online_order_id: null,
  notes: null, verified_at: null, verified_by: null, created_at: '2026-10-20T00:00:00Z', branch_id: saleId,
  online_order_number: null, pos_sale_number: 'SALE-EXAMPLE', verified_by_name: null };

test('wallet webhook fails closed when missing, weak, conflicting, or incorrect credentials', () => {
  const secret = 'test-only-wallet-webhook-secret-32-characters';
  assert.equal(authorizeWalletWebhook(new Headers(), undefined), 'unavailable');
  assert.equal(authorizeWalletWebhook(new Headers(), 'short'), 'unavailable');
  assert.equal(authorizeWalletWebhook(new Headers(), secret), 'unauthorized');
  assert.equal(authorizeWalletWebhook(new Headers({ authorization: 'Bearer wrong' }), secret), 'unauthorized');
  assert.equal(authorizeWalletWebhook(new Headers({ authorization: `Bearer ${secret}`, 'x-webhook-secret': secret }), secret), 'unauthorized');
  assert.equal(authorizeWalletWebhook(new Headers({ authorization: `Bearer ${secret}` }), secret), 'authorized');
  assert.equal(authorizeWalletWebhook(new Headers({ 'x-webhook-secret': secret }), secret), 'authorized');
});

test('wallet creation requires exactly one valid target and rejects privileged or unbounded fields', () => {
  assert.equal(parseWalletCreate(input).saleId, saleId);
  for (const value of [null, [], {}, { ...input, saleId: undefined }, { ...input, onlineOrderId: transferId },
    { ...input, saleId: 'not-uuid' }, { ...input, provider: 'OTHER' }, { ...input, confirmed: 'true' },
    { ...input, verifiedBy: saleId }, { ...input, receiptImage: 'data:image/png;base64,anything' },
    { ...input, senderPhone: 'abc' }, { ...input, referenceNumber: '%' }, { ...input, notes: 'x'.repeat(1001) }]) {
    assert.throws(() => parseWalletCreate(value));
  }
});

test('wallet monetary schema rejects coercion, non-finite, zero, negative and excessive precision', () => {
  for (const value of [true, null, [], {}, '', ' ', 0, -1, Infinity, NaN, '1e3', '1.00001', 10_000_000_000]) assert.throws(() => walletAmount(value));
  assert.equal(walletAmount('0.0001'), 0.0001);
  assert.equal(walletAmount(250), 250);
});

test('a cashier cannot self-confirm wallet payments or manually verify transfers before database access', async () => {
  assert.throws(() => assertWalletPermission(cashier, walletVerifyPermissions));
  await assert.rejects(createPendingWalletTransfer({ ...input, confirmed: true }, cashier), /permission/);
  await assert.rejects(manualVerifyWalletTransfer({ transferId, action: 'CONFIRM' }, cashier), /permission/);
  const onlineCreator = { ...cashier, permissions: ['online.create'] };
  await assert.rejects(createPendingWalletTransfer(input, onlineCreator), /permission/);
  assert.doesNotThrow(() => assertWalletPermission({ ...cashier, permissions: ['system.admin'] }, walletVerifyPermissions));
});

test('manual wallet actions reject omitted and arbitrary actions instead of treating them as confirmation', () => {
  for (const action of [undefined, null, '', 'approve', true]) assert.throws(() => parseWalletAction({ transferId, action }));
  assert.deepEqual(parseWalletAction({ transferId, action: 'REJECT' }), { transferId, action: 'REJECT', notes: undefined });
});

test('wallet pagination is bounded and rejects duplicate or unknown parameters', () => {
  assert.deepEqual(parseWalletPage(new URLSearchParams()), { limit: 50, offset: 0 });
  assert.deepEqual(parseWalletPage(new URLSearchParams('limit=200&offset=100000')), { limit: 200, offset: 100000 });
  for (const query of ['limit=-1', 'limit=201', 'limit=NaN', 'limit=0', 'offset=100001', 'offset=1.5', 'limit=2&limit=3', 'branchId=anything']) assert.throws(() => parseWalletPage(new URLSearchParams(query)));
});

test('payment replay identity includes provider, amount, target, reference and sender', () => {
  const parsed = parseWalletCreate(input);
  assert.equal(sameWalletRequest(stored, parsed), true);
  for (const changed of [{ ...parsed, amount: 251 }, { ...parsed, senderPhone: '01112345678' },
    { ...parsed, referenceNumber: 'OTHER123' }, { ...parsed, saleId: transferId }, { ...parsed, provider: 'INSTAPAY' as const }]) {
    assert.equal(sameWalletRequest(stored, changed), false);
  }
});

test('finalized wallet statuses are immutable and repeated verification is idempotent', () => {
  assert.equal(nextWalletStatus('PENDING', 'CONFIRM'), 'CONFIRMED');
  assert.equal(nextWalletStatus('CONFIRMED', 'CONFIRM'), 'CONFIRMED');
  assert.equal(nextWalletStatus('REJECTED', 'REJECT'), 'REJECTED');
  assert.throws(() => nextWalletStatus('CONFIRMED', 'REJECT'));
  assert.throws(() => nextWalletStatus('REJECTED', 'CONFIRM'));
  assert.throws(() => nextWalletStatus('EXPIRED', 'CONFIRM'));
});

test('incoming SMS parses Arabic digits and explicit reference without guessing phone as reference', () => {
  const parsed = parseEgyptianWalletSms('Vodafone تم استلام مبلغ ٢٥٠.٠٠ ج.م من رقم ٠١٠١٢٣٤٥٦٧٨ كود العملية: VF982341.');
  assert.deepEqual(parsed, { provider: 'VODAFONE_CASH', amount: 250, senderPhone: input.senderPhone, reference: 'VF982341' });
  assert.equal(parseEgyptianWalletSms('Vodafone تم استلام مبلغ 250 ج.م من رقم 01012345678').reference, null);
});

test('outgoing and unknown-provider SMS cannot authorize an automatic payment', () => {
  for (const message of ['Vodafone تم إرسال مبلغ 250 ج.م مرجع: VF982341', 'Vodafone تم خصم مبلغ 250 ج.م مرجع: VF982341',
    'Vodafone sent 250 EGP ref: VF982341', 'Unknown تم استلام مبلغ 250 ج.م مرجع: VF982341',
    'Vodafone تم استلام مبلغ 250 ج.م ثم تم سحب المبلغ مرجع: VF982341']) assert.equal(parseEgyptianWalletSms(message).amount, null);
});

test('ambiguous balances and malformed monetary tokens never become an automatic credit', () => {
  for (const token of ['123456789012', '250.00001', '2.50.50']) {
    assert.equal(parseEgyptianWalletSms(`Vodafone تم استلام مبلغ ${token} ج.م مرجع: VF982341`).amount, null);
  }
  assert.equal(parseEgyptianWalletSms('Vodafone تم استلام مبلغ 250 ج.م ورصيد المحفظة 500 ج.م مرجع: VF982341').amount, null);
});

test('SMS input is bounded and body aliases are accepted only for the authenticated transport webhook', () => {
  const parsed = parseIncomingWalletSms({ body: 'received SMS' });
  assert.equal(parsed.body, 'received SMS');
  assert.equal(parseIncomingWalletSms({ message: 'received SMS' }, true).body, 'received SMS');
  for (const value of [{ body: 'x'.repeat(2001) }, { body: '' }, { message: 'a' },
    { body: 'a', text: 'b' }, { body: 'a', phone: '01199999999' }, { body: 'a', sender: 'x'.repeat(81) }]) assert.throws(() => parseIncomingWalletSms(value));
});
