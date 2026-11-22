// Real HTTP + PostgreSQL report regressions. Every write is to a generated,
// fully migrated disposable local database; providers are disabled in its server.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import pg from 'pg';

process.loadEnvFile('.env.local');
const source = new URL(process.env.DATABASE_URL);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(source.hostname), 'Local PostgreSQL required');
const name = `report_audit_${Date.now()}_${randomBytes(6).toString('hex')}`;
assert.match(name, /^report_audit_\d{13}_[a-f0-9]{12}$/);
const maintenanceUrl = new URL(source); maintenanceUrl.pathname = '/postgres'; maintenanceUrl.search = ''; maintenanceUrl.hash = '';
const fixtureUrl = new URL(maintenanceUrl); fixtureUrl.pathname = '/' + name;
assert.notEqual(fixtureUrl.pathname, source.pathname);
const maintenance = new pg.Pool({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 5000 });
const password = randomBytes(24).toString('base64url');
const base = 'http://127.0.0.1:4349';
const env = { ...process.env, DATABASE_URL: fixtureUrl.toString(), SESSION_SECRET: randomBytes(48).toString('hex'),
  SEED_ADMIN_PASSWORD: password, SEED_ADMIN_EMAIL: 'reports@example.test', NODE_ENV: 'production', PGOPTIONS: '-c timezone=UTC',
  LICENSE_ENFORCEMENT: 'off', NEXT_TELEMETRY_DISABLED: '1', APP_BASE_URL: '', RESEND_API_KEY: '', PASSWORD_RESET_FROM: '',
  CUSTOMER_MESSAGE_ENDPOINT: '', CUSTOMER_MESSAGE_TOKEN: '', CUSTOMER_MESSAGE_CHANNEL: '', TURBO_API_KEY: '', TURBO_CLIENT_CODE: '',
  GEMINI_API_KEY: '', OPENAI_API_KEY: '', GOOGLE_CLIENT_ID: '', NEXT_PUBLIC_GOOGLE_CLIENT_ID: '' };
