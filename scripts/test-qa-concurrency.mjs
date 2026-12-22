// Launched only by the isolated integration runner. Each browser context has its
// own authenticated cookie jar. Requests originate in Chromium, not Node fetch.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from '@playwright/test';

// Wait for both Next.js requests to actually reach PostgreSQL. Include indirect
// blockers, e.g. a retry waiting on the first request's idempotency lock.
async function overlap(database, table, start) {
  assert.ok(['inventory_balances', 'sales', 'customer_invoices', 'products', 'users', 'shifts', 'customers', 'gift_cards', 'restaurant_orders'].includes(table));
  const gate = await database.connect();
  let both, waiting = 0, finished = false;
  try {
    await gate.query('BEGIN');
    await gate.query("SET LOCAL lock_timeout = '5s'");
    await gate.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
    const { pid } = (await gate.query('SELECT pg_backend_pid() AS pid')).rows[0];
    both = Promise.all(start());
    both.then(() => { finished = true; }, () => { finished = true; });
    const deadline = Date.now() + 8000;
    while (!finished && Date.now() < deadline) {
      waiting = (await database.query(`WITH RECURSIVE blocked(pid) AS (
        VALUES ($1::int)
        UNION
        SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
        WHERE a.datname=current_database() AND a.backend_type='client backend'
      ) SELECT pid FROM blocked WHERE pid<>$1`, [pid])).rowCount;
      if (waiting >= 2) break;
      await wait(15);
    }
  } finally {
    try { await gate.query('ROLLBACK'); } finally { gate.release(); }
  }
  const responses = await both;
  assert.equal(waiting, 2, `Did not observe two blocked transactions on ${table}. ${summary(responses)}`);
  return responses;
}

const summary = responses => responses.map(r => [r.status, r.data.error].join(' ')).join(' | ');
function statuses(responses, ...expected) {
  assert.deepEqual(responses.map(r => r.status).sort(), expected.sort(), summary(responses));
}

async function api(actor, path, body, method = body ? 'POST' : 'GET') {
  return actor.page.evaluate(async ({ path, body, method }) => {
    const response = await fetch(path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      cache: 'no-store', signal: AbortSignal.timeout(20000)
    });
    return { status: response.status, data: await response.json() };
  }, { path, body, method });
}

async function submit(actor, path, body, expected = 201, method) {
  const response = await api(actor, path, body, method);
  assert.equal(response.status, expected, `${actor.label} ${path} - ${summary([response])}`);
  return response.data;
}

