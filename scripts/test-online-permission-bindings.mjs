import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// This is a role-specific API/SQL authorization suite. It complements (and does
// not replace) the browser role controls and the all-grants business lifecycle.
export async function testOnlinePermissionBindings({ request, check, database, main, other, warehouse, unit }) {
  const suffix = randomBytes(4).toString('hex'), rows = [], actors = {};
  const actionCodes = ['create', 'import', 'prepare', 'dispatch', 'deliver', 'return', 'finance', 'couriers'];
  async function actor(label, permissions) {
    const username = `online-bind-${label}-${suffix}`, password = randomBytes(24).toString('base64url');
    const created = (await request('/api/users', { username, displayName: `Online binding ${label}`, password,
      branchId: main.id, permissions }, 201)).data;
    const login = await request('/api/auth/login', { username, password }, 200, 'POST', '');
    const session = login.response.headers.get('set-cookie').split(';')[0];
    const me = (await request('/api/me', undefined, 200, 'GET', session)).data;
    assert.deepEqual([...me.actor.permissions].sort(), [...permissions].sort());
    return { id: created.id, session };
  }
  const viewer = await actor('view', ['online.view']);
  const noView = await actor('no-view', actionCodes.map(code => 'online.' + code));
  for (const code of actionCodes) actors[code] = await actor(code, ['online.view', 'online.' + code]);
  const directory = 'docs/audit/phase-closure-20261025';
  const stage = process.env.PERMISSION_BINDINGS_STAGE === 'before-build' ? 'before-build' : 'after';
  const buildId = (await readFile('.next/BUILD_ID', 'utf8')).trim();
  const verify = async (name, permission, method, path, fn) => {
    const evidence = { name, permission, method, path, status: 'pending' }; rows.push(evidence);
    try { await check(name, fn); evidence.status = 'pass'; }
    catch (error) { evidence.status = 'fail'; evidence.error = error.message; throw error; }
  };
  const snapshot = async () => (await database.query(`SELECT
    (SELECT count(*)::int FROM online_orders) AS orders,
    (SELECT coalesce(sum(version),0)::text FROM online_orders) AS versions,
    (SELECT count(*)::int FROM online_order_events) AS events,
    (SELECT count(*)::int FROM online_couriers) AS couriers,
    (SELECT coalesce(sum(balance),0)::text FROM online_couriers) AS courier_balance,
    (SELECT count(*)::int FROM online_courier_transactions) AS transactions,
    (SELECT count(*)::int FROM inventory_movements) AS movements,
    (SELECT count(*)::int FROM journal_entries) AS journals`)).rows[0];
  const denyMissing = async (permission, path, body, method = 'POST') => {
    await verify(`online.${permission} denies view-only and missing-section users without writes`, 'online.' + permission, method, path, async () => {
      const before = await snapshot();
      await request(path, body, 403, method, viewer.session);
      await request(path, body, 403, method, noView.session);
      assert.deepEqual(await snapshot(), before);
    });
  };
  let product, order, courier;
  const orderBody = (extra = {}) => ({ requestKey: randomUUID(), warehouseId: warehouse.id,
    customerName: 'عميل اختبار الصلاحيات', customerPhone: '01099900001', address: 'عنوان اختبار محلي',
    deliveryMode: 'DELIVERY', shippingTotal: 0, platform: 'PERMISSION-BINDINGS',
    items: [{ productId: product.id, quantity: 1 }], ...extra });
  const savedOrder = async id => (await database.query('SELECT status,version,notes,courier_id,sale_id FROM online_orders WHERE id=$1', [id])).rows[0];
  const otherWarehouse = (await database.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active LIMIT 1', [other.id])).rows[0];
  const foreign = (await database.query(`INSERT INTO online_orders(branch_id,warehouse_id,customer_name,customer_phone,address,delivery_mode)
    VALUES($1,$2,'Foreign permission fixture','01099900002','Foreign branch fixture','DELIVERY') RETURNING id,version`, [other.id, otherWarehouse.id])).rows[0];
  async function branchDeny(permission, path, body, method = 'POST') {
    await verify(`online.${permission} rejects foreign branch object without writes`, 'online.' + permission, method, path, async () => {
      const before = await snapshot();
      await request(path, body, 403, method, actors[permission].session);
      assert.deepEqual(await snapshot(), before);
    });
  }
  async function action(kind, permission, nextStatus, extra = {}) {
    const body = { requestKey: randomUUID(), action: kind, version: order.version, ...extra };
    await denyMissing(permission, '/api/online/' + order.id, body);
    await branchDeny(permission, '/api/online/' + foreign.id, { ...body, requestKey: randomUUID(), version: foreign.version });
    await verify(`online.${permission} alone with section view performs ${kind} and persists ${nextStatus}`, 'online.' + permission, 'POST', '/api/online/[id]', async () => {
      const previous = order.version;
      Object.assign(order, (await request('/api/online/' + order.id, body, 200, 'POST', actors[permission].session)).data);
      assert.equal(order.status, nextStatus); assert.equal(order.version, previous + 1);
      const stored = await savedOrder(order.id); assert.equal(stored.status, nextStatus); assert.equal(stored.version, order.version);
      const event = (await database.query('SELECT action,created_by FROM online_order_events WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1', [order.id])).rows[0];
      assert.equal(event.action, kind); assert.equal(event.created_by, actors[permission].id);
    });
  }
  try {
    product = (await request('/api/products', { sku: `ONLINE-BIND-${suffix}`, name: 'منتج اختبار صلاحيات',
      inventoryUnitId: unit.id, salesUnitId: unit.id, branchId: main.id, price: 100, cost: 60, taxRate: 0 }, 201)).data;
    await request('/api/inventory/workspace', { requestKey: randomUUID(), warehouseId: warehouse.id,
      productId: product.id, action: 'RECEIPT', quantity: 20, unitCost: 60, notes: 'Isolated role binding fixture' }, 201);
    const body = orderBody();
    await denyMissing('create', '/api/online', body);
    await branchDeny('create', '/api/online', orderBody({ warehouseId: otherWarehouse.id }));
    await verify('online.create with section view creates a persisted draft', 'online.create', 'POST', '/api/online', async () => {
      order = (await request('/api/online', body, 201, 'POST', actors.create.session)).data;
      assert.equal((await savedOrder(order.id)).status, 'DRAFT');
      assert.equal((await database.query('SELECT created_by FROM online_orders WHERE id=$1', [order.id])).rows[0].created_by, actors.create.id);
    });
    await denyMissing('create', '/api/online/' + order.id, { ...body, requestKey: randomUUID(), version: order.version }, 'PATCH');
    await branchDeny('create', '/api/online/' + foreign.id, { ...body, requestKey: randomUUID(), version: foreign.version, warehouseId: otherWarehouse.id }, 'PATCH');
    await verify('online.create with section view edits a persisted draft', 'online.create', 'PATCH', '/api/online/[id]', async () => {
      Object.assign(order, (await request('/api/online/' + order.id, { ...body, requestKey: randomUUID(), version: order.version, notes: 'تعديل مثبت في القاعدة' }, 200, 'PATCH', actors.create.session)).data);
      assert.equal((await savedOrder(order.id)).notes, 'تعديل مثبت في القاعدة');
    });
    await verify('online.view reads own order events and denies foreign branch detail/list overrides', 'online.view', 'GET', '/api/online and /api/online/[id]', async () => {
      const events = (await request('/api/online/' + order.id, undefined, 200, 'GET', viewer.session)).data.events;
      assert.ok(events.some(row => row.action === 'create')); assert.ok(events.some(row => row.action === 'edit'));
      await request('/api/online/' + foreign.id, undefined, 403, 'GET', viewer.session);
      await request('/api/online?branchId=' + other.id, undefined, 403, 'GET', viewer.session);
      await request('/api/online', undefined, 403, 'GET', noView.session);
      await request('/api/online/' + order.id, undefined, 403, 'GET', noView.session);
      assert.ok((await request('/api/online', undefined, 200, 'GET', viewer.session)).data.orders.every(row => row.branch_id === main.id));
    });
    const courierBody = { requestKey: randomUUID(), branchId: main.id, name: `Role courier ${suffix}`, phone: '01099900003' };
    await denyMissing('couriers', '/api/online/couriers', courierBody);
    await branchDeny('couriers', '/api/online/couriers', { ...courierBody, requestKey: randomUUID(), branchId: other.id });
    await verify('online.couriers with section view creates and edits a persisted own courier', 'online.couriers', 'POST', '/api/online/couriers', async () => {
      courier = (await request('/api/online/couriers', courierBody, 200, 'POST', actors.couriers.session)).data;
      await request('/api/online/couriers', { ...courierBody, requestKey: randomUUID(), id: courier.id, name: `Edited courier ${suffix}` }, 200, 'POST', actors.couriers.session);
      const stored = (await database.query('SELECT name,created_by,branch_id FROM online_couriers WHERE id=$1', [courier.id])).rows[0];
      assert.equal(stored.name, `Edited courier ${suffix}`); assert.equal(stored.created_by, actors.couriers.id); assert.equal(stored.branch_id, main.id);
    });
    await action('confirm', 'prepare', 'CONFIRMED');
    await action('prepare', 'prepare', 'PREPARED');
    await action('assign', 'dispatch', 'ASSIGNED', { courierId: courier.id });
    await action('unassign', 'dispatch', 'PREPARED');
    await action('assign', 'dispatch', 'ASSIGNED', { courierId: courier.id });
    await action('dispatch', 'dispatch', 'OUT_FOR_DELIVERY');
    await action('deliver', 'deliver', 'DELIVERED');
    await verify('role-specific dispatch and delivery persist stock, sale, and courier receivable', 'online.dispatch + online.deliver', 'POST', '/api/online/[id]', async () => {
      assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [product.id, warehouse.id])).rows[0].quantity), 19);
      assert.equal(Number((await database.query('SELECT total FROM sales WHERE id=$1', [order.saleId])).rows[0].total), 100);
      assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1', [courier.id])).rows[0].balance), 100);
    });
    const money = { requestKey: randomUUID(), courierId: courier.id, kind: 'DEDUCTION', amount: 10, notes: 'Isolated approved deduction' };
    await denyMissing('finance', '/api/online/finance', money);
    const foreignCourier = (await database.query("INSERT INTO online_couriers(branch_id,name,balance) VALUES($1,'Foreign finance fixture',50) RETURNING id", [other.id])).rows[0];
    await branchDeny('finance', '/api/online/finance', { ...money, requestKey: randomUUID(), courierId: foreignCourier.id });
    await verify('online.finance with section view posts an own courier deduction and balanced journal', 'online.finance', 'POST', '/api/online/finance', async () => {
      const result = (await request('/api/online/finance', money, 200, 'POST', actors.finance.session)).data;
      assert.equal(result.balance, 90);
      assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1', [courier.id])).rows[0].balance), 90);
      const saved = (await database.query('SELECT created_by,kind,amount FROM online_courier_transactions WHERE id=$1', [result.id])).rows[0];
      assert.equal(saved.created_by, actors.finance.id); assert.equal(saved.kind, 'DEDUCTION'); assert.equal(Number(saved.amount), 10);
    });
    await action('request-return', 'return', 'RETURN_PENDING', { notes: 'Customer return test' });
    await action('receive-return', 'return', 'RETURNED', { notes: 'Inspected return test', condition: 'RESELLABLE', refundMethod: 'CARD' });
    await verify('role-specific return restores stock and persists a card refund', 'online.return', 'POST', '/api/online/[id]', async () => {
      assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [product.id, warehouse.id])).rows[0].quantity), 20);
      assert.equal(Number(order.refundTotal), 100);
      assert.equal((await savedOrder(order.id)).status, 'RETURNED');
    });
    await verify('exchange creation requires both create and return and persists the original order link', 'online.create + online.return', 'POST', '/api/online', async () => {
      const body = orderBody({ exchangeForId: order.id });
      const before = await snapshot();
      await request('/api/online', body, 403, 'POST', actors.create.session);
      await request('/api/online', body, 403, 'POST', actors.return.session);
      await request('/api/online', body, 403, 'POST', noView.session);
      assert.deepEqual(await snapshot(), before);
      const exchangeActor = await actor('exchange', ['online.view', 'online.create', 'online.return']);
      const created = (await request('/api/online', body, 201, 'POST', exchangeActor.session)).data;
      const stored = (await database.query('SELECT exchange_for_id,created_by,status FROM online_orders WHERE id=$1', [created.id])).rows[0];
      assert.equal(stored.exchange_for_id, order.id); assert.equal(stored.created_by, exchangeActor.id); assert.equal(stored.status, 'DRAFT');
    });
    const cancelOrder = (await request('/api/online', orderBody(), 201, 'POST', actors.create.session)).data;
    const savedMainOrder = order; order = cancelOrder;
    await action('cancel', 'create', 'CANCELLED', { notes: 'Permission cancellation test' });
    order = savedMainOrder;
    const importBody = { orders: [orderBody({ externalReference: `IMPORT-BIND-${suffix}` })] };
    await denyMissing('import', '/api/online/import', importBody);
    await verify('online.import with section view reports foreign branch import as rejected without writes', 'online.import', 'POST', '/api/online/import', async () => {
      const before = await snapshot();
      const response = (await request('/api/online/import', { orders: [orderBody({ warehouseId: otherWarehouse.id, externalReference: `FOREIGN-BIND-${suffix}` })] }, 207, 'POST', actors.import.session)).data;
      assert.equal(response.imported, 0); assert.equal(response.failed, 1); assert.deepEqual(await snapshot(), before);
    });
    await verify('online.import with section view persists own imported draft without create permission', 'online.import', 'POST', '/api/online/import', async () => {
      const response = (await request('/api/online/import', importBody, 201, 'POST', actors.import.session)).data;
      assert.equal(response.imported, 1); assert.equal(response.failed, 0);
      const saved = (await database.query('SELECT status,branch_id,created_by FROM online_orders WHERE id=$1', [response.results[0].id])).rows[0];
      assert.equal(saved.status, 'DRAFT'); assert.equal(saved.branch_id, main.id); assert.equal(saved.created_by, actors.import.id);
    });
  } finally {
    await mkdir(directory, { recursive: true });
    await writeFile(`${directory}/permission-online-actions-${stage}.json`, JSON.stringify({ at: new Date().toISOString(), buildId,
      databaseIsolated: true, providersDisabled: true, execution: 'Actual HTTP + PostgreSQL; no application mocks',
      passed: rows.filter(row => row.status === 'pass').length, failed: rows.filter(row => row.status === 'fail').length,
      onlinePrint: 'Client-only print permission: API has no print operation. Browser control coverage is tracked separately.', rows }, null, 2));
  }
}
