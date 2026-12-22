// Run with node scripts/test-integration.mjs --qa-reconciliation-only after a local build.
// The runner creates and removes a migrated, seeded database and its loopback HTTP server.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

export async function testReconciliation({ request, check, database, main, warehouse, unit, product }) {
  const rows = async (sql, args) => (await database.query(sql, args)).rows;
  const one = async (sql, args) => {
    const result = await rows(sql, args);
    assert.equal(result.length, 1, sql);
    return result[0];
  };
  const { name, date } = await one("SELECT current_database() AS name, (now() AT TIME ZONE 'Africa/Cairo')::date::text AS date");
  assert.match(name, /^gerges_review_\d+_[a-f0-9]{8}$/);
  const branchId = main.id, productId = product.id, unitId = unit.id, warehouseId = warehouse.id;
  const filter = new URLSearchParams({ branchId, from: date, to: date }).toString();
  const get = async (path, session) => (await request(path, undefined, 200, 'GET', session)).data;
  const post = async (path, body, session) => (await request(path, body, 201, 'POST', session)).data;
  async function employee(username, permissions) {
    const password = randomBytes(20).toString('hex');
    const { id } = await post('/api/users', { branchId, username, displayName: username, password, permissions });
    const { response } = await request('/api/auth/login', { username, password });
    return { id, cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const till = await employee('qa_till', ['sales.create', 'sales.return', 'sales.discount', 'cash.view', 'cash.move',
    'shifts.open', 'shifts.close', 'accounting.journal']);
  const controller = await employee('qa_controller', ['accounting.journal', 'accounting.view', 'dashboard.view',
    'reports.view', 'inventory.view', 'purchases.create', 'purchases.receive', 'purchases.pay']);
  const statements = () => get('/api/finance/statements?' + filter, controller.cookie);
  const { id: customerId } = await one("UPDATE customers SET credit_limit=2000 WHERE code='CUS-TEST' RETURNING id");
  const { id: cashRegisterId } = await one("SELECT id FROM cash_registers WHERE branch_id=$1 AND code='POS-1'", [branchId]);
  await database.query('UPDATE products SET tax_rate=0 WHERE id=$1', [productId]);
  await database.query("INSERT INTO accounts(code,name,account_type) VALUES('QA-EXPENSE','Service expense','EXPENSE')");
  const accounts = Object.fromEntries((await rows('SELECT id,code FROM accounts')).map(row => [row.code, row.id]));
  let shiftId, cashItem, creditInvoice;
  const cashMoves = [1000], stockMoves = [100];
  const balances = async () => Object.fromEntries((await get('/api/finance/summary?branchId=' + branchId, controller.cookie))
    .balances.map(row => [row.code, Number(row.balance)]));

  // Expectations come from the business scenario, independent of the service calculators.
  async function verify({ stock, cash, revenue, cogs, gross, net = gross, ar = 0, refund = 0, journals }) {
    const [report, sales, margin, dashboard, inventory, history, shifts, amounts] = await Promise.all([
      statements(), get('/api/reports/sales?' + filter, controller.cookie),
      get('/api/reports/operations?reportId=report-margin&' + filter, controller.cookie),
      get('/api/dashboard?branchId=' + branchId, controller.cookie),
      get('/api/inventory/balances?branchId=' + branchId, controller.cookie),
      get('/api/inventory/movements?productId=' + productId, controller.cookie),
      get('/api/shifts', till.cookie), balances(),
    ]);
    const stockValue = stock * 60;
    assert.equal(Number(inventory.balances.find(item => item.id === productId).available), stock);
    assert.deepEqual(history.movements.map(m => Number(m.baseQuantity)).reverse(), stockMoves);
    assert.equal(Number(dashboard.inventory.value), stockValue);
    assert.equal(dashboard.sales.netTotal, revenue);
    assert.equal(dashboard.sales.netToday, revenue);
    assert.equal(dashboard.sales.total, revenue + refund);
    assert.equal(dashboard.sales.returnsTotal, refund);
    assert.equal(Number(sales.rows[0]?.netTotal ?? 0), revenue);
    assert.equal(Number(sales.rows[0]?.returnsTotal ?? 0), refund);
    // Sales Profit explicitly shows profit BEFORE returns. The statement includes reversals.
    assert.equal(Number(margin.rows[0]?.gross_profit ?? 0), gross + refund / 100 * 40);
    assert.equal(Number(shifts.openShift.expectedCash), cash);
    assert.equal(shifts.openShift.id, shiftId);
    assert.equal(amounts['SYS-CASH'], cash);
    assert.equal(amounts['SYS-INVENTORY'], stockValue);
    assert.equal(amounts['SYS-AR'], ar);
    assert.equal(amounts['SYS-SALES'], revenue);
    assert.equal(amounts['SYS-COGS'], cogs);
    assert.equal(amounts['SYS-SALES'] - amounts['SYS-COGS'], gross);
    assert.equal(report.profitAndLoss.totalRevenue, revenue);
    assert.equal(report.profitAndLoss.totalExpenses, cogs + gross - net);
    assert.equal(report.profitAndLoss.netIncome, net);
    assert.equal(report.aging.receivables.totalOutstanding, ar);
    assert.equal(report.trialBalance.totals.periodCredit, report.trialBalance.totals.periodDebit);
    assert.equal(report.balanceSheet.totalAssets, 7000 + net);
    assert.equal(report.balanceSheet.liabilitiesAndEquityTotal, 7000 + net);

    const balance = await one('SELECT quantity,average_cost FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [warehouseId, productId]);
    assert.equal(Number(balance.quantity), stock);
    assert.equal(Number(balance.average_cost), 60);
    const movements = await rows(`SELECT m.*, EXISTS(SELECT 1 FROM audit_logs a WHERE a.entity_id=m.id AND a.action='INVENTORY_MOVEMENT_POSTED') AS audited,
      CASE WHEN m.reference_type='sale_item' THEN EXISTS(SELECT 1 FROM sale_items i WHERE i.id=m.reference_id)
           WHEN m.reference_type='sale_return' THEN EXISTS(SELECT 1 FROM returns r WHERE r.id=m.reference_id) END AS linked
      FROM inventory_movements m ORDER BY m.created_at`);
    assert.deepEqual(movements.map(m => Number(m.base_quantity)), stockMoves);
    assert.ok(movements.every(m => m.warehouse_id === warehouseId && m.product_id === productId && m.unit_id === unitId && Number(m.unit_cost) === 60));
    assert.ok(movements.slice(1).every(m => m.created_by === till.id && m.audited && m.linked));
    const drawer = await rows('SELECT * FROM cash_movements ORDER BY created_at');
    assert.deepEqual(drawer.map(m => Number(m.amount)), cashMoves);
    assert.ok(drawer.every(m => m.cash_register_id === cashRegisterId && m.shift_id === shiftId && m.created_by === till.id));
    const receivables = await one('SELECT COALESCE(SUM(total-credit_total-paid_total),0) AS open FROM customer_invoices WHERE branch_id=$1 AND customer_id=$2', [branchId, customerId]);
    assert.equal(Number(receivables.open), ar);
    const entries = await rows(`SELECT e.id,e.branch_id,SUM(l.debit-l.credit) AS diff
      FROM journal_entries e LEFT JOIN journal_lines l ON l.journal_entry_id=e.id WHERE e.status='POSTED' GROUP BY e.id`);
    assert.equal(entries.length, journals);
    assert.ok(entries.every(entry => entry.branch_id === branchId && entry.diff !== null && Number(entry.diff) === 0));
  }
  const sale = (quantity, payments, extra = {}, discount = 0) => post('/api/sales', {
    branchId, warehouseId, shiftId, items: [{ productId, unitId, quantity, discount }], payments, ...extra,
  }, till.cookie);
  const refund = (saleId, saleItemId, quantity, refundMethod = 'CASH') => post('/api/returns', {
    saleId, requestKey: randomUUID(), items: [{ saleItemId, quantity, condition: 'RESELLABLE' }], refundMethod,
  }, till.cookie);
  await check('REC-0 opening inventory, vault and assigned drawer reconcile', async () => {
    // The seed supplies physical stock but no opening journal. Fund both assets explicitly.
    for (const [code, amount] of [['SYS-INVENTORY', 6000], ['SYS-VAULT', 1000]]) {
      await post('/api/actions/journal', { branchId, date, amount, memo: 'Opening ' + code,
        debitAccountId: accounts[code], creditAccountId: accounts['SYS-OPENING'] }, controller.cookie);
    }
    shiftId = (await post('/api/shifts', { action: 'open', requestKey: randomUUID(), branchId, cashRegisterId,
      openingCash: 1000 }, till.cookie)).id;
    await verify({ stock: 100, cash: 1000, revenue: 0, cogs: 0, gross: 0, journals: 3 });
  });
  await check('REC-1 cash sale, printed invoice data and COGS', async () => {
    const sold = await sale(10, [{ method: 'CASH', amount: 1000 }]);
    cashItem = await one('SELECT id,sale_id FROM sale_items WHERE sale_id=$1', [sold.id]);
    const invoice = await get('/api/sales/' + sold.id, till.cookie);
    assert.deepEqual([invoice.items[0].quantity, invoice.items[0].unitPrice, invoice.total, invoice.vat, invoice.discount], [10, 100, 1000, 0, 0]);
    stockMoves.push(-10); cashMoves.push(1000);
    await verify({ stock: 90, cash: 2000, revenue: 1000, cogs: 600, gross: 400, journals: 5 });
  });
  await check('REC-2 cash reversal for three resalable units', async () => {
    const result = await refund(cashItem.sale_id, cashItem.id, 3);
    assert.equal(result.refundTotal, 300);
    stockMoves.push(3); cashMoves.push(-300);
    await verify({ stock: 93, cash: 1700, revenue: 700, cogs: 420, gross: 280, refund: 300, journals: 7 });
  });
  const creditStage = { stock: 88, cash: 1700, revenue: 1200, cogs: 720, gross: 480, refund: 300, ar: 500, journals: 9 };
  await check('REC-3 credit sale recognized without a cash movement', async () => {
    const sold = await sale(5, [{ method: 'CREDIT', amount: 500 }], { customerId });
    creditInvoice = await one('SELECT id,sale_id,status FROM customer_invoices WHERE customer_id=$1 AND sale_id=$2', [customerId, sold.id]);
    assert.equal(creditInvoice.status, 'UNPAID');
    stockMoves.push(-5);
    await verify(creditStage);
  });
  await check('REC-4 cash collection and replay increase cash once, with no second sale', async () => {
    const payment = { id: creditInvoice.id, method: 'CASH', amount: 200, requestKey: randomUUID() };
    const pay = () => post('/api/actions/customer-payment', payment, till.cookie);
    assert.equal((await pay()).id, (await pay()).id);
    assert.equal(Number((await one('SELECT amount FROM customer_payments WHERE customer_invoice_id=$1', [creditInvoice.id])).amount), 200);
    cashMoves.push(200);
    await verify({ ...creditStage, ar: 300, cash: 1900, journals: 10 });
  });
  await check('REC-5 cash expense leaves gross profit 480 and net income 330', async () => {
    await post('/api/actions/expense', { branchId, date, debitAccountId: accounts['QA-EXPENSE'],
      creditAccountId: accounts['SYS-CASH'], amount: 150, memo: 'Maintenance صيانة' }, till.cookie);
    cashMoves.push(-150);
    await verify({ ...creditStage, ar: 300, cash: 1750, net: 330, journals: 11 });
  });
  await check('REC-6 shift snapshot and vault transfer', async () => {
    await request('/api/shifts', { action: 'close', shiftId, requestKey: randomUUID(), actualCash: 1750, expectedCash: 1750 }, 200, 'POST', till.cookie);
    const report = await get('/api/shifts/' + shiftId + '/report', till.cookie);
    assert.equal(report.variance, 0);
    assert.equal(report.openingCash + report.movements.reduce((sum, row) => sum + row.amount, 0), 1750);
    const amounts = await balances();
    assert.equal(amounts['SYS-CASH'], 0);
    assert.equal(amounts['SYS-VAULT'], 1750);
  });

  // Additional precision and settlement checks run only after the five-step scenario.
  await check('REC-7 split refunds, VAT reversal and minimum collectible AR/AP balances', async () => {
    await post('/api/actions/customer-payment', { id: creditInvoice.id, method: 'CARD', amount: 199.9999 }, till.cookie);
    const item = await one('SELECT id FROM sale_items WHERE sale_id=$1', [creditInvoice.sale_id]);
    await refund(creditInvoice.sale_id, item.id, 1, 'CARD');
    const { id: supplierId } = await one("SELECT id FROM suppliers WHERE code='SUP-TEST'");
    const receipt = await post('/api/purchases/receipts', { supplierId, warehouseId, items: [
      { productId, unitId, quantity: 1, unitCost: 60 },
    ] }, controller.cookie);
    const supplierInvoice = await post('/api/actions/supplier-invoice', { branchId, date, supplierId,
      receiptId: receipt.id, number: 'QA-AP-1', amount: 60 }, controller.cookie);
    const receiptItem = await one('SELECT id FROM goods_receipt_items WHERE goods_receipt_id=$1', [receipt.id]);
    await post('/api/actions/purchase-return', { receiptItemId: receiptItem.id, quantity: 1, creditAmount: 59.9999,
      invoiceId: supplierInvoice.id, notes: 'Residual payable' }, controller.cookie);

    await database.query('UPDATE products SET tax_rate=14 WHERE id=$1', [productId]);
    // 300 - 1.0001 + 41.8600 VAT. Rounding three independent thirds would overpay.
    const sold = await sale(3, [{ method: 'CARD', amount: 340.8599 }], { shiftId: null }, 1.0001);
    assert.equal(sold.total, 340.8599);
    const line = await one('SELECT id FROM sale_items WHERE sale_id=$1', [sold.id]);
    for (let i = 0; i < 3; i++) await refund(sold.id, line.id, 1, 'CARD');
    const returns = await one('SELECT SUM(refund_total) AS paid FROM returns WHERE sale_id=$1', [sold.id]);
    const ar = await one('SELECT status,total-paid_total-credit_total AS open FROM customer_invoices WHERE id=$1', [creditInvoice.id]);
    const ap = await one('SELECT status,total-paid_total-credit_total AS open FROM supplier_invoices WHERE id=$1', [supplierInvoice.id]);
    const amounts = await balances();
    const { aging } = await statements();
    assert.deepEqual({
      customer: [ar.status, Number(ar.open), amounts['SYS-AR'], aging.receivables.totalOutstanding],
      supplier: [ap.status, Number(ap.open), amounts['SYS-AP'], aging.payables.totalOutstanding],
      refunds: Number(returns.paid), vat: amounts['SYS-VAT'], revenue: amounts['SYS-SALES'],
    }, {
      customer: ['PARTIAL', 0.0001, 0.0001, 0.0001],
      supplier: ['PARTIAL', 0.0001, 0.0001, 0.0001],
      refunds: 340.8599, vat: 0, revenue: 1100,
    });
    await post('/api/actions/customer-payment', { id: creditInvoice.id, method: 'CARD', amount: 0.0001 }, till.cookie);
    await post('/api/actions/supplier-payment', { id: supplierInvoice.id, method: 'BANK', amount: 0.0001 }, controller.cookie);
    const settled = await balances();
    assert.equal(settled['SYS-AR'], 0);
    assert.equal(settled['SYS-AP'], 0);
    const { aging: closed } = await statements();
    assert.equal(closed.receivables.openCount + closed.payables.openCount, 0);
  });
}
