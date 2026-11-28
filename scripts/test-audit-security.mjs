import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import pg from 'pg';

// This runner never queries an application database. Credentials are used only
// to open the local postgres maintenance database and a new generated database.
// It emits synthetic check names/statuses only; child output is deliberately hidden.
const BASE = 'http://127.0.0.1:4339';
const PORT = 4339;
const REPORT = 'docs/audit/integration-validation.json';
const DATABASE_PATTERN = /^nexus_audit_\d{13}_[a-f0-9]{12}$/u;
const results = [];
const startedAt = new Date().toISOString();
let maintenance;
let database;
let server;
let created = false;
let removed = false;
let testName;
let testUrl;
let maintenanceUrl;
let childEnv;
let adminCookie = '';
let failure = false;
let phase = 'preflight';
const serverErrorTypes = new Set();

function ensure(condition, label) { assert.ok(Boolean(condition), label); }
function equal(actual, expected, label) { assert.equal(actual, expected, label); }
function safeFailure(error) {
  const numeric = typeof error?.actual === 'number' && typeof error?.expected === 'number'
    ? { actual: error.actual, expected: error.expected } : {};
  return { category: typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/u.test(error.code) ? error.code : 'CHECK_FAILED', ...numeric };
}
async function check(name, work) {
  phase = name;
  try { await work(); results.push({ name, status: 'pass' }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, status: 'fail', ...safeFailure(error) }); throw error; }
}
async function query(sql, parameters = []) {
  if (!created || testUrl.pathname !== `/${testName}` || !DATABASE_PATTERN.test(testName)) throw new Error('Unsafe isolated connection.');
  return database.query(sql, parameters);
}
async function count(sql, parameters = []) { return Number((await query(sql, parameters)).rows[0].count); }
async function stock(warehouseId, productId) {
  return Number((await query('SELECT COALESCE(SUM(quantity),0) AS quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [warehouseId, productId])).rows[0].quantity);
}
async function request(path, body, expected = 200, method = body === undefined ? 'GET' : 'POST', cookie = adminCookie, headers = {}) {
  const response = await fetch(BASE + path, { method, headers: { Origin: BASE, Cookie: cookie, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  const data = await response.json().catch(() => ({}));
  equal(response.status, expected, `${method} ${path}: HTTP status`);
  if (response.status >= 400) {
    ensure(!Object.hasOwn(data, 'stack') && !Object.hasOwn(data, 'query') && !Object.hasOwn(data, 'password_hash'), 'Error response must be generic.');
  }
  return { data, response };
}
function cookieFrom(response) {
  const entries = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const value = entries.find(entry => entry.startsWith('nexus_session='))?.split(';', 1)[0];
  ensure(value && value.length > 30, 'Expected session cookie.');
  return value;
}
async function login(username, password, deviceFingerprint) {
  const body = { username, password, ...(deviceFingerprint ? { deviceFingerprint } : {}) };
  return cookieFrom((await request('/api/auth/login', body, 200, 'POST', '')).response);
}
async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const child = server;
  const exited = once(child, 'exit');
  child.kill();
  await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error('Isolated server did not exit.')), 10_000).unref())]);
  server = undefined;
}
async function ensurePortAvailable() {
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', () => reject(new Error('Audit test port is unavailable.')));
    probe.listen(PORT, '127.0.0.1', () => probe.close(resolve));
  });
}
async function startServer(webhookSecret = '') {
  await stopServer();
  await ensurePortAvailable();
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...childEnv, WALLET_WEBHOOK_SECRET: webhookSecret }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  server.stderr.on('data', chunk => {
    for (const match of chunk.toString().matchAll(/Request failed \{ name: '([A-Za-z]+)', code: (?:'([A-Z0-9]{5})'|undefined) \}/g)) {
      serverErrorTypes.add(`${match[1]}:${match[2] || 'unspecified'}`);
    }
  });
  let spawnError = false;
  server.once('error', () => { spawnError = true; });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (spawnError || server.exitCode !== null || server.signalCode !== null) throw new Error('Isolated server failed to start.');
    try {
      const response = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Retry the explicitly owned local process only. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Isolated server did not become ready.');
}
async function seedIsolatedDatabase() {
  const child = spawn(process.execPath, ['scripts/seed.mjs'], { env: childEnv, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  const [code] = await once(child, 'exit');
  equal(code, 0, 'Synthetic seed process failed.');
}
async function actor(username, branchId, permissions, password) {
  const user = (await query(`INSERT INTO users(branch_id,username,display_name,password_hash)
    SELECT $1,$2,$2,password_hash FROM users WHERE username='admin' RETURNING id`, [branchId, username])).rows[0];
  const role = (await query('INSERT INTO roles(code,name) VALUES($1,$1) RETURNING id', [`AUDIT_${randomBytes(6).toString('hex')}`])).rows[0];
  await query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)', [user.id, role.id]);
  const granted = await query('INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE code=ANY($2::text[]) RETURNING permission_id', [role.id, permissions]);
  equal(granted.rowCount, permissions.length, 'Synthetic permission fixture must match the catalog.');
  return { id: user.id, roleId: role.id, username, cookie: await login(username, password) };
}

try {
  process.loadEnvFile('.env.local');
  const configured = new URL(process.env.DATABASE_URL);
  ensure(['postgres:', 'postgresql:'].includes(configured.protocol), 'PostgreSQL configuration required.');
  ensure(['localhost', '127.0.0.1', '[::1]'].includes(configured.hostname), 'Only loopback PostgreSQL is allowed.');
  maintenanceUrl = new URL(configured);
  maintenanceUrl.pathname = '/postgres';
  maintenanceUrl.search = ''; // Connection-string query parameters cannot redirect host/service.
  maintenanceUrl.hash = '';
  testName = `nexus_audit_${Date.now()}_${randomBytes(6).toString('hex')}`;
  ensure(DATABASE_PATTERN.test(testName), 'Generated database name rejected.');
  testUrl = new URL(maintenanceUrl);
  testUrl.pathname = `/${testName}`;
  ensure(testUrl.pathname !== configured.pathname, 'Generated database must differ from configured application database.');
  const buildId = (await readFile('.next/BUILD_ID', 'utf8')).trim();
  ensure(buildId.length > 0 && buildId.length < 256, 'A completed production build is required.');
  await ensurePortAvailable();
  const password = randomBytes(32).toString('base64url');
  childEnv = { ...process.env, NODE_ENV: 'production', NODE_OPTIONS: '', NEXT_OUTPUT_DIR: '.next', DATABASE_URL: testUrl.toString(), PGOPTIONS: '-c timezone=UTC -c statement_timeout=30000',
    SESSION_SECRET: randomBytes(48).toString('base64url'), AUTH_SECRET: '', SEED_ADMIN_PASSWORD: password,
    SEED_ADMIN_EMAIL: 'audit-admin@example.test', LICENSE_ENFORCEMENT: 'off', LICENSE_PUBLIC_KEY_PATH: '', LICENSE_PUBLIC_KEY_PEM: '',
    LICENSE_INSTANCE_SECRET: '', LICENSE_INSTANCE_SECRET_PATH: '', APP_BASE_URL: BASE, GOOGLE_CLIENT_ID: 'audit-client.apps.example.test',
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'audit-client.apps.example.test', TURBO_API_KEY: '', TURBO_CLIENT_CODE: '',
    RESEND_API_KEY: '', PASSWORD_RESET_FROM: '', CUSTOMER_MESSAGE_ENDPOINT: '', CUSTOMER_MESSAGE_TOKEN: '', CUSTOMER_MESSAGE_CHANNEL: '',
    TRUSTED_PROXY_HOPS: '', WALLET_WEBHOOK_SECRET: '', ENABLE_PUBLIC_REGISTRATION: 'true', NEXT_TELEMETRY_DISABLED: '1' };
  maintenance = new pg.Pool({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 5000 });
  phase = 'isolated database creation';
  await maintenance.query(`CREATE DATABASE "${testName}"`);
  created = true;
  database = new pg.Pool({ connectionString: testUrl.toString(), connectionTimeoutMillis: 5000 });
  equal((await query('SELECT current_database() AS name')).rows[0].name, testName, 'Database identity must be the generated fixture.');
  await query('CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now())');
  for (const file of (await readdir('db/migrations')).filter(file => file.endsWith('.sql')).sort()) {
    await query(await readFile(`db/migrations/${file}`, 'utf8'));
    await query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
  }
  await seedIsolatedDatabase();
  await query("UPDATE app_license_state SET device_enforcement='off' WHERE singleton=true");
  await startServer();
  adminCookie = await login('admin', password);
  const adminId = (await request('/api/me')).data.actor.id;
  const branches = (await query('SELECT id,code FROM branches ORDER BY code')).rows;
  const main = branches.find(value => value.code === 'MAIN');
  const other = branches.find(value => value.code !== 'MAIN');
  ensure(main && other, 'Two synthetic branches required.');
  const warehouse = (await query('SELECT id FROM warehouses WHERE branch_id=$1', [main.id])).rows[0];
  const otherWarehouse = (await query('SELECT id FROM warehouses WHERE branch_id=$1', [other.id])).rows[0];
  const product = (await query("SELECT id,inventory_unit_id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  const supplier = (await query("SELECT id FROM suppliers WHERE code='SUP-TEST'")).rows[0];
  ensure(warehouse && otherWarehouse && product && supplier, 'Seed fixtures missing.');
  await query('INSERT INTO inventory_balances(warehouse_id,product_id,quantity,average_cost) VALUES($1,$2,100,60)', [otherWarehouse.id, product.id]);
  const cashier = await actor('audit-cashier', main.id, ['sales.create', 'sales.view'], password);
  const finance = await actor('audit-finance-main', main.id, ['accounting.reconcile'], password);
  const otherFinance = await actor('audit-finance-other', other.id, ['accounting.reconcile'], password);
  const live = await actor('audit-live', main.id, ['products.view'], password);
  const saleBody = (method = 'CARD', branch = main, store = warehouse) => ({ requestKey: randomUUID(), branchId: branch.id, warehouseId: store.id,
    expectedTotal: 114, items: [{ productId: product.id, unitId: product.inventory_unit_id, quantity: 1 }], payments: [{ method, amount: 114 }] });
  const makeWalletCheckout = async (reference, branch = main, store = warehouse, cookie = adminCookie) => {
    const res = await request('/api/checkout', {
      sale: saleBody('WALLET', branch, store),
      wallet: { provider: 'VODAFONE_CASH', amount: 114, senderPhone: '01012345678', referenceNumber: reference, confirmed: false },
    }, 201, 'POST', cookie);
    return (await query('SELECT * FROM wallet_transfers WHERE sale_id=$1', [res.data.sale.id])).rows[0];
  };
  let firstWallet;
  let manualWallet;
  let machineWallet;
  let giftInput;
  let giftResult;

  await check('unauthenticated operational APIs reject access before processing', async () => {
    for (const path of ['/api/bootstrap', '/api/payments/wallet', '/api/products']) await request(path, undefined, 401, 'GET', '');
    await request('/api/actions/supplier-payment', { amount: true }, 401, 'POST', '');
  });
  await check('forged Google token cannot link or grant an administrator account', async () => {
    const before = await count('SELECT count(*) AS count FROM oauth_identities');
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'audit-forged', email: 'audit-admin@example.test', email_verified: true, aud: childEnv.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url')}.`;
    await request('/api/auth/google', { credential: unsigned }, 401, 'POST', '');
    equal(await count('SELECT count(*) AS count FROM oauth_identities'), before, 'Forged identity must not be persisted.');
  });
  await check('public signup rejects privileged fields and empty-role bootstrap is forbidden', async () => {
    const before = await count('SELECT count(*) AS count FROM users');
    const body = { name: 'Audit signup', email: 'audit-empty@example.test', password };
    await request('/api/auth/register', { ...body, permissions: ['system.admin'] }, 400, 'POST', '');
    equal(await count('SELECT count(*) AS count FROM users'), before, 'Rejected privileged signup must not create a user.');
    const registered = await request('/api/auth/register', body, 200, 'POST', '');
    ensure(registered.data.isSystemAdmin === false, 'Public signup must never grant administration.');
    const emptyCookie = cookieFrom(registered.response);
    await request('/api/bootstrap', undefined, 403, 'GET', emptyCookie);
    await request('/api/payments/wallet', undefined, 403, 'GET', emptyCookie);
    equal(await count('SELECT count(*) AS count FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id WHERE ur.user_id=$1', [registered.data.user.id]), 0, 'Public signup role must have no permissions.');
  });
  await check('malformed checkout payloads do not write sales or consume inventory', async () => {
    const beforeSales = await count('SELECT count(*) AS count FROM sales');
    const beforeStock = await stock(warehouse.id, product.id);
    const valid = saleBody();
    for (const body of [null, [], { ...valid, requestKey: undefined }, { ...valid, stockAlreadyPosted: true },
      { ...valid, items: [{ ...valid.items[0], quantity: true }] }, { ...valid, payments: [{ method: 'CARD', amount: true }] }]) await request('/api/sales', body, 400);
    equal(await count('SELECT count(*) AS count FROM sales'), beforeSales, 'Malformed checkout changed sales.');
    equal(await stock(warehouse.id, product.id), beforeStock, 'Malformed checkout changed stock.');
  });
  await check('concurrent checkout retries produce one sale stock issue and balanced journal', async () => {
    const body = saleBody();
    const beforeStock = await stock(warehouse.id, product.id);
    const beforeMovements = await count('SELECT count(*) AS count FROM inventory_movements');
    const [first, replay] = await Promise.all([request('/api/sales', body, 201), request('/api/sales', body, 201)]);
    ensure(first.data.id === replay.data.id, 'Checkout retry must recover the same sale.');
    equal(await count('SELECT count(*) AS count FROM sale_idempotency WHERE user_id=$1 AND request_key=$2', [adminId, body.requestKey]), 1, 'Checkout replay record count.');
    equal(await stock(warehouse.id, product.id), beforeStock - 1, 'Checkout must consume stock once.');
    equal(await count('SELECT count(*) AS count FROM inventory_movements'), beforeMovements + 1, 'Checkout must issue one movement.');
    equal(await count("SELECT count(*) AS count FROM journal_entries WHERE reference_type='sale' AND reference_id=$1", [first.data.id]), 1, 'Checkout journal count.');
    const receipt = (await request(`/api/sales/${first.data.id}`)).data;
    equal(receipt.serverId, first.data.id, 'Saved checkout must support invoice reprints.');
    equal(receipt.items[0].deviceScan, null, 'Ordinary items must not invent a device scan.');
    await request('/api/sales', { ...body, notes: 'Conflicting replay' }, 409);
  });
  await check('wallet creation enforces finance confirmation permission and linked-target idempotency', async () => {
    await request('/api/sales', saleBody('WALLET'), 400, 'POST', cashier.cookie);
    const ref = `AUD${randomBytes(6).toString('hex').toUpperCase()}`;
    const checkout = {
      sale: saleBody('WALLET'),
      wallet: { provider: 'VODAFONE_CASH', amount: 114, senderPhone: '01012345678', referenceNumber: ref, confirmed: false },
    };
    await request('/api/checkout', { ...checkout, wallet: { ...checkout.wallet, confirmed: true } }, 403, 'POST', cashier.cookie);
    const [first, replay] = await Promise.all([request('/api/checkout', checkout, 201, 'POST', cashier.cookie), request('/api/checkout', checkout, 201, 'POST', cashier.cookie)]);
    ensure(first.data.sale.id === replay.data.sale.id && first.data.wallet.status === 'PENDING', 'Wallet checkout must recover one pending transfer.');
    firstWallet = (await query('SELECT id,provider,merchant_phone,sender_phone,amount,reference_number,status,sale_id,online_order_id,notes,verified_at,verified_by,created_at FROM wallet_transfers WHERE sale_id=$1', [first.data.sale.id])).rows[0];
    equal(await count('SELECT count(*) AS count FROM wallet_transfers WHERE sale_id=$1', [first.data.sale.id]), 1, 'Wallet target must not duplicate.');
    await request('/api/checkout', { ...checkout, wallet: { ...checkout.wallet, referenceNumber: 'DIFFERENT123' } }, 409, 'POST', cashier.cookie);
    await request('/api/payments/wallet', { amount: 114 }, 400);
    ensure(!Object.hasOwn(firstWallet, 'sms_raw_text') && !Object.hasOwn(firstWallet, 'receipt_image'), 'Wallet DTO must omit raw private evidence.');
  });
  await check('wallet reads and manual decisions respect role branch and terminal states', async () => {
    await request('/api/payments/wallet', undefined, 403, 'GET', cashier.cookie);
    const listed = (await request('/api/payments/wallet?limit=50&offset=0', undefined, 200, 'GET', finance.cookie)).data.transfers;
    ensure(listed.some(row => row.id === firstWallet.id), 'Finance must see its branch transfer.');
    ensure((await request('/api/payments/wallet', undefined, 200, 'GET', otherFinance.cookie)).data.transfers.every(row => row.id !== firstWallet.id), 'Other branch must not see the transfer.');
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'CONFIRM' }, 403, 'PATCH', cashier.cookie);
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'CONFIRM' }, 403, 'PATCH', otherFinance.cookie);
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'arbitrary' }, 400, 'PATCH', finance.cookie);
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'CONFIRM' }, 200, 'PATCH', finance.cookie);
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'CONFIRM' }, 200, 'PATCH', finance.cookie);
    await request('/api/payments/wallet', { transferId: firstWallet.id, action: 'REJECT' }, 409, 'PATCH', finance.cookie);
    equal(await count("SELECT count(*) AS count FROM audit_logs WHERE entity_id=$1 AND action='WALLET_TRANSFER_VERIFIED'", [firstWallet.id]), 1, 'Manual verification must audit once.');
    const otherTransfer = await makeWalletCheckout(`OTH${randomBytes(6).toString('hex').toUpperCase()}`, other, otherWarehouse);
    await request('/api/payments/wallet', { transferId: otherTransfer.id, action: 'CONFIRM' }, 403, 'PATCH', finance.cookie);
  });
  await check('unconfigured wallet webhook fails closed without persisting or matching SMS', async () => {
    const before = await count('SELECT count(*) AS count FROM received_sms_alerts');
    await request('/api/payments/wallet-webhook', { body: 'Vodafone تم استلام مبلغ 114 ج.م مرجع: UNSIGNED123' }, 503, 'POST', '');
    equal(await count('SELECT count(*) AS count FROM received_sms_alerts'), before, 'Unsigned unavailable webhook changed alerts.');
  });
  await check('manual SMS matching uses exact reference and branch and dedupes retries', async () => {
    const reference = `SMS${randomBytes(6).toString('hex').toUpperCase()}`;
    manualWallet = await makeWalletCheckout(reference);
    const sms = { sender: 'Vodafone', body: `تم استلام مبلغ 114 ج.م من رقم 01012345678 مرجع: ${reference}` };
    await request('/api/payments/wallet/sms', sms, 403, 'POST', cashier.cookie);
    await request('/api/payments/wallet/sms', sms, 400, 'POST', otherFinance.cookie);
    await request('/api/payments/wallet/sms', { ...sms, body: `تم إرسال مبلغ 114 ج.م مرجع: ${reference}` }, 400, 'POST', finance.cookie);
    const first = await request('/api/payments/wallet/sms', sms, 200, 'POST', finance.cookie);
    const replay = await request('/api/payments/wallet/sms', sms, 200, 'POST', finance.cookie);
    ensure(first.data.matched && replay.data.matched, 'Exact authorized SMS retry must recover its match.');
    equal(await count('SELECT count(*) AS count FROM received_sms_alerts WHERE matched_transfer_id=$1', [manualWallet.id]), 1, 'SMS alert must persist once.');
    equal((await query('SELECT status FROM wallet_transfers WHERE id=$1', [manualWallet.id])).rows[0].status, 'CONFIRMED', 'Matched transfer must confirm.');
  });
  await check('financial action retries commit one invoice and conflicting input returns 409', async () => {
    const body = { requestKey: randomUUID(), branchId: main.id, supplierId: supplier.id, number: `AUDIT-${randomBytes(6).toString('hex')}`, date: '2026-10-20', amount: 50 };
    const [first, replay] = await Promise.all([request('/api/actions/supplier-invoice', body, 201), request('/api/actions/supplier-invoice', body, 201)]);
    ensure(first.data.id === replay.data.id, 'Action retries must recover one invoice.');
    equal(await count('SELECT count(*) AS count FROM supplier_invoices WHERE invoice_number=$1', [body.number]), 1, 'Supplier invoice must persist once.');
    await request('/api/actions/supplier-invoice', { ...body, amount: 51 }, 409);
    const payment = { requestKey: randomUUID(), id: first.data.id, amount: 10, method: 'BANK' };
    const paid = await Promise.all([request('/api/actions/supplier-payment', payment, 201), request('/api/actions/supplier-payment', payment, 201)]);
    ensure(paid[0].data.id === paid[1].data.id, 'Payment retries must recover one payment.');
    equal(Number((await query('SELECT paid_total FROM supplier_invoices WHERE id=$1', [first.data.id])).rows[0].paid_total), 10, 'Invoice must collect payment once.');
    equal(await count('SELECT count(*) AS count FROM supplier_payments WHERE supplier_invoice_id=$1', [first.data.id]), 1, 'Payment record count.');
  });
  await check('gift issuance retries recover one bearer code with encrypted persisted result', async () => {
    giftInput = { requestKey: randomUUID(), branchId: main.id, value: '25.0000', method: 'CARD', expiresOn: '' };
    const [first, replay] = await Promise.all([request('/api/actions/gift-issue', giftInput, 201), request('/api/actions/gift-issue', giftInput, 201)]);
    giftResult = first.data;
    ensure(typeof giftResult.giftCode === 'string' && giftResult.giftCode.length > 20 && giftResult.giftCode === replay.data.giftCode && giftResult.id === replay.data.id, 'Gift replay must recover the same funded card.');
    const stored = (await query('SELECT result FROM operation_requests WHERE user_id=$1 AND request_key=$2', [adminId, giftInput.requestKey])).rows[0].result;
    ensure(stored.type === 'encrypted-idempotency-result' && stored.v === 1 && !JSON.stringify(stored).includes(giftResult.giftCode), 'Replay table must hold authenticated ciphertext.');
    equal(await count('SELECT count(*) AS count FROM gift_cards WHERE id=$1', [giftResult.id]), 1, 'Gift card count.');
    equal(await count("SELECT count(*) AS count FROM gift_card_movements WHERE gift_card_id=$1 AND kind='ISSUE'", [giftResult.id]), 1, 'Gift funding movement count.');
  });
  await check('restaurant creation duplicate requests preserve one order item and kitchen ticket', async () => {
    const beforeStock = await stock(warehouse.id, product.id);
    const body = { requestKey: randomUUID(), branchId: main.id, warehouseId: warehouse.id, orderType: 'TAKEAWAY', items: [{ productId: product.id, quantity: 1 }] };
    const [first, replay] = await Promise.all([request('/api/restaurant/orders', body, 201), request('/api/restaurant/orders', body, 201)]);
    ensure(first.data.id === replay.data.id, 'Restaurant retry must recover one order.');
    equal(await count('SELECT count(*) AS count FROM restaurant_order_items WHERE restaurant_order_id=$1', [first.data.id]), 1, 'Restaurant item count.');
    equal(await count('SELECT count(*) AS count FROM kitchen_tickets WHERE restaurant_order_id=$1', [first.data.id]), 1, 'Kitchen ticket count.');
    equal(await stock(warehouse.id, product.id), beforeStock, 'Uncompleted restaurant order must not consume stock.');
    await request('/api/restaurant/orders', { ...body, items: [{ productId: product.id, quantity: 2 }] }, 409);
    await request('/api/restaurant/orders', { ...body, requestKey: undefined }, 400);
  });
  await check('purchase order and receipt duplicates preserve one receipt stock increment and movement', async () => {
    const body = { requestKey: randomUUID(), branchId: main.id, warehouseId: warehouse.id, supplierId: supplier.id,
      items: [{ productId: product.id, unitId: product.inventory_unit_id, quantity: 2, unitCost: 60 }] };
    const [first, replay] = await Promise.all([request('/api/purchases/orders', body, 201), request('/api/purchases/orders', body, 201)]);
    ensure(first.data.id === replay.data.id, 'Purchase retry must recover one order.');
    equal(await count('SELECT count(*) AS count FROM purchase_order_items WHERE purchase_order_id=$1', [first.data.id]), 1, 'Purchase order item count.');
    await request('/api/purchases/orders', { ...body, notes: 'Conflicting retry' }, 409);
    await request('/api/purchases/orders', { id: first.data.id, status: 'PENDING_APPROVAL' }, 200, 'PATCH');
    await request('/api/purchases/orders', { id: first.data.id, status: 'APPROVED' }, 200, 'PATCH');
    const receipt = { requestKey: randomUUID(), supplierId: supplier.id, warehouseId: warehouse.id, purchaseOrderId: first.data.id, items: body.items };
    const beforeStock = await stock(warehouse.id, product.id);
    const received = await Promise.all([request('/api/purchases/receipts', receipt, 201), request('/api/purchases/receipts', receipt, 201)]);
    ensure(received[0].data.id === received[1].data.id, 'Receipt retry must recover one receipt.');
    equal(await stock(warehouse.id, product.id), beforeStock + 2, 'Receipt must increase stock once.');
    equal(await count('SELECT count(*) AS count FROM goods_receipts WHERE purchase_order_id=$1', [first.data.id]), 1, 'Receipt count.');
    equal(await count("SELECT count(*) AS count FROM inventory_movements WHERE reference_type='goods_receipt' AND reference_id=$1", [received[0].data.id]), 1, 'Receipt inventory movement count.');
    await request('/api/purchases/receipts', { ...receipt, items: [{ ...body.items[0], quantity: true }] }, 400);
    equal(Number((await query('SELECT received_quantity FROM purchase_order_items WHERE purchase_order_id=$1', [first.data.id])).rows[0].received_quantity), 2, 'Ordered quantity must not be double received.');
  });
  await check('permission revocation is enforced immediately across existing sessions', async () => {
    await request('/api/products', undefined, 200, 'GET', live.cookie);
    await query('DELETE FROM role_permissions WHERE role_id=$1', [live.roleId]);
    await request('/api/products', undefined, 403, 'GET', live.cookie);
    await query("INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE code='products.view'", [live.roleId]);
    await request('/api/products', undefined, 200, 'GET', live.cookie);
  });
  await check('session logout account disable and password changes invalidate live access', async () => {
    const loggedOut = await login(live.username, password);
    await request('/api/auth/logout', {}, 200, 'POST', loggedOut);
    await request('/api/me', undefined, 401, 'GET', loggedOut);
    await query('UPDATE users SET active=false WHERE id=$1', [live.id]);
    await request('/api/me', undefined, 401, 'GET', live.cookie);
    await query('UPDATE users SET active=true WHERE id=$1', [live.id]);
    const nextPassword = randomBytes(32).toString('base64url');
    await request(`/api/users/${live.id}`, { password: nextPassword }, 200, 'PATCH');
    await request('/api/me', undefined, 401, 'GET', live.cookie);
    live.cookie = await login(live.username, nextPassword);
    live.password = nextPassword;
  });
  await check('device revocation immediately blocks a previously approved session', async () => {
    const fingerprint = `audit-device-${randomBytes(12).toString('hex')}`;
    const device = (await query("INSERT INTO authorized_devices(device_fingerprint,device_name,status,expires_at) VALUES($1,'Synthetic audit device','active',now()+interval '1 day') RETURNING id", [fingerprint])).rows[0];
    await query("UPDATE app_license_state SET device_enforcement='required' WHERE singleton=true");
    const approvedCookie = await login(live.username, live.password, fingerprint);
    await request('/api/products', undefined, 200, 'GET', approvedCookie);
    await query("UPDATE authorized_devices SET status='blocked' WHERE id=$1", [device.id]);
    await request('/api/products', undefined, 401, 'GET', approvedCookie);
    await query("UPDATE app_license_state SET device_enforcement='off' WHERE singleton=true");
  });
  await check('authenticated webhook matching dedupes concurrent delivery after fail-closed configuration', async () => {
    const reference = `HOOK${randomBytes(6).toString('hex').toUpperCase()}`;
    machineWallet = await makeWalletCheckout(reference);
    const secret = randomBytes(48).toString('base64url');
    await startServer(secret);
    const sms = { sender: 'Vodafone', body: `تم استلام مبلغ 114 ج.م مرجع: ${reference}` };
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = `sha256=${createHmac('sha256', secret).update(`${ts}.${JSON.stringify(sms)}`).digest('hex')}`;
    await request('/api/payments/wallet-webhook', sms, 401, 'POST', '');
    await request('/api/payments/wallet-webhook', sms, 401, 'POST', '', { Authorization: `Bearer ${secret}` });
    await request('/api/payments/wallet-webhook', sms, 401, 'POST', '', { 'x-webhook-timestamp': ts, 'x-webhook-signature': 'sha256=' + '0'.repeat(64) });
    const [first, replay] = await Promise.all([
      request('/api/payments/wallet-webhook', sms, 200, 'POST', '', { 'x-webhook-timestamp': ts, 'x-webhook-signature': sig }),
      request('/api/payments/wallet-webhook', sms, 200, 'POST', '', { 'x-webhook-timestamp': ts, 'x-webhook-signature': sig }),
    ]);
    ensure(first.data.matched && replay.data.matched, 'Authenticated exact webhook retry must recover its match.');
    equal(await count('SELECT count(*) AS count FROM received_sms_alerts WHERE matched_transfer_id=$1', [machineWallet.id]), 1, 'Webhook must persist one alert.');
    equal(await count("SELECT count(*) AS count FROM audit_logs WHERE entity_id=$1 AND action='WALLET_SMS_MATCHED'", [machineWallet.id]), 1, 'Webhook must confirm once.');
    const giftReplay = await request('/api/actions/gift-issue', giftInput, 201);
    ensure(giftReplay.data.id === giftResult.id && giftReplay.data.giftCode === giftResult.giftCode, 'Encrypted gift replay must survive process restart.');
  });
  await check('all posted journals remain balanced and stock never becomes negative', async () => {
    equal(await count("SELECT count(*) AS count FROM (SELECT j.id FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING abs(sum(l.debit-l.credit))>0.0001) invalid"), 0, 'Unbalanced posted journals found.');
    equal(await count('SELECT count(*) AS count FROM inventory_balances WHERE quantity<0 OR reserved_quantity<0 OR reserved_quantity>quantity'), 0, 'Invalid stock balances found.');
  });
} catch (error) {
  failure = true;
  if (!results.some(result => result.status === 'fail')) results.push({ name: phase, status: 'fail', ...safeFailure(error) });
  console.error(`Audit security integration failed during: ${phase}. Sensitive diagnostic output was suppressed.`);
  process.exitCode = 1;
} finally {
  try { await stopServer(); } catch { failure = true; results.push({ name: 'isolated server teardown', status: 'fail', category: 'TEARDOWN_FAILED' }); }
  if (database) await database.end().catch(() => { failure = true; });
  if (created) {
    try {
      ensure(DATABASE_PATTERN.test(testName) && testUrl.pathname === `/${testName}` && maintenanceUrl.pathname === '/postgres'
        && ['localhost', '127.0.0.1', '[::1]'].includes(testUrl.hostname), 'Unsafe teardown target.');
      await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [testName]);
      await maintenance.query(`DROP DATABASE "${testName}"`);
      removed = true;
    } catch { failure = true; results.push({ name: 'isolated database teardown', status: 'fail', category: 'TEARDOWN_FAILED' }); }
  }
  if (maintenance) await maintenance.end().catch(() => { failure = true; });
  if (failure) process.exitCode = 1;
  await mkdir('docs/audit', { recursive: true });
  await writeFile(REPORT, JSON.stringify({ startedAt, completedAt: new Date().toISOString(), databaseIsolated: true,
    configuredApplicationDatabaseUsed: false, generatedDatabaseCreated: created, generatedDatabaseRemoved: removed,
    serverErrorTypes: [...serverErrorTypes],
    ...(created && !removed ? { isolatedDatabaseName: testName } : {}), status: failure ? 'fail' : 'pass', checks: results.length, results }, null, 2));
  console.log(`Audit security integration: ${results.filter(result => result.status === 'pass').length}/${results.length} checks passed; isolated database removed: ${removed}.`);
}