const results = [];
let database, server, created = false, removed = false, adminCookie = '';
let output = '';
async function request(path, session = adminCookie, body, expected = 200) {
  const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: base, Cookie: session, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const payload = await response.json().catch(() => ({}));
  assert.equal(response.status, expected, `${path}: ${payload.error || response.status}`);
  return { response, payload };
}
async function check(title, fn) { await fn(); results.push({ name: title, status: 'pass' }); console.log('PASS ' + title); }
async function report(id, session = adminCookie, branch = main.id) { return (await request(`/api/reports/operations?reportId=${id}&from=2026-10-24&to=2026-10-24&branchId=${branch}`, session)).payload; }
let main, other, warehouse, unit, product, admin, register;
async function sale({ branch = main.id, store = warehouse.id, at, channel = 'POS', platform = null, status = 'COMPLETED', price = 100, cost = 60, quantity = 1, discount = 10, tax = 5 }) {
  const total = quantity * price - discount + tax;
  const row = (await database.query(`INSERT INTO sales(sale_number,branch_id,warehouse_id,status,channel,external_platform,external_order_reference,subtotal,discount_total,tax_total,total,completed_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id,sale_number`, ['AUD-' + randomUUID(), branch, store, status, channel, platform, channel === 'ONLINE' ? randomUUID() : null, quantity * price, discount, tax, total, at, admin.id])).rows[0];
  const item = (await database.query(`INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,discount_total,tax_total,line_total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [row.id, product.id, unit.id, quantity, price, cost, discount, tax, total])).rows[0];
  await database.query("INSERT INTO sale_payments(sale_id,method,amount) VALUES($1,'CARD',$2)", [row.id, total]);
  return { ...row, itemId: item.id, branch, store, price, cost, quantity, discount, tax, total };
}
async function returned(sold, quantity, createdAt = '2026-10-24T09:00:00Z', status = 'COMPLETED') {
  const total = sold.total * quantity / sold.quantity;
  const row = (await database.query(`INSERT INTO returns(return_number,sale_id,branch_id,warehouse_id,status,total,refund_method,created_at,created_by) VALUES($1,$2,$3,$4,$5,$6,'CARD',$7,$8) RETURNING id`, ['RET-AUD-' + randomUUID(), sold.id, sold.branch, sold.store, status, total, createdAt, admin.id])).rows[0];
  await database.query('INSERT INTO return_items(return_id,sale_item_id,product_id,unit_id,quantity,amount) VALUES($1,$2,$3,$4,$5,$6)', [row.id, sold.itemId, product.id, unit.id, quantity, total]);
}

try {
  await new Promise((resolve, reject) => { const probe = createServer(); probe.once('error', reject); probe.listen(4349, '127.0.0.1', () => probe.close(error => error ? reject(error) : resolve())); });
  await maintenance.query(`CREATE DATABASE "${name}"`); created = true;
  database = new pg.Pool({ connectionString: fixtureUrl.toString() });
  assert.equal((await database.query('SELECT current_database() AS name')).rows[0].name, name);
  await database.query('CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())');
  for (const file of (await readdir('db/migrations')).filter(file => file.endsWith('.sql')).sort()) { await database.query(await readFile('db/migrations/' + file, 'utf8')); await database.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]); }
  const seed = spawn(process.execPath, ['scripts/seed.mjs'], { env, windowsHide: true, stdio: 'ignore' });
  assert.equal((await once(seed, 'exit'))[0], 0, 'Isolated seed');
  await database.query("UPDATE app_license_state SET device_enforcement='off' WHERE singleton=true");
  main = (await database.query("SELECT id FROM branches WHERE code='MAIN'")).rows[0];
  other = (await database.query("SELECT id FROM branches WHERE code='BRANCH-2'")).rows[0];
  warehouse = (await database.query('SELECT id FROM warehouses WHERE branch_id=$1 ORDER BY created_at LIMIT 1', [main.id])).rows[0];
  const otherWarehouse = (await database.query('SELECT id FROM warehouses WHERE branch_id=$1 ORDER BY created_at LIMIT 1', [other.id])).rows[0];
  unit = (await database.query("SELECT id FROM units WHERE code='pcs'")).rows[0];
  product = (await database.query("SELECT id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  admin = (await database.query("SELECT id FROM users WHERE username='admin'")).rows[0];
  register = (await database.query('SELECT id FROM cash_registers WHERE branch_id=$1 ORDER BY code LIMIT 1', [main.id])).rows[0];
  const first = await sale({ at: '2026-10-23T21:00:00Z' });
  const last = await sale({ at: '2026-10-24T20:59:59.999Z', status: 'RETURNED' });
  await sale({ at: '2026-10-24T21:00:00Z' }); // The next Cairo day is excluded.
  await sale({ at: '2026-10-24T12:00:00Z', status: 'HELD' });
  const old = await sale({ at: '2026-09-01T12:00:00Z', channel: 'ONLINE', platform: 'Return-only', quantity: 2, discount: 20, tax: 0 });
  const oldNull = await sale({ at: '2026-09-01T12:00:00Z', channel: 'ONLINE', platform: null, price: 100, cost: 70, discount: 5, tax: 0 });
  const mixed = await sale({ at: '2026-10-24T12:00:00Z', channel: 'ONLINE', platform: 'Mixed', price: 200, cost: 80, discount: 20, tax: 0 });
  const remote = await sale({ branch: other.id, store: otherWarehouse.id, at: '2026-09-01T12:00:00Z', channel: 'ONLINE', platform: 'Remote', price: 1000, cost: 1, discount: 0, tax: 0 });
  await returned(old, 1); await returned(oldNull, 1); await returned(mixed, 1); await returned(remote, 1);
  await returned(old, 1, '2026-10-24T21:00:00Z');
  await returned(old, 1, '2026-10-24T10:00:00Z', 'DRAFT');
  await database.query("INSERT INTO shifts(cash_register_id,user_id,status,opening_cash,expected_cash,actual_cash,variance,opened_at,closed_at) VALUES($1,$2,'CLOSED',100,150,155,5,'2026-10-24T08:00:00Z','2026-10-24T09:00:00Z'),($1,$2,'OPEN',100,100,NULL,NULL,'2026-10-24T10:00:00Z',NULL)", [register.id, admin.id]);
  await database.query("INSERT INTO cash_movements(cash_register_id,movement_type,amount,created_at) VALUES($1,'DEPOSIT',10,'2026-10-24T08:00:00Z'),($1,'REFUND',-5,'2026-10-24T09:00:00Z')", [register.id]);
  const asset = (await database.query("SELECT id FROM accounts WHERE code='SYS-CASH'")).rows[0];
  const revenue = (await database.query("SELECT id FROM accounts WHERE code='SYS-SALES'")).rows[0];
  for (const [branch, status, amount] of [[main.id, 'POSTED', 100], [main.id, 'DRAFT', 999], [other.id, 'POSTED', 500]]) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const journal = (await client.query('INSERT INTO journal_entries(entry_number,branch_id,entry_date,status) VALUES($1,$2,$3,$4) RETURNING id', ['J-AUD-' + randomUUID(), branch, '2026-10-24', status])).rows[0];
      await client.query('INSERT INTO journal_lines(journal_entry_id,account_id,debit,credit) VALUES($1,$2,$4,0),($1,$3,0,$4)', [journal.id, asset.id, revenue.id, amount]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '4349', '-H', '127.0.0.1'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let ready = false;
  const capture = chunk => { output = (output + chunk).slice(-4000); };
  server.stdout.on('data', capture); server.stderr.on('data', capture);
  for (let i = 0; i < 60; i++) { if (server.exitCode !== null) throw new Error('Isolated report server exited'); if (output.includes('Ready in')) { try { if ((await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) { ready = true; break; } } catch {} } await new Promise(resolve => setTimeout(resolve, 250)); }
  assert.ok(ready, 'Owned fixture server became ready');
  const login = await request('/api/auth/login', '', { username: 'admin', password });
  adminCookie = login.response.headers.get('set-cookie').split(';')[0];
  async function actor(username, permissions) {
    await request('/api/users', adminCookie, { username, displayName: username, password, branchId: main.id, permissions }, 201);
    const login = await request('/api/auth/login', '', { username, password });
    return login.response.headers.get('set-cookie').split(';')[0];
  }
  const dashboardOnly = await actor('report_dashboard_only', ['dashboard.view']);
  const stockViewer = await actor('report_stock_viewer', ['dashboard.view', 'inventory.view']);
  const reportViewer = await actor('report_branch_viewer', ['reports.view']);
  const accountant = await actor('report_accountant', ['accounting.view']);
  await check('report and financial APIs reject anonymous, missing permission and foreign branch access', async () => {
    for (const endpoint of ['/api/reports/operations?reportId=report-daily', '/api/reports/sales', '/api/finance/summary']) await request(endpoint, '', undefined, 401);
    await request('/api/reports/operations?reportId=report-daily', dashboardOnly, undefined, 403);
    await request('/api/finance/summary', reportViewer, undefined, 403);
    await request('/api/dashboard', reportViewer, undefined, 403);
    await request('/api/reports/operations?reportId=report-daily&branchId=' + other.id, reportViewer, undefined, 403);
    await request('/api/reports/sales?branchId=' + other.id, reportViewer, undefined, 403);
    await request('/api/finance/summary?branchId=' + other.id, accountant, undefined, 403);
  });
  await check('dashboard without inventory permission returns no inventory value or low-stock details', async () => {
    const data = (await request('/api/dashboard', dashboardOnly)).payload;
    assert.equal(data.canViewInventory, false); assert.equal(data.inventory.value, null); assert.deepEqual(data.lowStock, []); assert.equal(data.lowStockCount, 0);
  });
  await check('inventory-authorized dashboard valuation matches raw balances in its assigned branch', async () => {
    const data = (await request('/api/dashboard', stockViewer)).payload;
    const balances = (await database.query('SELECT b.quantity,b.average_cost FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE w.branch_id=$1', [main.id])).rows;
    assert.equal(data.canViewInventory, true); assert.equal(Number(data.inventory.value), balances.reduce((sum, row) => sum + Number(row.quantity) * Number(row.average_cost), 0));
    const day = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
    const rawSales = (await database.query("SELECT total,completed_at FROM sales WHERE branch_id=$1 AND status IN ('COMPLETED','RETURNED')", [main.id])).rows;
    assert.equal(Number(data.sales.today), rawSales.filter(row => row.completed_at && day(new Date(row.completed_at)) === day(new Date())).reduce((sum, row) => sum + Number(row.total), 0));
    assert.equal(Number(data.branches[0].total), rawSales.filter(row => row.completed_at && Date.parse(row.completed_at) >= Date.now() - 30 * 86_400_000 && Date.parse(row.completed_at) <= Date.now()).reduce((sum, row) => sum + Number(row.total), 0));
  });
  await check('assistant low-stock metrics match available branch stock for missing, reserved and split balance rows', async () => {
    const zero = (await database.query("INSERT INTO products(sku,name,product_type,inventory_unit_id,sales_unit_id,min_stock) VALUES('REPORT-ZERO','No balance product','STOCK',$1,$1,1) RETURNING id", [unit.id])).rows[0];
    const reserved = (await database.query("INSERT INTO products(sku,name,product_type,inventory_unit_id,sales_unit_id,min_stock) VALUES('REPORT-RESERVED','Reserved product','STOCK',$1,$1,2) RETURNING id", [unit.id])).rows[0];
    const split = (await database.query("INSERT INTO products(sku,name,product_type,inventory_unit_id,sales_unit_id,min_stock) VALUES('REPORT-SPLIT','Split balances product','STOCK',$1,$1,5) RETURNING id", [unit.id])).rows[0];
    const variant = (await database.query("INSERT INTO product_variants(product_id,sku) VALUES($1,'REPORT-SPLIT-VAR') RETURNING id", [split.id])).rows[0];
    await database.query('INSERT INTO inventory_balances(warehouse_id,product_id,quantity,reserved_quantity) VALUES($1,$2,10,9),($1,$3,1,0)', [warehouse.id, reserved.id, split.id]);
    await database.query('INSERT INTO inventory_balances(warehouse_id,product_id,variant_id,quantity) VALUES($1,$2,$3,20)', [warehouse.id, split.id, variant.id]);
    const stats = (await request('/api/assistant', stockViewer)).payload.stats;
    const dashboard = (await request('/api/dashboard', stockViewer)).payload;
    assert.equal(stats.lowStockCount, 2); assert.equal(stats.lowStockCount, dashboard.lowStockCount);
    const inventory = (await request('/api/assistant', stockViewer, { action: 'quick_report', reportType: 'inventory' })).payload.inventory;
    assert.equal(inventory.lowStock.find(row => row.sku === 'REPORT-ZERO').quantity, 0);
    assert.equal(inventory.lowStock.find(row => row.sku === 'REPORT-RESERVED').quantity, 1);
    assert.ok(!inventory.lowStock.some(row => row.sku === 'REPORT-SPLIT'));
  });
  await check('daily, branch, product, margin and payment reports match controlled POS rows at both Cairo day boundaries', async () => {
    const daily = (await report('report-daily', reportViewer)).rows;
    assert.equal(daily.length, 1); assert.equal(daily[0].name, '2026-10-24'); assert.equal(daily[0].count, 2); assert.equal(Number(daily[0].total), first.total + last.total);
    assert.equal(Number(daily[0].discounts), 20); assert.equal(Number(daily[0].tax), 10);
    const branch = (await report('report-branch-sales', reportViewer)).rows; assert.equal(branch.length, 1); assert.equal(branch[0].count, 2); assert.equal(Number(branch[0].total), 190);
    for (const id of ['report-products', 'report-margin']) { const rows = (await report(id, reportViewer)).rows; assert.equal(rows.length, 1); assert.equal(Number(rows[0].quantity), 2); assert.equal(Number(rows[0].total), 190); assert.equal(Number(rows[0].gross_profit), 60); }
    const methods = (await report('report-payment-methods', reportViewer)).rows; assert.deepEqual(methods.map(row => row.name), ['CARD']); assert.equal(Number(methods[0].total), 190);
  });
  await check('online profit retains return-only periods, null platforms, partial quantities and branch scope', async () => {
    const data = await report('report-online-profit', reportViewer);
    assert.equal(data.rows.length, 3);
    const old = data.rows.find(row => row.name === 'Return-only'); assert.equal(Number(old.sales), 0); assert.equal(old.count, 0); assert.equal(Number(old.returnedProfit), 30); assert.equal(Number(old.netProfit), -30);
    const nullPlatform = data.rows.find(row => row.name === null); assert.equal(Number(nullPlatform.netProfit), -25);
    const current = data.rows.find(row => row.name === 'Mixed'); assert.equal(current.count, 1); assert.equal(Number(current.sales), 180); assert.equal(Number(current.gross_profit), 100); assert.equal(Number(current.returnedProfit), 100); assert.equal(Number(current.netProfit), 0);
    assert.ok(data.rows.every(row => row.name !== 'Remote')); assert.equal(data.truncated, false); assert.equal(data.limit, 200);
  });
  await check('online sales, order grouping, delivery alias and returns use their documented date source', async () => {
    for (const id of ['report-online-sales', 'report-delivery']) { const rows = (await report(id, reportViewer)).rows; assert.equal(rows.length, 1); assert.equal(rows[0].code, mixed.sale_number); assert.equal(Number(rows[0].total), 180); }
    const grouped = (await report('report-online-orders', reportViewer)).rows; assert.equal(grouped.length, 1); assert.equal(grouped[0].count, 1); assert.equal(Number(grouped[0].total), 180);
    const onlineReturns = (await report('report-online-returns', reportViewer)).rows; assert.equal(onlineReturns.length, 4); // Includes a draft, visibly labelled as such, as the returns register does.
    for (const id of ['report-returns', 'pos-returns', 'sales-return-new', 'sales-return-review']) assert.equal((await report(id, reportViewer)).rows.length, 4);
  });
  await check('shift aliases distinguish open and closed reconciliation and cash reports preserve signed movements', async () => {
    for (const id of ['report-shifts', 'shift-history', 'shift-history2', 'shift-match']) assert.equal((await report(id, reportViewer)).rows.length, 2);
    assert.equal((await report('open-shifts', reportViewer)).rows[0].status, 'OPEN');
    const difference = (await report('report-cash-difference', reportViewer)).rows; assert.equal(difference.length, 1); assert.equal(Number(difference[0].variance), 5);
    for (const id of ['report-cash', 'report-cashier-drawer']) { const rows = (await report(id, reportViewer)).rows; assert.equal(rows.length, 2); assert.equal(rows.reduce((sum, row) => sum + Number(row.amount), 0), 5); }
  });
  await check('sales API totals include all channels while finance includes only posted branch journals and P&L types', async () => {
    const sales = (await request(`/api/reports/sales?from=2026-10-24&to=2026-10-24`, reportViewer)).payload.rows; assert.equal(sales.length, 1); assert.equal(sales[0].saleCount, 3); assert.equal(Number(sales[0].total), 370);
    const balances = (await request('/api/finance/summary', accountant)).payload.balances; assert.equal(Number(balances.find(row => row.code === 'SYS-CASH').balance), 100); assert.equal(Number(balances.find(row => row.code === 'SYS-SALES').balance), 100);
    const pnl = (await request('/api/finance/summary?pnl=true', accountant)).payload.balances; assert.ok(pnl.every(row => ['REVENUE', 'EXPENSE'].includes(row.accountType)));
    const adminTotal = (await request('/api/finance/summary')).payload.balances;
    assert.equal(Number(adminTotal.find(row => row.code === 'SYS-CASH').balance), 600);
    for (const [branch, expected] of [[main.id, 100], [other.id, 500]]) {
      const scoped = (await request('/api/finance/summary?branchId=' + branch)).payload.balances;
      assert.equal(Number(scoped.find(row => row.code === 'SYS-CASH').balance), expected);
    }
  });
  await check('report validation rejects unknown reports, impossible dates, reverse ranges and malformed branch IDs', async () => {
    for (const query of ['reportId=unknown', 'reportId=report-daily&from=2026-02-30', 'reportId=report-daily&from=2026-11-01&to=2026-10-01', 'reportId=report-daily&branchId=bad']) await request('/api/reports/operations?' + query, adminCookie, undefined, 400);
  });
  await check('report values change after persisted source edits and return after reverting fixture data', async () => {
    await database.query('UPDATE sale_items SET unit_cost=70 WHERE id=$1', [first.itemId]);
    assert.equal(Number((await report('report-margin', reportViewer)).rows[0].gross_profit), 50);
    await database.query('UPDATE sale_items SET unit_cost=60 WHERE id=$1', [first.itemId]);
    assert.equal(Number((await report('report-margin', reportViewer)).rows[0].gross_profit), 60);
  });
  await check('product quantity and assistant rankings keep piece and box sales separate instead of summing incompatible units', async () => {
    const box = (await database.query("SELECT id,name FROM units WHERE code='box'")).rows[0];
    const line = (await database.query('INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,line_total) VALUES($1,$2,$3,1,1200,720,1200) RETURNING id', [first.id, product.id, box.id])).rows[0];
    await database.query('UPDATE sales SET subtotal=subtotal+1200,total=total+1200 WHERE id=$1', [first.id]);
    for (const id of ['report-products', 'report-margin']) {
      const rows = (await report(id, reportViewer)).rows;
      assert.equal(rows.length, 2);
      assert.equal(Number(rows.find(row => row.unit === 'Piece').quantity), 2);
      const boxes = rows.find(row => row.unit === box.name); assert.equal(Number(boxes.quantity), 1); assert.equal(Number(boxes.gross_profit), 480);
      assert.equal(rows.reduce((sum, row) => sum + Number(row.total), 0), 1390);
    }
    const recentPieceSale = await sale({ at: new Date().toISOString(), quantity: 3 });
    const recentBoxItem = (await database.query('INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,line_total) VALUES($1,$2,$3,1,1200,720,1200) RETURNING id', [recentPieceSale.id, product.id, box.id])).rows[0];
    const top = (await request('/api/assistant', reportViewer, { action: 'quick_report', reportType: 'sales' })).payload.sales.topProducts;
    assert.ok(top.some(row => row.code === 'TEST-ITEM-001' && row.unit === box.name && row.qty === 1));
    assert.ok(top.some(row => row.code === 'TEST-ITEM-001' && row.unit === 'Piece' && (row.qty === 3 || row.qty === 4)));
    await database.query('DELETE FROM sale_items WHERE id=ANY($1::uuid[])', [[line.id, recentBoxItem.id, recentPieceSale.itemId]]);
    await database.query('DELETE FROM sale_payments WHERE sale_id=$1', [recentPieceSale.id]);
    await database.query('DELETE FROM sales WHERE id=$1', [recentPieceSale.id]);
    await database.query('UPDATE sales SET subtotal=subtotal-1200,total=total-1200 WHERE id=$1', [first.id]);
  });
  await check('assistant reports keep full open-shift counts beyond the displayed ten and separate same-named products', async () => {
    await database.query(`WITH registers AS (INSERT INTO cash_registers(branch_id,code,name) SELECT $1,'AUD-'||n,'Audit register '||n FROM generate_series(1,10)n RETURNING id)
      INSERT INTO shifts(cash_register_id,user_id,opening_cash,expected_cash) SELECT id,$2,0,0 FROM registers`, [main.id, admin.id]);
    const shifts = (await request('/api/assistant', reportViewer, { action: 'quick_report', reportType: 'shifts' })).payload.shifts;
    assert.equal(shifts.length, 10); assert.ok(shifts.every(row => row.totalCount === 11));
    const chat = (await request('/api/assistant', reportViewer, { action: 'chat', message: 'حالة الورديات' })).payload;
    assert.match(chat.reply, /عدد الورديات المفتوحة: \*\*11\*\*/u);
    assert.match(chat.reply, /المعروض أحدث 10/u);
    await request('/api/assistant', dashboardOnly, { action: 'quick_report', reportType: 'shifts' }, 403);
    const currentSale = await sale({ at: new Date().toISOString() });
    const duplicate = (await database.query("INSERT INTO products(sku,name,product_type,inventory_unit_id,sales_unit_id) SELECT 'REPORT-SAME-NAME',name,'STOCK',$1,$1 FROM products WHERE id=$2 RETURNING id", [unit.id, product.id])).rows[0];
    await database.query('INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,line_total) VALUES($1,$2,$3,1,10,5,10)', [currentSale.id, duplicate.id, unit.id]);
    const sales = (await request('/api/assistant', reportViewer, { action: 'quick_report', reportType: 'sales' })).payload.sales;
    assert.equal(sales.topProducts.filter(row => row.name === 'Test Item 001').length, 2);
    await database.query('DELETE FROM sale_items WHERE product_id=$1', [duplicate.id]);
    await database.query('DELETE FROM products WHERE id=$1', [duplicate.id]);
    await database.query('DELETE FROM sales WHERE id=$1', [currentSale.id]);
  });
  await check('large result sets declare truncation and retain the server cap without mislabelling a complete result', async () => {
    const bulk = (await database.query(`INSERT INTO sales(sale_number,branch_id,warehouse_id,subtotal,total,completed_at,created_by) VALUES($1,$2,$3,501,501,'2026-10-24T12:00:00Z',$4) RETURNING id`, ['BULK-' + randomUUID(), main.id, warehouse.id, admin.id])).rows[0];
    await database.query(`WITH products_added AS (INSERT INTO products(sku,name,product_type,inventory_unit_id,sales_unit_id,purchase_unit_id) SELECT 'REPORT-BULK-'||n,'Bulk product '||n,'STOCK',$1,$1,$1 FROM generate_series(1,501)n RETURNING id)
      INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,line_total) SELECT $2,id,$1,1,1,0,1 FROM products_added`, [unit.id, bulk.id]);
    const large = await report('report-products', reportViewer); assert.equal(large.rows.length, 500); assert.equal(large.limit, 500); assert.equal(large.truncated, true);
    const empty = await report('report-products', adminCookie, other.id); assert.deepEqual(empty.rows, []); assert.equal(empty.truncated, false);
    await database.query('DELETE FROM sales WHERE id=$1', [bulk.id]);
    const restored = await report('report-products', reportViewer); assert.equal(restored.rows.length, 1); assert.equal(restored.truncated, false);
  });
} catch (error) { results.push({ name: 'report audit run', status: 'fail', error: error.message }); console.error(error.message); process.exitCode = 1; }
finally {
  if (server && server.exitCode === null) { const ended = once(server, 'exit'); server.kill(); await ended; }
  await database?.end();
  if (created) { assert.match(name, /^report_audit_\d{13}_[a-f0-9]{12}$/); await maintenance.query(`DROP DATABASE "${name}" WITH (FORCE)`); removed = true; }
  await maintenance.end();
  await mkdir('docs/audit/full-20261024', { recursive: true });
  await writeFile('docs/audit/full-20261024/report-api-results.json', JSON.stringify({ at: new Date().toISOString(), sourceApplicationDatabaseAccessed: false, databaseIsolated: true, isolatedDatabaseRemoved: removed, realApiAndSql: true, providerCalls: false, results }, null, 2));
  console.log(`${results.filter(row => row.status === 'pass').length} report audit checks passed. Isolated database removed: ${removed}.`);
}
