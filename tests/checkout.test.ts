import assert from 'node:assert/strict';
import test from 'node:test';
import { saveCheckout, registerCheckoutWallet, type CheckoutRequest } from '../src/lib/client/checkout';

const checkout: CheckoutRequest = { requestKey: 'same-checkout', branchId: 'branch', warehouseId: 'warehouse', items: [], payments: [{ method: 'WALLET', amount: 100 }] };
const draft = { provider: 'VODAFONE_CASH' as const, senderPhone: '', referenceNumber: 'TEST-REF', amount: 100, confirmed: false };
const sale = { id: 'saved-sale', saleNumber: 'INV-TEST', total: '100.00' };

test('wallet checkout submits sale and transfer evidence in one HTTP request', async () => {
  const original = globalThis.fetch;
  const requests: { path: string; body: unknown }[] = [];
  try {
    globalThis.fetch = async (input, init) => {
      requests.push({ path: String(input), body: JSON.parse(String(init?.body)) });
      return Response.json({ sale, wallet: { kind: 'registered', status: 'PENDING' } });
    };
    const result = await saveCheckout(checkout, draft);
    assert.deepEqual(result, { sale: { ...sale, total: 100 }, wallet: { kind: 'registered', status: 'PENDING' } });
    assert.deepEqual(requests, [{ path: '/api/checkout', body: { sale: checkout, wallet: draft } }]);
  } finally { globalThis.fetch = original; }
});

test('atomic checkout errors never fall back to independently saving a sale or transfer', async () => {
  const original = globalThis.fetch;
  const paths: string[] = [];
  try {
    globalThis.fetch = async input => { paths.push(String(input)); return Response.json({ error: 'Payment reference already used.' }, { status: 409 }); };
    await assert.rejects(saveCheckout(checkout, draft), /reference already used/);
    assert.deepEqual(paths, ['/api/checkout']);
  } finally { globalThis.fetch = original; }
});

test('unknown checkout outcomes preserve the original sale key and payment evidence for retry', async () => {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  try {
    globalThis.fetch = async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) throw new TypeError('Connection interrupted after commit.');
      return Response.json({ sale, wallet: { status: 'PENDING' } });
    };
    await assert.rejects(saveCheckout(checkout, draft), /Connection interrupted/);
    assert.equal((await saveCheckout(checkout, draft)).sale.id, sale.id);
    assert.deepEqual(bodies[0], bodies[1]);
  } finally { globalThis.fetch = original; }
});

test('confirmation comes from the committed server response instead of the submitted checkbox', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ sale, wallet: { status: 'PENDING' } });
    assert.deepEqual((await saveCheckout(checkout, { ...draft, confirmed: true })).wallet, { kind: 'registered', status: 'PENDING' });
    globalThis.fetch = async () => Response.json({ sale, wallet: { status: 'CONFIRMED' } });
    assert.deepEqual((await saveCheckout(checkout, draft)).wallet, { kind: 'registered', status: 'CONFIRMED' });
  } finally { globalThis.fetch = original; }
});

test('invalid atomic responses stay uncertain and non-wallet sales retain the established API', async () => {
  const original = globalThis.fetch;
  try {
    for (const response of [{ sale }, { sale, wallet: { status: 'PAID' } }, { sale: { ...sale, id: null }, wallet: { status: 'PENDING' } }]) {
      globalThis.fetch = async () => Response.json(response);
      await assert.rejects(saveCheckout(checkout, draft), /verified/);
    }
    globalThis.fetch = async input => { assert.equal(String(input), '/api/sales'); return Response.json(sale); };
    assert.equal((await saveCheckout({ ...checkout, payments: [{ method: 'CARD', amount: 100 }] })).wallet, null);
  } finally { globalThis.fetch = original; }
});

test('legacy saved invoices can still recover their linked wallet without another sale', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), '/api/payments/wallet');
      assert.equal(JSON.parse(String(init?.body)).saleId, sale.id);
      return Response.json({ status: 'PENDING' });
    };
    assert.equal(await registerCheckoutWallet({ ...draft, saleId: sale.id }), 'PENDING');
  } finally { globalThis.fetch = original; }
});
