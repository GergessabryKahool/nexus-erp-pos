import assert from 'node:assert/strict';
import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

/** Called only by the existing runner after it creates its generated test DB. */
export async function testCheckoutIntegrity({ request, check, database, main, other, warehouse, unit }) {
  const suffix = randomBytes(6).toString('hex');
  const category = (await database.query('INSERT INTO product_categories(code,name) VALUES($1,$2) RETURNING id', [`CHECKOUT-${suffix}`, 'Atomic checkout test'])).rows[0];
  const product = (await database.query('INSERT INTO products(sku,name,category_id,inventory_unit_id,sales_unit_id,tax_rate) VALUES($1,$2,$3,$4,$4,0) RETURNING id', [`CHECKOUT-${suffix}`, 'Atomic checkout test item', category.id, unit.id])).rows[0];
  await database.query('INSERT INTO product_prices(product_id,branch_id,unit_id,price,cost) VALUES($1,$2,$3,100,40)', [product.id, main.id, unit.id]);
  await database.query("INSERT INTO pricing_rules(name,rule_type,value,priority,category_id) VALUES('Atomic checkout fixture','FIXED_PRICE',100,2147483647,$1)", [category.id]);
  await database.query('INSERT INTO inventory_balances(warehouse_id,product_id,quantity,average_cost) VALUES($1,$2,100,40)', [warehouse.id, product.id]);
  const customer = (await database.query('INSERT INTO customers(code,name) VALUES($1,$2) RETURNING id', [`CHECKOUT-${suffix}`, 'Atomic checkout customer'])).rows[0];
  const password = randomBytes(24).toString('base64url');
  const salt = randomBytes(16).toString('base64url');
  const derived = await promisify(scryptCallback)(password, salt, 64);
  const cashier = (await database.query('INSERT INTO users(username,display_name,branch_id,password_hash) VALUES($1,$2,$3,$4) RETURNING id', [`checkout_${suffix}`, 'Atomic checkout cashier', main.id, `scrypt$${salt}$${derived.toString('base64url')}`])).rows[0];
  const role = (await database.query('INSERT INTO roles(code,name) VALUES($1,$2) RETURNING id', [`CHECKOUT-${suffix}`, 'Atomic checkout cashier'])).rows[0];
  await database.query("INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE code='sales.create'", [role.id]);
  await database.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)', [cashier.id, role.id]);
  const login = await request('/api/auth/login', { username: `checkout_${suffix}`, password }, 200, 'POST', '');
  const cashierCookie = login.response.headers.get('set-cookie').split(';')[0];
  const reference = label => `${label}-${suffix.toUpperCase()}`;
  const body = label => ({ sale: { requestKey: randomUUID(), branchId: main.id, warehouseId: warehouse.id, customerId: customer.id,
    items: [{ productId: product.id, unitId: unit.id, quantity: 1 }], payments: [{ method: 'WALLET', amount: 100 }], expectedTotal: 100 },
    wallet: { provider: 'INSTAPAY', senderPhone: '01012345678', amount: 100, referenceNumber: reference(label), confirmed: false } });
  const snapshot = async () => (await database.query(`SELECT
    (SELECT count(*)::int FROM sales) AS sales,
    (SELECT count(*)::int FROM sale_items) AS items,
    (SELECT count(*)::int FROM sale_payments) AS payments,
    (SELECT count(*)::int FROM sale_idempotency) AS retries,
    (SELECT count(*)::int FROM wallet_transfers) AS wallets,
    (SELECT count(*)::int FROM inventory_movements) AS movements,
    (SELECT count(*)::int FROM journal_entries) AS journals,
    (SELECT count(*)::int FROM audit_logs WHERE action IN ('SALE_COMPLETED','WALLET_TRANSFER_CREATED')) AS audit,
    (SELECT sum(quantity)::text FROM inventory_balances WHERE product_id=$1) AS stock`, [product.id])).rows[0];

  await check('atomic checkout rejects anonymous, forged evidence and cross-branch cashier requests without business writes', async () => {
    const before = await snapshot();
    const input = body('GUARD');
    await request('/api/checkout', input, 401, 'POST', '');
    await request('/api/checkout', { ...input, wallet: { ...input.wallet, confirmed: true } }, 403, 'POST', cashierCookie);
    await request('/api/checkout', { ...input, sale: { ...input.sale, branchId: other.id } }, 403, 'POST', cashierCookie);
    await request('/api/checkout', { ...input, wallet: { ...input.wallet, saleId: randomUUID() } }, 400);
    await request('/api/checkout', { ...input, wallet: { ...input.wallet, verifiedBy: cashier.id } }, 400);
    await request('/api/checkout', { sale: input.sale }, 400);
    await request('/api/checkout', { ...input, wallet: { ...input.wallet, amount: 1 } }, 400);
    assert.deepEqual(await snapshot(), before);
  });

  const pendingBody = body('PENDING');
  let pending;
  await check('atomic wallet checkout commits its sale, stock, payment, ledger and pending evidence together', async () => {
    const before = await snapshot();
    pending = (await request('/api/checkout', pendingBody, 201, 'POST', cashierCookie)).data;
    assert.equal(pending.wallet.status, 'PENDING');
    const after = await snapshot();
    for (const key of ['sales', 'items', 'payments', 'retries', 'wallets', 'movements']) assert.equal(after[key], before[key] + 1, key);
    assert.equal(after.journals, before.journals + 2, 'sale and stock cost journals');
    assert.equal(after.audit, before.audit + 2);
    assert.equal(Number(after.stock), Number(before.stock) - 1);
    const transfer = (await database.query('SELECT status,verified_at,verified_by,amount FROM wallet_transfers WHERE sale_id=$1', [pending.sale.id])).rows[0];
    assert.equal(transfer.status, 'PENDING'); assert.equal(transfer.verified_at, null); assert.equal(transfer.verified_by, null); assert.equal(Number(transfer.amount), 100);
  });

  await check('repeated atomic checkout returns the same sale and wallet without duplicate stock or journals', async () => {
    const before = await snapshot();
    const retries = await Promise.all([request('/api/checkout', pendingBody, 201, 'POST', cashierCookie), request('/api/checkout', pendingBody, 201, 'POST', cashierCookie)]);
    assert.ok(retries.every(result => result.data.sale.id === pending.sale.id && result.data.wallet.status === 'PENDING'));
    assert.deepEqual(await snapshot(), before);
  });

  await check('atomic retry keys reject changed payment notes, references or confirmation intent', async () => {
    const adminBody = body('IMMUTABLE');
    await request('/api/checkout', adminBody, 201);
    const before = await snapshot();
    for (const patch of [{ notes: 'changed evidence' }, { referenceNumber: reference('CHANGED') }, { confirmed: true }])
      await request('/api/checkout', { ...adminBody, wallet: { ...adminBody.wallet, ...patch } }, 409);
    assert.deepEqual(await snapshot(), before);
  });

  const conflict = body('PENDING');
  await check('reused receiving references roll back the new sale, stock, ledger, audit and retry record', async () => {
    const before = await snapshot();
    await request('/api/checkout', conflict, 409);
    assert.deepEqual(await snapshot(), before);
    assert.equal((await database.query('SELECT 1 FROM sale_idempotency WHERE request_key=$1', [conflict.sale.requestKey])).rowCount, 0);
  });

  await check('a failed atomic checkout key can be retried with corrected evidence after full rollback', async () => {
    const result = (await request('/api/checkout', { ...conflict, wallet: { ...conflict.wallet, referenceNumber: reference('CORRECTED') } }, 201)).data;
    assert.equal(result.wallet.status, 'PENDING');
    assert.equal((await database.query('SELECT 1 FROM wallet_transfers WHERE sale_id=$1', [result.sale.id])).rowCount, 1);
  });

  await check('concurrent first submissions of one atomic checkout commit exactly one sale and wallet', async () => {
    const input = body('CONCURRENT');
    const before = await snapshot();
    const results = await Promise.all([request('/api/checkout', input, 201), request('/api/checkout', input, 201)]);
    assert.equal(results[0].data.sale.id, results[1].data.sale.id);
    const after = await snapshot();
    for (const key of ['sales', 'items', 'payments', 'retries', 'wallets', 'movements']) assert.equal(after[key], before[key] + 1, key);
    assert.equal(after.journals, before.journals + 2, 'sale and stock cost journals');
    assert.equal(Number(after.stock), Number(before.stock) - 1);
  });

  await check('incorrect server totals and insufficient stock leave no wallet or sale behind', async () => {
    const input = body('INVALID');
    const before = await snapshot();
    await request('/api/checkout', { ...input, sale: { ...input.sale, expectedTotal: 99 } }, 400);
    await request('/api/checkout', { ...input, sale: { ...input.sale, items: [{ ...input.sale.items[0], quantity: 1000 }], payments: [{ method: 'WALLET', amount: 100000 }], expectedTotal: 100000 }, wallet: { ...input.wallet, amount: 100000 } }, 400);
    assert.deepEqual(await snapshot(), before);
  });

  await check('mixed atomic payments register only the wallet portion instead of the full sale amount', async () => {
    const input = body('SPLIT');
    input.sale.payments = [{ method: 'WALLET', amount: 40 }, { method: 'CARD', amount: 60 }];
    input.wallet.amount = 40;
    const result = (await request('/api/checkout', input, 201)).data;
    assert.equal(Number((await database.query('SELECT amount FROM wallet_transfers WHERE sale_id=$1', [result.sale.id])).rows[0].amount), 40);
    assert.equal(result.sale.total, 100);
  });

  await check('finance-authorized atomic confirmation records the authenticated verifier and remains replay-safe', async () => {
    const input = body('CONFIRMED'); input.wallet.confirmed = true;
    const result = (await request('/api/checkout', input, 201)).data;
    assert.equal(result.wallet.status, 'CONFIRMED');
    const transfer = (await database.query('SELECT verified_at,verified_by FROM wallet_transfers WHERE sale_id=$1', [result.sale.id])).rows[0];
    assert.ok(transfer.verified_at); assert.ok(transfer.verified_by);
    const before = await snapshot();
    assert.equal((await request('/api/checkout', input, 201)).data.sale.id, result.sale.id);
    assert.deepEqual(await snapshot(), before);
  });
}