export async function testQaConcurrency({ request, check, database, main, otherWarehouse, warehouse, unit, base, password }) {
  const row = async (sql, params = []) => (await database.query(sql, params)).rows[0];
  assert.match((await row('SELECT current_database() AS name')).name, /^gerges_review_\d+_[a-f0-9]{8}$/);
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const branchId = main.id, warehouseId = warehouse.id, unitId = unit.id;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const exceptions = [];
  async function signIn(label, permissions) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', error => exceptions.push(error.message));
    await page.goto(base + '/api/health');
    const username = permissions ? 'race_' + label : 'admin';
    const secret = permissions ? randomBytes(24).toString('hex') : password;
    const created = permissions && (await request('/api/users', {
      username, displayName: 'Race ' + label, password: secret, permissions, branchId
    }, 201)).data;
    const actor = { label, page };
    await submit(actor, '/api/auth/login', { username, password: secret }, 200);
    const { actor: me } = await submit(actor, '/api/me', undefined, 200);
    if (created) assert.equal(me.id, created.id);
    actor.id = me.id;
    return actor;
  }

  async function open(actor) {
    const register = await row(`INSERT INTO cash_registers(branch_id,code,name)
      VALUES($1,$2,'QA concurrency register') RETURNING id`, [branchId, actor.label]);
    actor.registerId = register.id;
  }

  const receipt = (productId, quantity) => ({
    warehouseId, productId, quantity, unitCost: 60, action: 'RECEIPT', notes: 'QA concurrency receipt', requestKey: randomUUID()
  });

  async function product(label, quantity) {
    const record = (await request('/api/products', {
      sku: 'RACE-' + label, name: 'QA ' + label, inventoryUnitId: unitId,
      salesUnitId: unitId, branchId, price: 100, cost: 60, taxRate: 0
    }, 201)).data;
    if (quantity) await request('/api/inventory/workspace', receipt(record.id, quantity), 201);
    return record.id;
  }

  const sell = (actor, productId, customerId) => api(actor, '/api/sales', ticket(actor, productId, customerId));
  const ticket = (actor, productId, customerId) => ({
    branchId, warehouseId, shiftId: actor.shiftId, customerId, requestKey: randomUUID(), expectedTotal: 100,
    items: [{ productId, unitId, quantity: 1 }], payments: [{ method: customerId ? 'CREDIT' : 'CASH', amount: 100 }]
  });
  async function stock(productId, physical, reserved = 0, location = warehouseId) {
    const result = await row(`SELECT quantity::float8, reserved_quantity::float8 AS reserved, average_cost::float8 AS cost
      FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2`, [location, productId]);
    assert.deepEqual(result, { quantity: physical, reserved, cost: 60 });
  }
  const cash = async actor => Number((await row('SELECT expected_cash FROM shifts WHERE id=$1', [actor.shiftId])).expected_cash);
  const salesCount = async productId => Number((await row('SELECT count(*) AS n FROM sale_items WHERE product_id=$1', [productId])).n);

  try {
    const grants = ['sales.create', 'sales.return', 'shifts.open', 'shifts.close', 'cash.view', 'restaurant.orders', 'restaurant.kitchen'];
    const a = await signIn('cashier_a', grants);
    const b = await signIn('cashier_b', grants);
    const keeper = await signIn('keeper', ['inventory.view', 'inventory.receive', 'transfers.create', 'transfers.approve', 'transfers.dispatch', 'products.view', 'products.edit']);
    const seller = await signIn('seller', ['online.create', 'online.prepare', 'online.view', 'products.view', 'products.edit']);
    const accountant = await signIn('accountant', ['cash.move']);
    const reader = await signIn('viewer', ['dashboard.view', 'inventory.view']);
    const owner = await signIn('owner');
    await open(a);
    await open(b);
    const balances = '/api/inventory/balances?branchId=' + branchId;
    const failures = [];
    for (let round = 1; round <= 3; round++) {
      const run = async (label, fn) => {
        try { await check(`concurrency round ${round} ${label}`, fn); }
        catch (error) {
          const failure = `round ${round} ${label} - ${error.message}`;
          console.error('FAIL ' + failure);
          failures.push(failure);
        }
      };
      for (const actor of [a, b]) {
        actor.shiftId = (await submit(actor, '/api/shifts', {
          action: 'open', openingCash: 1000, branchId, cashRegisterId: actor.registerId, requestKey: randomUUID()
        })).id;
      }

      await run('A last unit', async () => {
        const id = await product('A' + round, 1);
        const result = await overlap(database, 'inventory_balances', () => [sell(a, id), sell(b, id)]);
        statuses(result, 201, 400);
        assert.match(result.find(r => r.status === 400).data.error, /insufficient available inventory/i);
        assert.equal(await salesCount(id), 1);
        await stock(id, 0);
        const winner = result[0].status === 201 ? a : b;
        assert.equal(await cash(winner), 1100);
        assert.equal(await cash(winner === a ? b : a), 1000);
        assert.deepEqual(await row(`SELECT created_by,base_quantity::float8 AS qty FROM inventory_movements
          WHERE product_id=$1 AND movement_type='SALE_ISSUE'`, [id]), { created_by: winner.id, qty: -1 });
      });

      await run('B dispatch and sale', async () => {
        const id = await product('B' + round, 2);
        const transfer = await submit(keeper, '/api/transfers', {
          sourceWarehouseId: warehouseId, destinationWarehouseId: otherWarehouse.id,
          items: [{ productId: id, unitId, quantity: 1 }], requestKey: randomUUID()
        });
        const path = '/api/transfers/' + transfer.id + '/status';
        for (const status of ['PENDING_APPROVAL', 'APPROVED', 'LOADED']) {
          await submit(keeper, path, { status, requestKey: randomUUID() }, 200);
        }
        statuses(await overlap(database, 'inventory_balances', () => [
          api(keeper, path, { status: 'IN_TRANSIT', requestKey: randomUUID() }), sell(a, id)
        ]), 200, 201);
        await stock(id, 0);
        await submit(owner, path, { status: 'RECEIVED', requestKey: randomUUID() }, 200);
        await stock(id, 1, 0, otherWarehouse.id);
        assert.equal(await salesCount(id), 1);
        assert.deepEqual(await row(`SELECT count(*)::int AS n,sum(base_quantity)::float8 AS net
          FROM inventory_movements WHERE reference_id=$1`, [transfer.id]), { n: 2, net: 0 });
      });

      await run('C simultaneous product edits', async () => {
        const id = await product('C' + round, 0);
        const load = async actor => (await submit(actor, '/api/products?q=RACE-C' + round, undefined, 200)).products.find(p => p.id === id);
        const first = await load(keeper), second = await load(seller);
        const responses = await overlap(database, 'products', () => [
          api(keeper, '/api/products', { ...first, branchId, name: 'New name' }, 'PATCH'),
          api(seller, '/api/products', { ...second, branchId, price: 130 }, 'PATCH')
        ]);
        const after = await load(keeper);
        const changes = await row(`SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='PRODUCT_UPDATED'`, [id]);
        assert.ok(responses.some(r => r.status === 409),
          `Expected edit conflict. HTTP ${summary(responses)}. Persisted ${after.name} at ${after.price}. Product updates ${changes.n}`);
        statuses(responses, 200, 409);
        assert.equal(changes.n, 1);
        const renamed = responses[0].status === 200;
        assert.equal(after.name, renamed ? 'New name' : first.name);
        assert.equal(Number(after.price), renamed ? 100 : 130);
        await submit(renamed ? seller : keeper, '/api/products', { ...after, branchId, name: 'New name', price: 130 }, 200, 'PATCH');
        const merged = await load(seller);
        assert.equal(merged.name, 'New name');
        assert.equal(Number(merged.price), 130);
      });

      await run('D online order confirmation and last-unit sale', async () => {
        const id = await product('D' + round, 1);
        const order = await submit(seller, '/api/online', {
          requestKey: randomUUID(), warehouseId, customerName: 'Race buyer', customerPhone: '01012345678',
          address: 'QA fixture', deliveryMode: 'DELIVERY', platform: 'RACE', externalReference: 'D' + round,
          shippingTotal: 0, items: [{ productId: id, quantity: 1 }]
        });
        const result = await overlap(database, 'inventory_balances', () => [
          api(seller, '/api/online/' + order.id, { action: 'confirm', requestKey: randomUUID(), version: order.version }), sell(b, id)
        ]);
        const sold = result[1].status === 201;
        statuses(result, sold ? 201 : 200, 400);
        assert.equal(await salesCount(id), sold ? 1 : 0);
        await stock(id, sold ? 0 : 1, sold ? 0 : 1);
        const saved = await row('SELECT status FROM online_orders WHERE id=$1', [order.id]);
        assert.equal(saved.status === 'CONFIRMED', !sold);
      });

      await run('E customer payment and new credit invoice', async () => {
        const id = await product('E' + round, 2);
        const customer = await row(`INSERT INTO customers(code,name,credit_limit)
          VALUES($1,'Race customer',300) RETURNING id`, ['RACE-' + round]);
        const first = await sell(a, id, customer.id);
        statuses([first], 201);
        const invoice = await row('SELECT id FROM customer_invoices WHERE sale_id=$1', [first.data.id]);
        statuses(await overlap(database, 'customer_invoices', () => [
          api(accountant, '/api/actions/customer-payment', { id: invoice.id, amount: 40, method: 'BANK', requestKey: randomUUID() }),
          sell(b, id, customer.id)
        ]), 201, 201);
        const result = await row(`SELECT count(*)::int AS n, sum(total-paid_total-credit_total)::float8 AS due,
          sum(paid_total)::float8 AS paid FROM customer_invoices WHERE customer_id=$1`, [customer.id]);
        assert.deepEqual(result, { n: 2, due: 160, paid: 40 });
        assert.deepEqual(await row(`SELECT count(*)::int AS n, sum(amount)::float8 AS total
          FROM customer_payments WHERE customer_invoice_id=$1`, [invoice.id]), { n: 1, total: 40 });
        await stock(id, 0);
      });

      await run('F change permissions of active session', async () => {
        const path = '/api/users/' + reader.id;
        await submit(reader, balances, undefined, 200);
        const [changed, inFlight] = await overlap(database, 'users', () => [
          api(owner, path, { permissions: ['dashboard.view'] }, 'PATCH'), api(reader, balances)
        ]);
        statuses([changed], 200);
        assert.ok([200, 403].includes(inFlight.status), summary([inFlight]));
        await submit(reader, balances, undefined, 403);
        await submit(owner, path, { permissions: ['dashboard.view', 'inventory.view'] }, 200, 'PATCH');
        await submit(reader, balances, undefined, 200);
      });

      await run('G two returns against one sale', async () => {
        const id = await product('G' + round, 1);
        const sale = await sell(a, id);
        statuses([sale], 201);
        const totalBefore = await cash(a) + await cash(b);
        const item = await row('SELECT id FROM sale_items WHERE sale_id=$1', [sale.data.id]);
        const refund = actor => api(actor, '/api/returns', {
          saleId: sale.data.id, refundMethod: 'CASH', requestKey: randomUUID(),
          items: [{ saleItemId: item.id, quantity: 1, condition: 'RESELLABLE' }]
        });
        statuses(await overlap(database, 'sales', () => [refund(a), refund(b)]), 201, 400);
        await stock(id, 1);
        assert.equal(await cash(a) + await cash(b), totalBefore - 100);
        assert.deepEqual(await row(`SELECT count(*)::int AS n, sum(r.refund_total)::float8 AS refund, sum(i.quantity)::float8 AS qty
          FROM returns r JOIN return_items i ON i.return_id=r.id WHERE r.sale_id=$1 AND r.status='COMPLETED'`,
        [sale.data.id]), { n: 1, refund: 100, qty: 1 });
      });

      await run('H delayed checkout retry with the same request key', async () => {
        const id = await product('H' + round, 2);
        const before = await cash(b);
        const body = ticket(b, id);
        const result = await overlap(database, 'sales', () => [api(b, '/api/sales', body), api(b, '/api/sales', body)]);
        statuses(result, 201, 201);
        assert.equal(result[0].data.id, result[1].data.id);
        assert.equal(await salesCount(id), 1);
        await stock(id, 1);
        assert.equal(await cash(b), before + 100);
        assert.deepEqual(await row('SELECT count(*)::int AS n, sum(amount)::float8 AS paid FROM sale_payments WHERE sale_id=$1',
          [result[0].data.id]), { n: 1, paid: 100 });
      });

      await run('I owner stock report and goods receipt', async () => {
        const id = await product('I' + round, 2);
        const find = data => Number(data.balances.find(item => item.id === id).available);
        const [received, viewed] = await overlap(database, 'inventory_balances', () => [
          api(keeper, '/api/inventory/workspace', receipt(id, 3)), api(owner, balances)
        ]);
        statuses([received, viewed], 201, 200);
        assert.ok([2, 5].includes(find(viewed.data)));
        assert.equal(find(await submit(owner, balances, undefined, 200)), 5);
        await stock(id, 5);
      });

      await run('J two employees close the same shift', async () => {
        const actualCash = await cash(a);
        const close = actor => api(actor, '/api/shifts', {
          action: 'close', shiftId: a.shiftId, actualCash, expectedCash: actualCash, requestKey: randomUUID()
        });
        const results = await overlap(database, 'shifts', () => [close(a), close(b)]);
        statuses(results, 200, 400);
        const saved = await row(`SELECT status,closed_by,variance::float8,
          (SELECT count(*)::int FROM shift_closure_reports WHERE shift_id=s.id) AS reports,
          (SELECT count(*)::int FROM cash_movements WHERE shift_id=s.id AND movement_type='CLOSING') AS closures
          FROM shifts s WHERE id=$1`, [a.shiftId]);
        assert.deepEqual(saved, { status: 'CLOSED', closed_by: results[0].status === 200 ? a.id : b.id, variance: 0, reports: 1, closures: 1 });
      });

      await run('K concurrent credit sales at exact customer credit limit', async () => {
        const id = await product('K' + round, 2);
        const customer = await row(`INSERT INTO customers(code,name,credit_limit)
          VALUES($1,'Race credit cap',100) RETURNING id`, ['RACE-K-' + round]);
        const creditSale = actor => api(actor, '/api/sales', {
          branchId, warehouseId, customerId: customer.id, requestKey: randomUUID(), expectedTotal: 100,
          items: [{ productId: id, unitId, quantity: 1 }], payments: [{ method: 'CREDIT', amount: 100 }]
        });
        const result = await overlap(database, 'customers', () => [creditSale(a), creditSale(b)]);
        statuses(result, 201, 400);
        assert.match(result.find(r => r.status === 400).data.error, /credit limit/i);
        assert.equal(await salesCount(id), 1);
        await stock(id, 1);
        const ar = await row('SELECT count(*)::int AS n, COALESCE(sum(total),0)::float8 AS total FROM customer_invoices WHERE customer_id=$1', [customer.id]);
        assert.deepEqual(ar, { n: 1, total: 100 });
      });

      await run('L concurrent gift card double spend', async () => {
        const id = await product('L' + round, 2);
        const issued = (await request('/api/actions/gift-issue', {
          branchId, value: 100, method: 'CARD', requestKey: randomUUID()
        }, 201)).data;
        const payGift = actor => api(actor, '/api/sales', {
          branchId, warehouseId, requestKey: randomUUID(), expectedTotal: 100,
          items: [{ productId: id, unitId, quantity: 1 }],
          payments: [{ method: 'GIFT', amount: 100, reference: issued.giftCode }]
        });
        const result = await overlap(database, 'gift_cards', () => [payGift(a), payGift(b)]);
        statuses(result, 201, 400);
        assert.match(result.find(r => r.status === 400).data.error, /gift card balance/i);
        assert.equal(await salesCount(id), 1);
        await stock(id, 1);
        const card = await row('SELECT balance::float8 AS balance FROM gift_cards WHERE id=$1', [issued.id]);
        assert.equal(card.balance, 0);
      });

      await run('M concurrent restaurant order settlement', async () => {
        const id = await product('M' + round, 1);
        const created = await submit(a, '/api/restaurant/orders', {
          branchId, warehouseId, orderType: 'TAKEAWAY', requestKey: randomUUID(),
          items: [{ productId: id, quantity: 1 }]
        });
        for (const status of ['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED']) {
          await submit(a, '/api/restaurant/orders/' + created.id + '/status', { status }, 200, 'POST');
        }
        const settle = actor => api(actor, '/api/restaurant/orders/' + created.id + '/settle', {
          requestKey: randomUUID(), payments: [{ method: 'CARD', amount: 100 }]
        });
        const result = await overlap(database, 'restaurant_orders', () => [settle(a), settle(b)]);
        statuses(result, 201, 201);
        assert.equal(result[0].data.id, result[1].data.id);
        const linked = await row('SELECT count(*)::int AS n FROM sales WHERE restaurant_order_id=$1', [created.id]);
        assert.equal(linked.n, 1);
        await stock(id, 0);
      });
      for (const actor of [a, b]) {
        if ((await row('SELECT status FROM shifts WHERE id=$1', [actor.shiftId])).status === 'OPEN') {
          await submit(actor, '/api/shifts', { action: 'close', shiftId: actor.shiftId, actualCash: await cash(actor), requestKey: randomUUID() }, 200);
        }
      }
    }
    assert.deepEqual(exceptions, []);
    if (failures.length) throw new Error(failures.join('\n'));
  } finally {
    await browser.close();
  }
}

