import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

export async function testShifts({ request, check, database, boot, main, other, warehouse, unit }) {
  const suffix = randomBytes(4).toString('hex');
  const permissions = ['cash.view', 'cash.move', 'shifts.open', 'shifts.close', 'sales.create', 'sales.return'];
  async function user(label, branchId, grants) {
    const username = `shift_${label}_${suffix}`, password = randomBytes(20).toString('hex');
    const created = (await request('/api/users', { username, displayName: label, password, branchId, permissions: grants }, 201)).data;
    const login = await request('/api/auth/login', { username, password });
    return { id: created.id, cookie: login.response.headers.get('set-cookie').split(';')[0] };
  }
  const cashier = await user('cashier', main.id, permissions);
  const peer = await user('peer', main.id, permissions);
  const viewer = await user('viewer', main.id, ['dashboard.view']);
  const remote = await user('remote', other.id, ['dashboard.view', 'cash.view', 'shifts.close']);
  const registers = (await database.query(`INSERT INTO cash_registers(branch_id,code,name)
    VALUES($1,$2,'Shift test A'),($1,$3,'Shift test B') RETURNING id`, [main.id, `S-A-${suffix}`, `S-B-${suffix}`])).rows;
  const post = (body, expected = 200, session = cashier.cookie) => request('/api/shifts', body, expected, 'POST', session);
  let shift, savedReport;
  await check('shift amounts reject blank, null, boolean and negative opening values', async () => {
    for (const openingCash of ['', null, false, -1]) await post({ action: 'open', branchId: main.id, cashRegisterId: registers[0].id, openingCash }, 400);
  });
  await check('concurrent repeated opening creates one shift and a cashier cannot open another register', async () => {
    const body = { action: 'open', branchId: main.id, cashRegisterId: registers[0].id, openingCash: 100, requestKey: randomUUID() };
    const opened = await Promise.all([post(body, 201), post(body, 201)]);
    shift = opened[0].data;
    assert.equal(opened[1].data.id, shift.id);
    await post({ ...body, requestKey: randomUUID(), cashRegisterId: registers[1].id }, 400);
    await post({ ...body, requestKey: randomUUID() }, 400, peer.cookie);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM shifts WHERE user_id=$1 AND status='OPEN'", [cashier.id])).rows[0].count, 1);
  });
  await check('ordinary users cannot enumerate other shift owners; administrators retain scoped visibility', async () => {
    const active = (await request('/api/shifts/active', undefined, 200, 'GET', viewer.cookie)).data.shifts;
    assert.ok(!active.some(row=>row.id===shift.id));
    const visible=(await request('/api/shifts/active')).data.shifts;
    const found = visible.find(row => row.id === shift.id);
    assert.equal(found.cashierName, 'cashier');
    assert.equal(found.userId, cashier.id);
    assert.ok(active.every(row => row.branchId === main.id));
    assert.deepEqual(Object.keys(found).sort(), ['id', 'userId', 'cashierName', 'branchId', 'branchName', 'registerName', 'openedAt'].sort());
    assert.ok(!(await request('/api/shifts/active', undefined, 200, 'GET', remote.cookie)).data.shifts.some(row => row.id === shift.id));
    await request('/api/shifts/active?branchId=' + other.id, undefined, 403, 'GET', viewer.cookie);
    await request('/api/shifts/active', undefined, 401, 'GET', '');
    await request('/api/shifts', undefined, 403, 'GET', viewer.cookie);
    await post({ action: 'close', shiftId: shift.id, actualCash: 100 }, 403, viewer.cookie);
    await post({ action: 'close', shiftId: shift.id, actualCash: 100 }, 403, remote.cookie);
  });
  await check('cash movements retry safely and the closing form rejects missing cash or a stale balance', async () => {
    const body = { action: 'cash', shiftId: shift.id, movementType: 'DEPOSIT', amount: 25, notes: 'Float increase', requestKey: randomUUID() };
    const first = (await post(body, 201)).data;
    assert.equal((await post(body, 201)).data.id, first.id);
    await post({ action: 'cash', shiftId: shift.id, movementType: 'WITHDRAWAL', amount: 10 }, 201);
    for (const actualCash of [undefined, '', null, false, -1]) await post({ action: 'close', shiftId: shift.id, actualCash }, 400);
    await post({ action: 'close', shiftId: shift.id, actualCash: 115, expectedCash: 100 }, 400);
    assert.equal(Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1', [shift.id])).rows[0].expected_cash), 115);
  });
  const product = boot.products[0];
  const saleBody = { branchId: main.id, warehouseId: warehouse.id, shiftId: shift.id,
    items: [{ productId: product.id, unitId: unit.id, quantity: 1 }] };
  await check('closing report captures sales, split payments, cash refunds and reconciliation once', async () => {
    const cashSale = (await request('/api/sales', { ...saleBody, items: [{ productId: product.id, unitId: unit.id, quantity: 2 }], payments: [{ method: 'CASH', amount: 228 }] }, 201, 'POST', cashier.cookie)).data;
    await request('/api/sales', { ...saleBody, payments: [{ method: 'CARD', amount: 114 }] }, 201, 'POST', cashier.cookie);
    await request('/api/sales', { ...saleBody, payments: [{ method: 'CASH', amount: 14 }, { method: 'CARD', amount: 100 }] }, 201, 'POST', cashier.cookie);
    const item = (await database.query('SELECT id FROM sale_items WHERE sale_id=$1', [cashSale.id])).rows[0];
    await request('/api/returns', { saleId: cashSale.id, items: [{ saleItemId: item.id, quantity: 0.5 }], refundMethod: 'CASH' }, 400, 'POST', cashier.cookie);
    await request('/api/returns', { saleId: cashSale.id, items: [{ saleItemId: item.id, quantity: 1 }], refundMethod: 'CASH' }, 201, 'POST', cashier.cookie);
    const body = { action: 'close', shiftId: shift.id, expectedCash: 243, actualCash: 241, notes: 'Counted twice; short 2', requestKey: randomUUID() };
    const closed = await Promise.all([post(body), post(body)]);
    assert.equal(closed[0].data.reportId, shift.id);
    assert.deepEqual(closed[0].data, closed[1].data);
    savedReport = (await request(`/api/shifts/${shift.id}/report`, undefined, 200, 'GET', cashier.cookie)).data;
    assert.equal(savedReport.cashierName, 'cashier');
    assert.equal(savedReport.closedByName, 'cashier');
    assert.equal(savedReport.openingCash, 100);
    assert.equal(savedReport.expectedCash, 243);
    assert.equal(savedReport.actualCash, 241);
    assert.equal(savedReport.variance, -2);
    assert.equal(savedReport.notes, body.notes);
    assert.deepEqual(savedReport.sales, { count: 3, subtotal: 400, discount: 0, tax: 56, tips: 0, total: 456 });
    assert.deepEqual(savedReport.payments, [{ method: 'CARD', count: 2, amount: 214 }, { method: 'CASH', count: 2, amount: 242 }]);
    assert.equal(savedReport.openingCash + savedReport.movements.reduce((sum, row) => sum + row.amount, 0), savedReport.expectedCash);
    assert.equal(savedReport.movements.find(row => row.type === 'REFUND').amount, -114);
    assert.equal((await database.query('SELECT count(*)::int AS count FROM shift_closure_reports WHERE shift_id=$1', [shift.id])).rows[0].count, 1);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM cash_movements WHERE shift_id=$1 AND movement_type='CLOSING'", [shift.id])).rows[0].count, 1);
    await post({ ...body, requestKey: randomUUID() }, 400);
    await post({ action: 'cash', shiftId: shift.id, movementType: 'DEPOSIT', amount: 1 }, 400);
    assert.ok(!(await request('/api/shifts/active', undefined, 200, 'GET', viewer.cookie)).data.shifts.some(row => row.id === shift.id));
    assert.equal((await request('/api/shifts', undefined, 200, 'GET', cashier.cookie)).data.shifts.find(row => row.id === shift.id).hasReport, true);
  });
  await check('saved closing reports remain unchanged and enforce financial and branch access', async () => {
    await database.query("UPDATE users SET display_name='Renamed after close' WHERE id=$1", [cashier.id]);
    assert.deepEqual((await request(`/api/shifts/${shift.id}/report`, undefined, 200, 'GET', cashier.cookie)).data, savedReport);
    await request(`/api/shifts/${shift.id}/report`, undefined, 403, 'GET', viewer.cookie);
    await request(`/api/shifts/${shift.id}/report`, undefined, 403, 'GET', remote.cookie);
    await request(`/api/shifts/${shift.id}/report`, undefined, 401, 'GET', '');
    await request('/api/shifts/invalid/report', undefined, 400, 'GET', cashier.cookie);
    await request(`/api/shifts/${randomUUID()}/report`, undefined, 404, 'GET', cashier.cookie);
  });
  await check('a cashier can open a new shift after closing and empty shifts issue a zero report', async () => {
    const opened = (await post({ action: 'open', branchId: main.id, cashRegisterId: registers[1].id, openingCash: 0 }, 201)).data;
    await request(`/api/shifts/${opened.id}/report`, undefined, 404, 'GET', cashier.cookie);
    await post({ action: 'close', shiftId: opened.id, actualCash: 0 });
    const report = (await request(`/api/shifts/${opened.id}/report`, undefined, 200, 'GET', cashier.cookie)).data;
    assert.equal(report.expectedCash, 0); assert.equal(report.variance, 0);
    assert.equal(report.sales.count, 0); assert.deepEqual(report.payments, []); assert.deepEqual(report.movements, []);
  });
}
