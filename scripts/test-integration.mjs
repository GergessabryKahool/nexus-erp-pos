import { testOperations } from './test-operations.mjs';
import { testInventory } from './test-inventory.mjs';
import { testApiRegressions } from './test-api-regressions.mjs';
import { testCheckoutIntegrity } from './test-checkout-integrity.mjs';
import { testReturnDrafts } from './test-return-drafts.mjs';
import { testResourceLifecycles } from './test-resource-lifecycles.mjs';
import { testCommerce } from './test-commerce.mjs';
import assert from 'node:assert/strict';
import { createDecipheriv, createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { join, dirname } from 'node:path';
import { createServer } from 'node:net';
import pg from 'pg';
import { testOnline } from './test-online.mjs';
import { testShifts } from './test-shifts.mjs';
import { testTransfers } from './test-transfers.mjs';
import { testCustomer } from './test-customer.mjs';
import { testProducts } from './test-products.mjs';
import { testAccount } from './test-account.mjs';
import { testSupport } from './test-support.mjs';
import { testLicense } from './test-license.mjs';

process.loadEnvFile('.env.local');
const sourceUrl = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(sourceUrl.hostname)) throw new Error('Integration tests require local PostgreSQL. No remote database is modified.');
const testName = `gerges_review_${Date.now()}_${randomBytes(4).toString('hex')}`;
if (!/^gerges_review_\d+_[a-f0-9]{8}$/.test(testName)) throw new Error('Unsafe test database name.');
const testUrl = new URL(sourceUrl); testUrl.pathname = `/${testName}`;
const password = randomBytes(24).toString('base64url');
const apiRegressionsOnly=process.argv.includes('--api-regressions-only');
const licenseOnly=process.argv.includes('--license-only');
const checkoutOnly=process.argv.includes('--checkout-only');
const turboPermissionBindingsOnly=process.argv.includes('--turbo-permission-bindings-only');
if (turboPermissionBindingsOnly) process.env.TURBO_PERMISSION_TRANSPORT_LOG = join(process.cwd(), 'docs/audit/phase-closure-20261025/permission-turbo-provider.jsonl');
const googleAuthBindingsOnly=process.argv.includes('--google-auth-bindings-only');
const licenseKeyPair=licenseOnly?generateKeyPairSync('ed25519'):null;
const googleTestKeys=googleAuthBindingsOnly?generateKeyPairSync('rsa',{modulusLength:2048}):null;
const googleClientId='local-google-audit.apps.googleusercontent.com',googleTestKid='google-local-auth-test';
const backupEncryptionKey = randomBytes(48).toString('base64url');
const env = { ...process.env, TURBO_API_KEY: process.argv.includes('--commerce-only')?'fixture-key':'', TURBO_CLIENT_CODE: process.argv.includes('--commerce-only')?'fixture-client':'', DATABASE_URL: testUrl.toString(), PGOPTIONS: '-c timezone=UTC', SESSION_SECRET: randomBytes(48).toString('hex'), BACKUP_ENCRYPTION_KEY: backupEncryptionKey, SEED_ADMIN_PASSWORD: password, SEED_ADMIN_EMAIL: 'review@example.test', APP_BASE_URL: apiRegressionsOnly?'https://example.test':'', RESEND_API_KEY: apiRegressionsOnly?'synthetic-recovery-key':'', PASSWORD_RESET_FROM: apiRegressionsOnly?'fixture@example.test':'', TEST_RECOVERY_TRANSPORT:apiRegressionsOnly?'1':'', CUSTOMER_MESSAGE_ENDPOINT: '', CUSTOMER_MESSAGE_TOKEN: '', CUSTOMER_MESSAGE_CHANNEL: '', LICENSE_ENFORCEMENT:licenseOnly?'required':'off', LICENSE_PUBLIC_KEY_PATH:'', LICENSE_PUBLIC_KEY_PEM:licenseKeyPair?.publicKey.export({type:'spki',format:'pem'}).toString()||'', LICENSE_INSTANCE_SECRET:licenseOnly?randomBytes(48).toString('base64url'):'', LICENSE_INSTANCE_SECRET_PATH:'', ENABLE_PUBLIC_REGISTRATION: 'true', NEXT_TELEMETRY_DISABLED: '1' };
if (process.argv.includes('--commerce-only')) env.TURBO_WEBHOOK_SECRET = randomBytes(48).toString('base64url');
if (turboPermissionBindingsOnly) env.TURBO_WEBHOOK_SECRET = randomBytes(48).toString('base64url');
// Unrelated provider credentials never propagate from the operational env into
// these disposable servers. Dedicated transport fixtures opt in explicitly.
Object.assign(env,{GOOGLE_CLIENT_ID:'',NEXT_PUBLIC_GOOGLE_CLIENT_ID:'',GEMINI_API_KEY:'',OPENAI_API_KEY:''});
if (googleAuthBindingsOnly) Object.assign(env,{GOOGLE_CLIENT_ID:googleClientId,TEST_GOOGLE_AUTH_TRANSPORT:'1',TEST_GOOGLE_AUTH_JWKS:JSON.stringify({keys:[{...googleTestKeys.publicKey.export({format:'jwk'}),kid:googleTestKid,alg:'RS256',use:'sig'}]})});
const adminPool = new pg.Pool({ connectionString: sourceUrl.toString(), connectionTimeoutMillis: 5000 });
let database; let server; let created = false; let serverOutput = '';
const testPort=process.env.INTEGRATION_TEST_PORT||'4317';
if (!/^\d{4,5}$/.test(testPort)||Number(testPort)<1024||Number(testPort)>65535) throw new Error('Use a local integration test port from 1024 to 65535.');
const results = []; const base = `http://127.0.0.1:${testPort}`;
let cookie = '';
async function request(path, body, expected = 200, method = body === undefined ? 'GET' : 'POST', session = cookie, extraHeaders = {}) {
  // Supply fresh client request IDs for legacy business-workflow fixtures.
  // Explicit keys (including deliberately invalid ones) stay untouched, so
  // retries still share their intended ID. Strict missing-key rejection is
  // covered by the separate audit-security checkout/action contract checks.
  if (method === 'POST' && (['/api/sales', '/api/purchases/orders', '/api/purchases/receipts', '/api/restaurant/orders'].includes(path) || path.startsWith('/api/actions/'))
      && body && typeof body === 'object' && !Array.isArray(body) && !Object.hasOwn(body, 'requestKey')) {
    body = { ...body, requestKey: randomUUID() };
  }
  const response = await fetch(base + path, { method, headers: { Origin: base, Cookie: session, 'Content-Type': 'application/json', ...extraHeaders }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const data = await response.json().catch(() => ({}));
  assert.equal(response.status, expected, `${method} ${path}: ${data.error || JSON.stringify(data).slice(0, 250)}`);
  return { response, data };
}
async function check(name, fn) { await fn(); results.push({ name, status: 'pass' }); console.log(`PASS ${name}`); }
async function runScript(path) {
  const child = spawn(process.execPath, [...(path.endsWith('.ts')?['--import','tsx']:[]),path], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { output += value; });
  const [code] = await once(child, 'exit'); if (code !== 0) throw new Error(`${path} failed: ${output.slice(-1500)}`);
}

try {
  // Refuse to use an existing listener before creating any test database.
  await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',reject);probe.listen(Number(testPort),'127.0.0.1',()=>probe.close(error=>error?reject(error):resolve()));});
  await adminPool.query(`CREATE DATABASE "${testName}"`); created = true;
  database = new pg.Pool({ connectionString: testUrl.toString() });
  await database.query('CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  for (const file of (await readdir('db/migrations')).filter(file => file.endsWith('.sql')).sort()) {
    await database.query(await readFile(`db/migrations/${file}`, 'utf8')); await database.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  }
  await runScript('scripts/seed.mjs');
  // Legacy workflow fixtures do not represent enrolled terminals. Device
  // approval/revocation is exercised separately by test-audit-security.mjs;
  // change only this newly generated database, never the configured source DB.
  await database.query("UPDATE app_license_state SET device_enforcement='off' WHERE singleton=true");
  server = spawn(process.execPath, [...(googleAuthBindingsOnly?['--import','./scripts/test-google-auth-transport.mjs']:[]),...(turboPermissionBindingsOnly?['--import','./scripts/test-turbo-permission-transport.mjs']:process.argv.includes('--commerce-only')?['--import','./scripts/test-carrier-transport.mjs']:[]),...(apiRegressionsOnly?['--import','./scripts/test-recovery-transport.mjs']:[]),'node_modules/next/dist/bin/next', 'start', '-p', testPort, '-H', '127.0.0.1'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { serverOutput = (serverOutput + data).slice(-8000); }); server.stderr.on('data', data => { serverOutput = (serverOutput + data).slice(-8000); });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode!==null||server.signalCode!==null) throw new Error('Owned isolated server exited before readiness.');
    if (serverOutput.includes('Ready in')) try { if ((await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('Isolated test server failed to start: ' + serverOutput);
  await check('unauthenticated API access rejected', async () => { await request('/api/products', undefined, 401); await request('/api/bootstrap', undefined, 401); });
  if (!licenseOnly) {
  await check('administrator login and authenticated bootstrap', async () => { const result = await request('/api/auth/login', { username: 'admin', password }); cookie = result.response.headers.get('set-cookie').split(';')[0]; assert.ok(cookie); });
  await check('logout revokes a copied server-side session token', async () => {
    const login = await request('/api/auth/login', { username: 'admin', password });
    const copiedCookie = login.response.headers.get('set-cookie').split(';')[0];
    await request('/api/auth/logout', {}, 200, 'POST', copiedCookie);
    await request('/api/me', undefined, 401, 'GET', copiedCookie);
    const current = await request('/api/me');
    assert.ok(current.data.actor.id);
  });
  await check('login attempts preserve account lockout and enforce shared database throttling', async () => {
    const adminHash = (await database.query("SELECT password_hash FROM users WHERE username='admin'")).rows[0].password_hash;
    const probe = (await database.query("INSERT INTO users(username,display_name,password_hash) VALUES('rate-limit-probe','Rate limit probe',$1) RETURNING id", [adminHash])).rows[0];
    for (let attempt = 0; attempt < 5; attempt++) await request('/api/auth/login', { username: 'rate-limit-probe', password: 'deliberately-wrong' }, 401, 'POST', '');
    const locked = (await database.query('SELECT failed_login_count,locked_until FROM users WHERE id=$1', [probe.id])).rows[0];
    assert.equal(locked.failed_login_count, 5);
    assert.ok(new Date(locked.locked_until).getTime() > Date.now());
    for (let attempt = 0; attempt < 5; attempt++) await request('/api/auth/login', { username: 'rate-limit-probe', password: 'deliberately-wrong' }, 401, 'POST', '');
    await request('/api/auth/login', { username: 'rate-limit-probe', password: 'deliberately-wrong' }, 429, 'POST', '');
    const account = await database.query('SELECT failed_login_count,locked_until FROM users WHERE id=$1', [probe.id]);
    assert.equal(account.rows[0].failed_login_count, 5);
    assert.equal(new Date(account.rows[0].locked_until).getTime(), new Date(locked.locked_until).getTime());
    await database.query('DELETE FROM users WHERE id=$1', [probe.id]);
  });
  await check('expired account lockout restarts failed-login counting before relocking', async () => {
    const adminHash = (await database.query("SELECT password_hash FROM users WHERE username='admin'")).rows[0].password_hash;
    const probe = (await database.query("INSERT INTO users(username,display_name,password_hash,failed_login_count,locked_until) VALUES('expired-lock-probe','Expired lock probe',$1,5,now()-interval '1 second') RETURNING id", [adminHash])).rows[0];
    await request('/api/auth/login', { username: 'expired-lock-probe', password: 'deliberately-wrong' }, 401, 'POST', '');
    const restarted = (await database.query('SELECT failed_login_count,locked_until FROM users WHERE id=$1', [probe.id])).rows[0];
    assert.equal(restarted.failed_login_count, 1);
    assert.equal(restarted.locked_until, null);
    for (let attempt = 0; attempt < 4; attempt++) await request('/api/auth/login', { username: 'expired-lock-probe', password: 'deliberately-wrong' }, 401, 'POST', '');
    const relocked = (await database.query('SELECT failed_login_count,locked_until FROM users WHERE id=$1', [probe.id])).rows[0];
    assert.equal(relocked.failed_login_count, 5);
    assert.ok(new Date(relocked.locked_until).getTime() > Date.now());
    await database.query('DELETE FROM users WHERE id=$1', [probe.id]);
  });
  if(!apiRegressionsOnly)await check('production password recovery never exposes reset links without configured email delivery', async () => {
    const response = await request('/api/auth/password-reset/request', { email: 'review@example.test' }, 503);
    assert.equal(response.data.developmentResetLink, undefined);
    assert.equal(typeof response.data.error, 'string');
    assert.ok(response.data.error.length > 0);
    assert.equal(response.data.token, undefined);
    assert.equal(response.data.code, undefined);
  });
  }
  const boot = licenseOnly ? { branches: (await database.query('SELECT id,code,name FROM branches')).rows } : (await request('/api/bootstrap')).data;
  const main = boot.branches.find(branch => branch.code === 'MAIN'); const other = licenseOnly ? null : boot.branches.find(branch => branch.code !== 'MAIN');
  const warehouse = licenseOnly ? null : boot.warehouses.find(value => value.branchId === main.id); const otherWarehouse = licenseOnly ? null : boot.warehouses.find(value => value.branchId === other.id);
  const unit = licenseOnly ? null : boot.units.find(value => value.code === 'pcs'); const box = licenseOnly ? null : boot.units.find(value => value.code === 'box'); const product = licenseOnly ? null : boot.products[0];
  if (!licenseOnly) await check('resource pagination rejects malformed and excessive values while valid reads work', async () => {
    await request('/api/resources/branches?page=-1', undefined, 400);
    await request('/api/resources/branches?page=10001', undefined, 400);
    await request('/api/resources/branches?page=0%3BDROP%20TABLE%20branches', undefined, 400);
    const firstPage = await request('/api/resources/branches?page=0');
    assert.ok(Array.isArray(firstPage.data.rows));
  });
  if (process.argv.includes('--qa-reconciliation-only')) {
    const { testReconciliation } = await import('./test-qa-reconciliation.mjs');
    await testReconciliation({ request, check, database, main, warehouse, unit, product });
  } else if (process.argv.includes('--resources-only')) {
    await testResourceLifecycles({request,check,database,main,unit});
  } else if (process.argv.includes('--resource-scope-bindings-only')) {
    const { testResourceScopeBindings } = await import('./test-resource-scope-bindings.mjs');
    await testResourceScopeBindings({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--device-api-boundaries-only')) {
    const { testDeviceApiBoundaries } = await import('./test-device-api-boundaries.mjs');
    await testDeviceApiBoundaries({request,check,database,base,adminCookie:cookie});
  } else if (googleAuthBindingsOnly) {
    const { testGoogleAuthBindings } = await import('./test-google-auth-bindings.mjs');
    await testGoogleAuthBindings({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie,googleTestPrivateKey:googleTestKeys.privateKey,googleClientId,googleTestKid});
  } else if (turboPermissionBindingsOnly) {
    const { testTurboPermissionBindings } = await import('./test-turbo-permission-bindings.mjs');
    await testTurboPermissionBindings({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie,webhookSecret:env.TURBO_WEBHOOK_SECRET});
  } else if (process.argv.includes('--posting-permission-bindings-only')) {
    const { testPostingPermissionBindings } = await import('./test-posting-permission-bindings.mjs');
    await testPostingPermissionBindings({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--operations-permission-bindings-only')) {
    const { testOperationsPermissionBindings } = await import('./test-operations-permission-bindings.mjs');
    await testOperationsPermissionBindings({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--report-summaries-only')) {
    const { testReportSummaries } = await import('./test-report-summaries.mjs');
    await testReportSummaries({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--resource-permission-bindings-only')) {
    const { testResourcePermissionBindings } = await import('./test-resource-permission-bindings.mjs');
    await testResourcePermissionBindings({request,check,database,main,other,unit});
  } else if (process.argv.includes('--permission-bindings-only')) {
    const { testPermissionBindings } = await import('./test-permission-bindings.mjs');
    await testPermissionBindings({request,check,database,boot,main,other,warehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--online-optin-edit-only')) {
    const { testOnlineOptInEdit } = await import('./test-online-optin-edit.mjs');
    await testOnlineOptInEdit({request,check,database,boot,main,other,warehouse,unit});
  } else if (process.argv.includes('--return-drafts-only')) {
    await testReturnDrafts({request,check,database,main,warehouse,unit,base,adminCookie:cookie});
  } else if (process.argv.includes('--qa-concurrency-only')) {
    const { testQaConcurrency } = await import('./test-qa-concurrency.mjs');
    await testQaConcurrency({request,check,database,main,otherWarehouse,warehouse,unit,base,password});
  } else if (process.argv.includes('--qa-integrity-only')) {
    const { testQaIntegrity } = await import('./test-qa-integrity.mjs');
    await testQaIntegrity({database,request,check,main,warehouse,unit});
  } else if (process.argv.includes('--qa-scale-only')) {
    const { testQaScale } = await import('./test-qa-scale.mjs');
    await testQaScale({database,request,check,main,warehouse,unit,base,adminCookie:cookie});
  } else if (checkoutOnly) {
    await testCheckoutIntegrity({request,check,database,main,other,warehouse,unit});
  } else if (licenseOnly) {
    await testLicense({request,check,database,main,privateKey:licenseKeyPair.privateKey,adminPassword:password});
  } else if (process.argv.includes('--reset-fixture-only')) {
    await check('phone-shop reset preserves credentials and branches while rebuilding exactly 100 products',()=>runScript('scripts/test-phone-fixture.ts'));
  } else if (process.argv.includes('--operations-only')) {
    await testOperations({request,check,database,boot,main,other,warehouse,unit});
  } else if (process.argv.includes('--inventory-only')) {
    await testInventory({request,check,database,boot,main,other,warehouse,otherWarehouse,unit});
  } else if (apiRegressionsOnly) {
    await testApiRegressions({request,check,database,boot,main,other,warehouse,unit,base});
  } else if (process.argv.includes('--commerce-only')) {
    await testCommerce({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,webhookSecret:env.TURBO_WEBHOOK_SECRET});
  } else if (process.argv.includes('--qa-lifecycle-only')) {
    const { testQaLifecycle } = await import('./test-qa-lifecycle.mjs');
    await testQaLifecycle({request,check,database,boot,main,warehouse,unit});
  } else if (process.argv.includes('--shifts-only')) {
    await testShifts({ request, check, database, boot, main, other, warehouse, unit });
  } else if (process.argv.includes('--transfers-only')) {
    await testTransfers({request,check,database,boot,unit});
  } else if (process.argv.includes('--customer-only')) {
    await testCustomer({request,check,database,main,warehouse,unit});
  } else if (process.argv.includes('--products-account-only')) {
    await testProducts({request,check,database,boot,main,warehouse,unit});
    // Exercise fixture isolation with an existing gate, as in the full suite.
    await request('/api/admin/access',{action:'configure',enabled:true,sessionDurationMinutes:15,newPassword:'FixtureGate8'});
    await testAccount({request,check,database,main,adminCookie:cookie});
  } else if (process.argv.includes('--support-only')) {
    await testSupport({request,check,database,boot,main,other,base,adminCookie:cookie,password});
  } else {
  await check('malformed request bodies are rejected across operating APIs without server errors or state changes',async()=>{
    const before=(await database.query('SELECT (SELECT count(*) FROM sales)::int AS sales,(SELECT count(*) FROM inventory_movements)::int AS movements,(SELECT count(*) FROM stock_transfers)::int AS transfers,(SELECT value FROM settings WHERE key=\'application\' AND branch_id IS NULL) AS settings')).rows[0];
    for(const [path,method] of [
      ['/api/sales','POST'],['/api/returns','POST'],['/api/products','POST'],['/api/products','DELETE'],['/api/purchases/orders','POST'],['/api/purchases/orders','PATCH'],['/api/purchases/receipts','POST'],
      ['/api/inventory/movements','POST'],['/api/inventory/workspace','POST'],['/api/transfers','POST'],['/api/restaurant/orders','POST'],['/api/shifts','POST'],
      ['/api/settings/application','PUT'],['/api/preferences','PATCH'],['/api/system/status','POST'],['/api/users','POST'],['/api/account','PATCH'],['/api/notifications','PATCH'],
      ['/api/products/import','POST'],['/api/labels','POST'],['/api/online','POST'],['/api/online/couriers','POST'],['/api/online/finance','POST'],['/api/online/import','POST'],
      ['/api/resources/branches','POST'],['/api/actions/expense','POST'],['/api/customer/auth','POST'],['/api/public/reservations','POST']
    ]) await request(path,null,400,method);
    for(const body of [[],false,17,'text'])await request('/api/settings/application',body,400,'PUT');
    const after=(await database.query('SELECT (SELECT count(*) FROM sales)::int AS sales,(SELECT count(*) FROM inventory_movements)::int AS movements,(SELECT count(*) FROM stock_transfers)::int AS transfers,(SELECT value FROM settings WHERE key=\'application\' AND branch_id IS NULL) AS settings')).rows[0];
    assert.deepEqual(after,before);
  });
  await check('public customer OTP requests are generic, rate-limited and persist failed verification attempts', async () => {
    const phone = '+15551234567';
    const customer = (await database.query('INSERT INTO customers(code,name,phone) VALUES($1,$2,$3) RETURNING id', [`REVIEW-PHONE-${randomBytes(4).toString('hex')}`, 'OTP fixture', phone])).rows[0];
    const requested = await request('/api/customer/auth', { action: 'request', phone }, 200, 'POST', '');
    assert.equal(requested.data.accepted, true);
    const before = await database.query("SELECT id,attempt_count FROM customer_otp_codes WHERE phone_normalized='15551234567' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1");
    assert.equal(before.rowCount, 1);
    const outbox = await database.query("SELECT status FROM customer_message_outbox WHERE source_type='customer-otp' AND source_id=$1", [before.rows[0].id]);
    assert.equal(outbox.rows[0].status, 'PENDING');
    await request('/api/customer/auth', { action: 'verify', phone, code: '111111' }, 400, 'POST', '');
    const after = await database.query('SELECT attempt_count FROM customer_otp_codes WHERE id=$1', [before.rows[0].id]);
    assert.equal(after.rows[0].attempt_count, 1);
    const unknown = await request('/api/customer/auth', { action: 'request', phone: '+15559876543' }, 200, 'POST', '');
    assert.equal(unknown.data.accepted, true);
    await database.query('DELETE FROM customers WHERE id=$1', [customer.id]);
  });
  await check('public table reservation remains pending, avoids overlaps, and can be cancelled by its bearer link', async () => {
    const table = (await database.query(
      "INSERT INTO restaurant_tables(branch_id,code,name,seats) VALUES($1,$2,'Public booking fixture',4) RETURNING id",
      [main.id, `PUB-${randomBytes(4).toString('hex')}`]
    )).rows[0];
    const startsAt = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
    const requestKey = randomUUID();
    const booking = await request('/api/public/reservations', { branchId: main.id, name: 'Public reservation fixture', phone: '+15557654321', partySize: 2, startsAt, requestKey }, 201, 'POST', '');
    assert.ok(booking.data.token);
    const status = await request(`/api/public/reservations/${booking.data.token}`, undefined, 200, 'GET', '');
    assert.equal(status.data.status, 'PENDING');
    assert.equal(status.data.guest_phone, undefined);
    const bookedTable = (await database.query('SELECT table_id FROM reservations WHERE id=$1', [booking.data.reservationId])).rows[0].table_id;
    const blockers = (await database.query(
      `INSERT INTO reservations(branch_id,table_id,guest_name,party_size,reserved_at,ends_at,status)
       SELECT branch_id,id,'Overlap fixture',2,$2,$2::timestamptz+interval '2 hours','CONFIRMED'
       FROM restaurant_tables WHERE branch_id=$1 AND id<>$3 AND seats>=2 AND status<>'OUT_OF_SERVICE'
       RETURNING id`,
      [main.id, startsAt, bookedTable]
    )).rows.map(row => row.id);
    await request('/api/public/reservations', { branchId: main.id, name: 'Overlap fixture', phone: '+15557654322', partySize: 2, startsAt, requestKey: randomUUID() }, 400, 'POST', '');
    if (blockers.length) await database.query('DELETE FROM reservations WHERE id=ANY($1::uuid[])', [blockers]);
    await request(`/api/public/reservations/${booking.data.token}`, undefined, 200, 'DELETE', '');
    assert.equal((await request(`/api/public/reservations/${booking.data.token}`, undefined, 200, 'GET', '')).data.status, 'CANCELLED');
    const repeated = await Promise.all(Array.from({ length: 2 }, () => request(
      '/api/public/reservations',
      { branchId: main.id, name: 'Public reservation fixture', phone: '+15557654321', partySize: 2, startsAt, requestKey },
      201,
      'POST',
      ''
    )));
    for (const retry of repeated) {
      assert.equal(retry.data.reservationId, booking.data.reservationId);
      assert.equal(retry.data.token, booking.data.token);
    }
    assert.equal((await request(`/api/public/reservations/${repeated[0].data.token}`, undefined, 200, 'GET', '')).data.status, 'CANCELLED');
    assert.equal((await database.query('SELECT count(*)::int AS count FROM reservations WHERE public_request_key=$1', [requestKey])).rows[0].count, 1);
    await database.query('DELETE FROM reservations WHERE id=$1', [booking.data.reservationId]);
    await database.query('DELETE FROM restaurant_tables WHERE id=$1', [table.id]);
  });
  const backendPassword = `Review-backend-${randomBytes(12).toString('hex')}`;
  let backendCookie = '';
  await check('backend console password gate protects APIs and issues an origin-wide cookie', async () => {
    const access = (await request('/api/admin/access')).data;
    assert.equal(access.enabled, false);
    await request('/api/admin/access', { action: 'configure', enabled: true, sessionDurationMinutes: 15, newPassword: backendPassword });
    assert.equal((await request('/api/admin/access')).data.unlocked, false);
    await request('/api/admin/overview', undefined, 403);
    const failedCookie = (await request('/api/admin/access', { action: 'unlock', password: 'Wrong-backend-password' }, 403)).response.headers.get('set-cookie');
    assert.equal(failedCookie, null);
  });
  await check('backend password failures persist, lock after five attempts, and clear on successful unlock', async () => {
    for (let attempt = 0; attempt < 4; attempt++) await request('/api/admin/access', { action: 'unlock', password: 'Incorrect-backend-password' }, 403);
    const adminId = (await database.query("SELECT id FROM users WHERE username='admin'")).rows[0].id;
    const locked = await database.query('SELECT failed_attempt_count,locked_until FROM backend_access_attempts WHERE user_id=$1', [adminId]);
    assert.equal(locked.rows[0].failed_attempt_count, 5);
    assert.ok(new Date(locked.rows[0].locked_until).getTime() > Date.now());
    await database.query('UPDATE backend_access_attempts SET locked_until=now()-interval \'1 second\' WHERE user_id=$1', [adminId]);
    const unlocked = await request('/api/admin/access', { action: 'unlock', password: backendPassword });
    const setCookie = unlocked.response.headers.get('set-cookie');
    assert.ok(setCookie?.toLowerCase().includes('path=/'));
    backendCookie = setCookie.split(';')[0];
    cookie = `${cookie}; ${backendCookie}`;
    assert.equal((await request('/api/admin/access')).data.unlocked, true);
    assert.equal((await database.query('SELECT failed_attempt_count FROM backend_access_attempts WHERE user_id=$1', [adminId])).rows[0].failed_attempt_count, 0);
  });
  await check('backend page changes the signed-in account password without losing either session', async () => {
    const temporaryPassword = randomBytes(24).toString('hex');
    const changed = await request('/api/admin/account-password', { currentPassword: password, newPassword: temporaryPassword });
    const sessionCookie = changed.response.headers.get('set-cookie').split(';')[0];
    cookie = `${sessionCookie}; ${backendCookie}`;
    assert.equal((await request('/api/me')).data.actor.id, boot.actor.id);
    assert.equal((await request('/api/admin/access')).data.unlocked, true);
    const restored = await request('/api/admin/account-password', { currentPassword: temporaryPassword, newPassword: password });
    cookie = `${restored.response.headers.get('set-cookie').split(';')[0]}; ${backendCookie}`;
    assert.equal((await request('/api/me')).data.actor.id, boot.actor.id);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM audit_logs WHERE action='BACKEND_ACCOUNT_PASSWORD_CHANGED'")).rows[0].count, 2);
  });
  await check('temporary grants become effective, expire, revoke immediately and are audited', async () => {
    const staffUsername = `review_grant_${randomBytes(4).toString('hex')}`;
    const staffPassword = `Review-staff-${randomBytes(12).toString('hex')}`;
    const staff = (await request('/api/users', {
      username: staffUsername,
      displayName: 'Temporary grant fixture',
      password: staffPassword,
      branchId: main.id,
      permissions: ['products.view']
    }, 201)).data;
    const staffLogin = await request('/api/auth/login', { username: staffUsername, password: staffPassword }, 200, 'POST', '');
    const staffCookie = staffLogin.response.headers.get('set-cookie').split(';')[0];
    await request('/api/actions/stock-count', {}, 403, 'POST', staffCookie);
    const startsAt = new Date(Date.now() - 1000).toISOString();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const grant = (await request('/api/admin/grants', { action: 'grant', userId: staff.id, permission: 'inventory.count', startsAt, expiresAt, note: 'Integration test grant' }, 201)).data;
    assert.equal((await database.query('SELECT permission_id FROM user_permission_grants WHERE id=$1', [grant.id])).rowCount, 1);
    await request('/api/actions/stock-count', {}, 400, 'POST', staffCookie);
    await database.query('UPDATE user_permission_grants SET expires_at=now()-interval \'1 second\' WHERE id=$1', [grant.id]);
    await request('/api/actions/stock-count', {}, 403, 'POST', staffCookie);
    await request('/api/admin/grants', { action: 'revoke', grantId: grant.id, reason: 'Integration test complete' });
    assert.equal((await database.query('SELECT revoked_at FROM user_permission_grants WHERE id=$1', [grant.id])).rows[0].revoked_at !== null, true);
    await request('/api/actions/stock-count', {}, 403, 'POST', staffCookie);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM audit_logs WHERE entity_id=$1 AND action IN ('TEMP_PERMISSION_GRANTED','TEMP_PERMISSION_REVOKED')", [grant.id])).rows[0].count, 2);
  });
  await check('notification read and mark-all actions persist through the account API', async () => {
    const notifications = (await database.query("INSERT INTO notifications (severity,title,body) VALUES ('INFO','Review read','Review'),('WARNING','Review all','Review') RETURNING id")).rows;
    await request('/api/notifications', { id: notifications[0].id }, 200, 'PATCH');
    await request('/api/notifications', { all: true }, 200, 'PATCH');
    const visible = (await request('/api/notifications')).data.notifications;
    for (const notification of notifications) assert.ok(visible.find(value => value.id === notification.id).readAt);
  });
  if (!process.argv.includes('--online-only')) {
  const resources = ['branches', 'warehouses', 'units', 'conversions', 'categories', 'suppliers', 'customers', 'accounts', 'analytical', 'taxes', 'banks', 'assets', 'budgets', 'employees', 'tables', 'pricing', 'audit', 'balances', 'receipts', 'attendance', 'leave', 'payroll', 'journals', 'customer-invoices', 'supplier-invoices', 'applicants', 'interviews', 'goals', 'reviews', 'contracts', 'reservations','stock-counts','stock-reservations','label-batches','barcodes','recipes','recipe-items','purchase-returns','supplier-credits','bank-reconciliations','loyalty-programs','loyalty-accounts','loyalty-movements','loyalty-rewards','reward-coupons','gift-cards','campaigns','campaign-messages','restaurant-modifiers','inventory-batches'];
  for (const resource of resources) await check(`resource read: ${resource}`, async () => { const { data } = await request('/api/resources/' + resource); assert.ok(Array.isArray(data.rows)); });
  for (const path of ['/api/dashboard', '/api/products', '/api/users', '/api/transfers', '/api/inventory/movements', '/api/purchases/orders', '/api/notifications', '/api/shifts', '/api/restaurant/orders', '/api/admin/overview']) await check(`authenticated read: ${path}`, () => request(path));
  await check('dashboard provides a full sales week, branch totals and accurate capped low-stock counts', async () => {
    const { data } = await request('/api/dashboard');
    assert.equal(data.daily.length, 7);
    assert.ok(Array.isArray(data.branches));
    assert.ok(data.branches.every(branch => 'today' in branch && 'invoices' in branch));
    assert.ok(Array.isArray(data.lowStock));
    assert.ok(data.lowStock.length <= 10);
    assert.ok(Number(data.lowStockCount) >= data.lowStock.length);
    assert.equal(data.canViewInventory, true);
  });
  for (const reportId of ['report-daily','report-branch-sales','report-products','report-margin','report-payment-methods','report-shifts','report-cash','report-cashier-drawer','report-cash-difference','report-returns','report-online-orders','report-online-sales','report-online-returns','report-online-profit']) await check(`report: ${reportId}`, () => request('/api/reports/operations?reportId=' + reportId));
  await check('low-stock drill-down matches dashboard counts, thresholds and selected branch', async () => {
    const fixtures = (await database.query(`INSERT INTO products (sku,name,inventory_unit_id,sales_unit_id,min_stock)
      SELECT 'REVIEW-LOW-' || n, 'Low stock fixture ' || n, $1, $1, CASE WHEN n=12 THEN 0 ELSE 5 END
      FROM generate_series(1,12) AS n RETURNING id,sku`, [unit.id])).rows;
    const stocked = fixtures.find(row => row.sku === 'REVIEW-LOW-1').id;
    const noMinimum = fixtures.find(row => row.sku === 'REVIEW-LOW-12').id;
    try {
      await database.query('INSERT INTO inventory_balances (warehouse_id,product_id,quantity,average_cost) VALUES ($1,$2,10,0)', [otherWarehouse.id, stocked]);
      for (const branch of [main, other]) {
        const dashboard = (await request('/api/dashboard?branchId=' + branch.id)).data;
        const low = (await request('/api/inventory/balances?low=true&branchId=' + branch.id)).data.balances;
        assert.equal(dashboard.lowStockCount, low.length);
        assert.equal(dashboard.lowStock.length, 10);
        assert.ok(dashboard.lowStock.every(row => low.some(item => item.id === row.id)));
        assert.ok(low.every(row => Number(row.minStock) > 0 && Number(row.available) <= Number(row.minStock)));
        assert.ok(!low.some(row => row.id === noMinimum));
        assert.equal(low.some(row => row.id === stocked), branch.id === main.id);
      }
      const all = (await request('/api/inventory/balances?branchId=' + main.id)).data.balances;
      assert.ok(all.some(row => row.id === noMinimum), 'Unconfigured items still appear in the full stock list');
    } finally {
      const ids = fixtures.map(row => row.id);
      await database.query('DELETE FROM inventory_balances WHERE product_id=ANY($1::uuid[])', [ids]);
      await database.query('DELETE FROM products WHERE id=ANY($1::uuid[])', [ids]);
    }
  });
  await check('master records create and update with duplicate protection', async () => {
    const body = { code: 'REVIEW', name: 'Review supplier', phone: '', email: '', address: '', credit_limit: 1000, active: true };
    const row = (await request('/api/resources/suppliers', body, 201)).data;
    await request('/api/resources/suppliers', { ...body, id: row.id, name: 'Updated supplier' }, 200, 'PATCH');
    assert.equal((await database.query('SELECT name FROM suppliers WHERE id=$1', [row.id])).rows[0].name, 'Updated supplier');
    await request('/api/resources/suppliers', body, 409);
    await request('/api/resources/taxes', { code: 'BAD', name: 'Bad tax', rate: 120 }, 400);
  });
  await check('category cycles and changes to existing unit dimensions rejected', async () => {
    const parent = (await request('/api/resources/categories', { code: 'P', name: 'Parent' }, 201)).data;
    const child = (await request('/api/resources/categories', { code: 'C', name: 'Child', parent_id: parent.id }, 201)).data;
    await request('/api/resources/categories', { id: parent.id, code: 'P', name: 'Parent', parent_id: child.id }, 400, 'PATCH');
    await request('/api/resources/units', { id: unit.id, code: 'pcs', name: 'Piece', dimension: 'WEIGHT', decimal_precision: 0 }, 400, 'PATCH');
  });
  await check('date-only HR fields round trip without timezone shifts', async () => {
    const employee = (await request('/api/resources/employees', { employee_number: 'E-REVIEW', name: 'Review employee', branch_id: main.id, job_title: 'Cashier', hired_at: '2026-10-02', salary: 1000 }, 201)).data;
    const row = (await request('/api/resources/employees')).data.rows.find(value => value.id === employee.id);
    assert.equal(row.hired_at, '2026-10-02');
  });
  const sale = { branchId: main.id, warehouseId: warehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 2 }], payments: [{ method: 'CARD', amount: 228 }] };
  await check('sale rejects mismatched branch and warehouse', () => request('/api/sales', { ...sale, warehouseId: otherWarehouse.id }, 400));
  await check('cash sale requires an open shift', () => request('/api/sales', { ...sale, payments: [{ method: 'CASH', amount: 228 }] }, 400));
  await check('credit sale requires a registered customer', () => request('/api/sales', { ...sale, payments: [{ method: 'CREDIT', amount: 228 }] }, 400));
  const registers = (await request('/api/shifts')).data.registers;
  const shift = (await request('/api/shifts', { action: 'open', branchId: main.id, cashRegisterId: registers.find(value => value.branchId === main.id).id, openingCash: 0 }, 201)).data;
  let completed;
  await check('cash sale atomically updates stock, payment, cash and audit', async () => {
    completed = (await request('/api/sales', { ...sale, shiftId: shift.id, payments: [{ method: 'CASH', amount: 228 }] }, 201)).data;
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [warehouse.id, product.id])).rows[0].quantity), 98);
    assert.equal(Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1', [shift.id])).rows[0].expected_cash), 228);
    assert.equal((await database.query('SELECT 1 FROM sale_payments WHERE sale_id=$1', [completed.id])).rowCount, 1);
    assert.equal((await database.query("SELECT 1 FROM audit_logs WHERE entity_id=$1 AND action='SALE_COMPLETED'", [completed.id])).rowCount, 1);
  });
  await check('failed checkout rolls back without creating a sale', async () => {
    await request('/api/sales', { ...sale, items: [{ productId: product.id, unitId: unit.id, quantity: 999 }], payments: [{ method: 'CARD', amount: 113886 }] }, 400);
    assert.equal((await database.query('SELECT COUNT(*)::int AS count FROM sales')).rows[0].count, 1);
  });
  await check('branch analysis distinguishes identical branch names and honors the selected branch', async () => {
    const fixture = (await database.query(`INSERT INTO sales (sale_number,branch_id,warehouse_id,total,completed_at)
      VALUES ('REVIEW-BRANCH-FIXTURE',$1,$2,12.34,now()) RETURNING id`, [other.id, otherWarehouse.id])).rows[0];
    try {
      await database.query('UPDATE branches SET name=$1 WHERE id=$2', [main.name, other.id]);
      const report = (await request('/api/reports/operations?reportId=report-branch-sales')).data.rows;
      const sameName = report.filter(row => row.name === main.name);
      assert.equal(sameName.length, 2);
      assert.deepEqual(new Set(sameName.map(row => row.id)), new Set([main.id, other.id]));
      assert.equal(Number(sameName.find(row => row.id === other.id).total), 12.34);
      const scoped = (await request('/api/reports/operations?reportId=report-branch-sales&branchId=' + main.id)).data.rows;
      assert.equal(scoped.length, 1);
      assert.equal(scoped[0].id, main.id);
    } finally {
      await database.query('UPDATE branches SET name=$1 WHERE id=$2', [other.name, other.id]);
      await database.query('DELETE FROM sales WHERE id=$1', [fixture.id]);
    }
  });
  await check('sales reports include both Cairo day boundaries in summer and winter', async () => {
    for (const [day, timestamps] of [
      ['2026-01-15', ['2026-01-14T21:59:59Z', '2026-01-14T22:00:00Z', '2026-01-15T21:59:59Z', '2026-01-15T22:00:00Z']],
      ['2026-07-15', ['2026-07-14T20:59:59Z', '2026-07-14T21:00:00Z', '2026-07-15T20:59:59Z', '2026-07-15T21:00:00Z']],
    ]) {
      const fixtures = (await database.query(`INSERT INTO sales (sale_number,branch_id,warehouse_id,total,completed_at)
        SELECT 'REVIEW-DATE-' || n, $1, $2, n*10, stamp
        FROM unnest($3::timestamptz[]) WITH ORDINALITY AS t(stamp,n) RETURNING id`, [main.id, warehouse.id, timestamps])).rows;
      try {
        for (const endpoint of ['/api/reports/operations?reportId=report-daily&', '/api/reports/sales?']) {
          const report = (await request(`${endpoint}from=${day}&to=${day}&branchId=${main.id}`)).data;
          assert.equal(report.rows.length, 1);
          assert.equal(Number(report.rows[0].total), 50);
          assert.equal(report.rows[0].name ?? report.rows[0].day, day);
          assert.equal(report.rows[0].count ?? report.rows[0].saleCount, 2);
        }
      } finally {
        await database.query('DELETE FROM sales WHERE id=ANY($1::uuid[])', [fixtures.map(row => row.id)]);
      }
    }
  });
  await check('concurrent retry of one checkout creates only one sale', async () => {
    const body = { ...sale, requestKey: randomUUID(), items: [{ productId: product.id, unitId: unit.id, quantity: 1 }], payments: [{ method: 'CARD', amount: 114 }] };
    const responses = await Promise.all([request('/api/sales', body, 201), request('/api/sales', body, 201)]);
    assert.equal(responses[0].data.id, responses[1].data.id);
    assert.equal((await database.query('SELECT COUNT(*)::int AS count FROM sales')).rows[0].count, 2);
    await request('/api/sales', { ...body, notes: 'Different request' }, 409);
  });
  await check('partial return restores stock and refunds drawer exactly once', async () => {
    const item = (await database.query('SELECT id FROM sale_items WHERE sale_id=$1', [completed.id])).rows[0];
    await request('/api/returns', { saleId: completed.id, items: [{ saleItemId: item.id, quantity: 1 }], refundMethod: 'CASH' }, 201);
    assert.equal(Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1', [shift.id])).rows[0].expected_cash), 114);
    await request('/api/returns', { saleId: completed.id, items: [{ saleItemId: item.id, quantity: 2 }] }, 400);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [warehouse.id, product.id])).rows[0].quantity), 98);
  });
  let createdProduct;
  await check('product and price creation and editing persist together', async () => {
    const body = { sku: 'REVIEW-PRODUCT', name: 'Review product', inventoryUnitId: unit.id, salesUnitId: unit.id, branchId: main.id, price: 50, cost: 20, taxRate: 0 };
    createdProduct = (await request('/api/products', body, 201)).data;
    await request('/api/products', { ...body, id: createdProduct.id, price: 60 }, 200, 'PATCH');
    assert.equal(Number((await database.query('SELECT price FROM product_prices WHERE product_id=$1 AND effective_to IS NULL', [createdProduct.id])).rows[0].price), 60);
    await request('/api/products', { ...body, sku: 'INVALID-COST', cost: -5 }, 400);
    assert.equal((await database.query("SELECT 1 FROM products WHERE sku='INVALID-COST'")).rowCount, 0);
  });
  await check('box receipt uses base-unit weighted average cost', async () => {
    await request('/api/inventory/movements', { productId: createdProduct.id, warehouseId: warehouse.id, unitId: box.id, quantity: 1, unitCost: 120, movementType: 'RECEIPT' }, 201);
    const balance = (await database.query('SELECT quantity, average_cost FROM inventory_balances WHERE product_id=$1', [createdProduct.id])).rows[0];
    assert.equal(Number(balance.quantity), 12); assert.equal(Number(balance.average_cost), 10);
  });
  await check('reserved stock cannot be issued', async () => {
    await database.query('UPDATE inventory_balances SET reserved_quantity=11 WHERE product_id=$1', [createdProduct.id]);
    await request('/api/inventory/movements', { productId: createdProduct.id, warehouseId: warehouse.id, unitId: unit.id, quantity: 2, movementType: 'ISSUE' }, 400);
  });
  await check('low stock is calculated from available database balances', async () => {
    await database.query('UPDATE products SET min_stock=2 WHERE id=$1', [createdProduct.id]);
    const rows = (await request('/api/inventory/balances?low=true')).data.balances;
    const row = rows.find(value => value.id === createdProduct.id); assert.ok(row); assert.equal(Number(row.available), 1);
  });
  const supplier = (await database.query('SELECT id FROM suppliers LIMIT 1')).rows[0];
  await check('purchase order approval and receipt update outstanding quantities', async () => {
    const order = (await request('/api/purchases/orders', { supplierId: supplier.id, branchId: main.id, warehouseId: warehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 3, unitCost: 60 }] }, 201)).data;
    await request('/api/purchases/orders', { id: order.id, status: 'PENDING_APPROVAL' }, 200, 'PATCH');
    await request('/api/purchases/orders', { id: order.id, status: 'APPROVED' }, 200, 'PATCH');
    const receipt = { purchaseOrderId: order.id, supplierId: supplier.id, warehouseId: warehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 3, unitCost: 60 }] };
    await request('/api/purchases/receipts', receipt, 201); await request('/api/purchases/receipts', receipt, 400);
    assert.equal((await database.query('SELECT status FROM purchase_orders WHERE id=$1', [order.id])).rows[0].status, 'RECEIVED');
  });
  let transfer;
  await check('transfer lifecycle posts source and destination stock once', async () => {
    transfer = (await request('/api/transfers', { sourceWarehouseId: warehouse.id, destinationWarehouseId: otherWarehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 2 }] }, 201)).data;
    for (const status of ['PENDING_APPROVAL', 'APPROVED', 'LOADED', 'IN_TRANSIT', 'RECEIVED']) await request(`/api/transfers/${transfer.id}/status`, { status });
    await request(`/api/transfers/${transfer.id}/status`, { status: 'RECEIVED' }, 400);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [otherWarehouse.id, product.id])).rows[0].quantity), 2);
    assert.equal(Number((await database.query('SELECT average_cost FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2', [otherWarehouse.id, product.id])).rows[0].average_cost), 60);
  });
  await check('online import prevents duplicate external orders', async () => {
    const order = { platform: 'Review', externalOrderReference: 'R-001', branchId: main.id, warehouseId: warehouse.id, paymentMethod: 'CARD', expectedTotal: 114, items: [{ productId: product.id, unitId: unit.id, quantity: 1 }] };
    await request('/api/sales/import', { orders: [order] }, 201);
    const duplicate = (await request('/api/sales/import', { orders: [order] }, 207)).data; assert.equal(duplicate.failed, 1);
  });
  await check('completing one table order preserves other active orders', async () => {
    const table = (await database.query('SELECT id FROM restaurant_tables LIMIT 1')).rows[0];
    const body = { branchId: main.id, tableId: table.id, orderType: 'DINE_IN', items: [{ productId: product.id, quantity: 1 }] };
    const first = (await request('/api/restaurant/orders', body, 201)).data;
    const second = (await request('/api/restaurant/orders', body, 201)).data;
    for (const status of ['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED']) await request(`/api/restaurant/orders/${first.id}/status`, { status });
    assert.equal((await database.query('SELECT status FROM restaurant_tables WHERE id=$1', [table.id])).rows[0].status, 'OCCUPIED');
    await request(`/api/restaurant/orders/${second.id}/status`, { status: 'CANCELLED' });
    assert.equal((await database.query('SELECT status FROM restaurant_tables WHERE id=$1', [table.id])).rows[0].status, 'AVAILABLE');
  });
  const managerPassword = randomBytes(16).toString('hex');
  const manager = (await request('/api/users', { username: 'review_manager', displayName: 'Review manager', password: managerPassword, branchId: other.id, permissions: ['dashboard.view', 'backend.view', 'backend.users', 'users.manage', 'sales.view', 'sales.create', 'inventory.view', 'inventory.transfer', 'transfers.approve', 'reports.view', 'purchases.receive'] }, 201)).data;
  let managerCookie = (await request('/api/auth/login', { username: 'review_manager', password: managerPassword })).response.headers.get('set-cookie').split(';')[0];
  const managerAccess = await request('/api/admin/access', { action: 'unlock', password: backendPassword }, 200, 'POST', managerCookie);
  managerCookie = `${managerCookie}; ${managerAccess.response.headers.get('set-cookie').split(';')[0]}`;
  await check('branch-scoped reads do not expose other branch sales and movements', async () => {
    assert.equal((await request('/api/sales', undefined, 200, 'GET', managerCookie)).data.sales.length, 0);
    const movements = (await request('/api/inventory/movements', undefined, 200, 'GET', managerCookie)).data.movements;
    assert.ok(movements.every(row => row.warehouseName === otherWarehouse.name));
    await request('/api/reports/sales?branchId=' + main.id, undefined, 403, 'GET', managerCookie);
    await request('/api/dashboard?branchId=' + main.id, undefined, 403, 'GET', managerCookie);
    await request('/api/inventory/balances?low=true&branchId=' + main.id, undefined, 403, 'GET', managerCookie);
  });
  await check('dashboard-only users do not receive low-stock details or inventory access', async () => {
    const observerPassword = randomBytes(16).toString('hex');
    await request('/api/users', { username: 'review_observer', displayName: 'Review observer', password: observerPassword, branchId: main.id, permissions: ['dashboard.view'] }, 201);
    const observerCookie = (await request('/api/auth/login', { username: 'review_observer', password: observerPassword })).response.headers.get('set-cookie').split(';')[0];
    const dashboard = (await request('/api/dashboard', undefined, 200, 'GET', observerCookie)).data;
    assert.equal(dashboard.canViewInventory, false);
    assert.deepEqual(dashboard.lowStock, []);
    assert.equal(dashboard.lowStockCount, 0);
    assert.ok(dashboard.branches.every(branch => branch.id === main.id));
    await request('/api/inventory/balances?low=true', undefined, 403, 'GET', observerCookie);
  });
  await check('user managers can access scoped user creation with only their granted permissions', async () => {
    const result = (await request('/api/users', undefined, 200, 'GET', managerCookie)).data;
    assert.ok(result.users.every(user => user.branchName === other.name));
    assert.ok(result.permissionCatalog.includes('users.manage'));
    assert.ok(!result.permissionCatalog.includes('system.admin'));
    assert.ok(!result.permissionCatalog.includes('users.view'));
  });
  await check('user manager cannot grant admin or reset administrator password', async () => {
    await request('/api/users', { username: 'escalated', displayName: 'Escalated', password: managerPassword, permissions: ['system.admin'] }, 403, 'POST', managerCookie);
    await request('/api/users/' + boot.actor.id, { password: managerPassword }, 403, 'PATCH', managerCookie);
  });
  await check('manual sale discounts need the discount permission', async () => {
    await request('/api/sales', { branchId: other.id, warehouseId: otherWarehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 1, discount: 10 }], payments: [{ method: 'CARD', amount: 102.6 }] }, 403, 'POST', managerCookie);
  });
  await check('transfer actions and receipts enforce branch access', async () => {
    await request(`/api/transfers/${transfer.id}/status`, { status: 'APPROVED' }, 403, 'POST', managerCookie);
    await request('/api/purchases/receipts', { supplierId: supplier.id, warehouseId: warehouse.id, items: [{ productId: product.id, unitId: unit.id, quantity: 1, unitCost: 60 }] }, 403, 'POST', managerCookie);
  });
  await check('user management permission alone cannot reset passwords', async () => {
    await request('/api/users/' + manager.id, { password: randomBytes(16).toString('hex') }, 403, 'PATCH', managerCookie);
    await request('/api/me', undefined, 200, 'GET', managerCookie);
  });
  await check('password reset rejects malformed and out-of-range values without changing credentials', async () => {
    const before = (await database.query('SELECT password_hash FROM users WHERE id=$1', [manager.id])).rows[0].password_hash;
    for (const value of ['', ' '.repeat(8), 'short7!', 'x'.repeat(257), null, 123, true]) await request('/api/users/' + manager.id, { password: value }, 400, 'PATCH');
    for (const body of [null, [], 'invalid']) await request('/api/users/' + manager.id, body, 400, 'PATCH');
    assert.equal((await database.query('SELECT password_hash FROM users WHERE id=$1', [manager.id])).rows[0].password_hash, before);
  });
  await check('administrator password reset revokes old sessions, unlocks login and audits without secrets', async () => {
    const nextPassword = ' ' + randomBytes(24).toString('hex') + ' ';
    const beforeRoles = (await database.query('SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id', [manager.id])).rows;
    await database.query("INSERT INTO password_reset_requests(user_id,email_fingerprint,token_hash,expires_at) VALUES($1,'reset-test',$2,now()+interval '30 minutes')", [manager.id, randomBytes(32).toString('hex')]);
    await database.query("UPDATE users SET failed_login_count=5,locked_until=now()+interval '15 minutes' WHERE id=$1", [manager.id]);
    await request('/api/users/' + manager.id, { password: nextPassword }, 200, 'PATCH');
    const saved = (await database.query('SELECT password_hash,failed_login_count,locked_until FROM users WHERE id=$1', [manager.id])).rows[0];
    assert.ok(saved.password_hash.startsWith('scrypt$')); assert.notEqual(saved.password_hash, nextPassword);
    assert.equal(saved.failed_login_count, 0); assert.equal(saved.locked_until, null);
    assert.equal((await database.query('SELECT 1 FROM password_reset_requests WHERE user_id=$1 AND used_at IS NULL', [manager.id])).rowCount, 0);
    assert.deepEqual((await database.query('SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id', [manager.id])).rows, beforeRoles);
    await request('/api/me', undefined, 401, 'GET', managerCookie);
    await request('/api/auth/login', { username: 'review_manager', password: managerPassword }, 401);
    const login = await request('/api/auth/login', { username: 'review_manager', password: nextPassword });
    await request('/api/me', undefined, 200, 'GET', login.response.headers.get('set-cookie').split(';')[0]);
    const logs = (await database.query("SELECT user_id,entity_id,before_data,after_data FROM audit_logs WHERE action='USER_PASSWORD_RESET' AND entity_id=$1", [manager.id])).rows;
    assert.equal(logs.length, 1); assert.equal(logs[0].user_id, boot.actor.id);
    assert.equal(logs[0].before_data, null); assert.equal(logs[0].after_data, null);
    assert.ok(!JSON.stringify(logs).includes(nextPassword)); assert.ok(!JSON.stringify(logs).includes(saved.password_hash));
  });
  await check('malformed IDs and dates return validation errors', async () => { await request('/api/inventory/movements?productId=bad', undefined, 400); await request('/api/reports/sales?from=2026-02-30', undefined, 400); });
  await check('self-service account changes require current password and persist', async () => {
    const account = (await request('/api/account')).data;
    await request('/api/account', { ...account, email: 'new@example.test', currentPassword: 'wrong-password' }, 400, 'PATCH');
    await request('/api/account', { ...account, displayName: 'Reviewed administrator' }, 200, 'PATCH');
    assert.equal((await request('/api/account')).data.displayName, 'Reviewed administrator');
  });
  const employee = (await database.query("SELECT id FROM employees WHERE employee_number='E-REVIEW'")).rows[0];
  await check('attendance clock-in/out persists and rejects duplicate clock-in', async () => {
    await request('/api/actions/hr-checkin', { employeeId: employee.id }, 201);
    await request('/api/actions/hr-checkin', { employeeId: employee.id }, 400);
    await request('/api/actions/hr-checkout', { employeeId: employee.id }, 201);
    assert.ok((await database.query('SELECT clock_out_at>=clock_in_at AS valid FROM attendance WHERE employee_id=$1',[employee.id])).rows[0].valid);
  });
  await check('leave requests reject overlaps and approval cannot be repeated', async () => {
    const body={employeeId:employee.id,leaveType:'ANNUAL',from:'2026-11-01',to:'2026-11-03'};
    const leave=(await request('/api/actions/leave-request',body,201)).data;
    await request('/api/actions/leave-request',body,400);
    await request('/api/actions/leave-decision',{id:leave.id,status:'APPROVED'},201);
    await request('/api/actions/leave-decision',{id:leave.id,status:'APPROVED'},400);
  });
  await check('payroll derives salary and prevents duplicate overlapping periods', async () => {
    const body={employeeId:employee.id,from:'2026-10-01',to:'2026-10-31',deductions:100};
    const payroll=(await request('/api/actions/payroll-run',body,201)).data;
    assert.equal(Number((await database.query('SELECT net_pay FROM payroll WHERE id=$1',[payroll.id])).rows[0].net_pay),900);
    await request('/api/actions/payroll-run',body,400);
    await request('/api/actions/payroll-approve',{id:payroll.id},201);
  });
  const accountRows=(await database.query("INSERT INTO accounts (code,name,account_type) VALUES ('REVIEW-CASH','Cash','ASSET'),('REVIEW-EXPENSE','Expense','EXPENSE'),('REVIEW-REVENUE','Revenue','REVENUE') RETURNING id,account_type")).rows;
  const cashAccount=accountRows.find(row=>row.account_type==='ASSET').id;const expenseAccount=accountRows.find(row=>row.account_type==='EXPENSE').id;const incomeAccount=accountRows.find(row=>row.account_type==='REVENUE').id;
  await check('journal posting is balanced and concurrent retries create one entry', async () => {
    const body={requestKey:randomUUID(),branchId:main.id,date:'2026-10-02',debitAccountId:expenseAccount,creditAccountId:cashAccount,amount:25,memo:'Review expense'};
    const rows=await Promise.all([request('/api/actions/expense',body,201),request('/api/actions/expense',body,201)]);
    assert.equal(rows[0].data.id,rows[1].data.id);
    const totals=(await database.query('SELECT SUM(debit) AS debit,SUM(credit) AS credit,COUNT(*)::int AS count FROM journal_lines WHERE journal_entry_id=$1',[rows[0].data.id])).rows[0];
    assert.equal(Number(totals.debit),25);assert.equal(Number(totals.credit),25);assert.equal(totals.count,2);
    await request('/api/actions/income',{...body,requestKey:randomUUID()},400);
    await request('/api/actions/income',{...body,requestKey:randomUUID(),debitAccountId:cashAccount,creditAccountId:incomeAccount},201);
    const balances=(await request('/api/finance/summary')).data.balances;assert.equal(Number(balances.find(row=>row.id===cashAccount).balance),0);
  });
  await check('supplier invoice payment maintains outstanding balance and rejects overpayment',async()=>{
    const invoice=(await request('/api/actions/supplier-invoice',{branchId:main.id,supplierId:supplier.id,number:'REVIEW-INV',date:'2026-10-02',amount:100},201)).data;
    await request('/api/actions/supplier-payment',{id:invoice.id,amount:35,method:'BANK'},201);
    await request('/api/actions/supplier-payment',{id:invoice.id,amount:100,method:'BANK'},400);
    const saved=(await database.query('SELECT paid_total,status FROM supplier_invoices WHERE id=$1',[invoice.id])).rows[0];assert.equal(Number(saved.paid_total),35);assert.equal(saved.status,'PARTIAL');
  });
  await check('customer collection credits the drawer and settles the receivable',async()=>{
    const customer=(await database.query('SELECT id FROM customers LIMIT 1')).rows[0];
    const invoice=(await database.query("INSERT INTO customer_invoices (invoice_number,customer_id,branch_id,invoice_date,total) VALUES ('REVIEW-AR',$1,$2,current_date,50) RETURNING id",[customer.id,main.id])).rows[0];
    const before=Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1',[shift.id])).rows[0].expected_cash);
    await request('/api/actions/customer-payment',{id:invoice.id,amount:50,method:'CASH'},201);
    assert.equal((await database.query('SELECT status FROM customer_invoices WHERE id=$1',[invoice.id])).rows[0].status,'PAID');
    assert.equal(Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1',[shift.id])).rows[0].expected_cash),before+50);
  });
  await check('restaurant reservations reject overlapping bookings and can be cancelled',async()=>{
    const table=(await database.query('SELECT id FROM restaurant_tables LIMIT 1')).rows[0];
    const body={tableId:table.id,guestName:'Review guest',partySize:2,startsAt:'2026-11-01T18:00:00+02:00',duration:60};
    const booking=(await request('/api/actions/reservation-create',body,201)).data;
    await request('/api/actions/reservation-create',body,400);
    await request('/api/actions/reservation-cancel',{id:booking.id},201);
    await request('/api/actions/reservation-create',body,201);
  });
  await check('stock counts reject stale snapshots and apply only the variance',async()=>{
    const quantity=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
    await request('/api/actions/stock-count',{warehouseId:warehouse.id,productId:product.id,expectedQuantity:quantity-1,countedQuantity:quantity},400);
    await request('/api/actions/stock-count',{warehouseId:warehouse.id,productId:product.id,expectedQuantity:quantity,countedQuantity:quantity+2,notes:'Review count'},201);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity),quantity+2);
  });
  await check('stock reservations reserve and release without changing physical quantity',async()=>{
    const before=(await database.query('SELECT quantity,reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0];
    const reservation=(await request('/api/actions/stock-reserve',{warehouseId:warehouse.id,productId:product.id,quantity:3,reference:'Review order'},201)).data;
    assert.equal(Number((await database.query('SELECT reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].reserved_quantity),Number(before.reserved_quantity)+3);
    await request('/api/actions/stock-release',{id:reservation.id},201);
    const after=(await database.query('SELECT quantity,reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0];assert.equal(after.quantity,before.quantity);assert.equal(after.reserved_quantity,before.reserved_quantity);
  });
  await check('CSV product import reports per-row errors without incomplete products',async()=>{
    const csv='sku,name,unit_code,price,cost,tax_rate\nCSV-REVIEW,CSV product,pcs,10,5,0\nCSV-BAD,Bad product,pcs,10,-5,0\n';
    const result=(await request('/api/products/import',{branchId:main.id,csv},207)).data;assert.equal(result.results[0].success,true);assert.equal(result.results[1].success,false);
    assert.equal((await database.query("SELECT 1 FROM products WHERE sku='CSV-BAD'")).rowCount,0);
  });
  await check('barcode registry, label preparation and cashier bootstrap agree',async()=>{
    await request('/api/resources/barcodes',{product_id:product.id,unit_id:unit.id,code:'REVIEW-BARCODE',symbology:'CODE128',primary_barcode:true},201);
    const labels=(await request('/api/labels',{branchId:main.id,productId:product.id,count:2,format:'CODE128'},201)).data;assert.equal(labels.product.code,'REVIEW-BARCODE');assert.equal(labels.count,2);
    assert.ok((await request('/api/bootstrap')).data.products.find(row=>row.id===product.id).barcodes.includes('REVIEW-BARCODE'));
  });
  await check('restaurant settlement creates one sale without issuing stock twice',async()=>{
    const order=(await request('/api/restaurant/orders',{branchId:main.id,warehouseId:warehouse.id,orderType:'TAKEAWAY',items:[{productId:product.id,quantity:1}]},201)).data;
    for(const status of ['CONFIRMED','PREPARING','READY','COMPLETED'])await request(`/api/restaurant/orders/${order.id}/status`,{status});
    const total=Number((await database.query('SELECT total FROM restaurant_orders WHERE id=$1',[order.id])).rows[0].total);
    const stock=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
    const body={payments:[{method:'CARD',amount:total}]};
    const first=(await request(`/api/restaurant/orders/${order.id}/settle`,body,201)).data;
    const retry=(await request(`/api/restaurant/orders/${order.id}/settle`,body,201)).data;
    assert.equal(retry.id,first.id);assert.equal((await database.query('SELECT COUNT(*)::int AS count FROM sales WHERE restaurant_order_id=$1',[order.id])).rows[0].count,1);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity),stock);
  });
  await check('restaurant modifiers price tickets and consume their saved ingredient',async()=>{
    const modifier=(await request('/api/resources/restaurant-modifiers',{product_id:product.id,name:'Review extra',price_delta:5,ingredient_product_id:createdProduct.id,ingredient_unit_id:unit.id,ingredient_quantity:1,active:true},201)).data;
    const before=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,createdProduct.id])).rows[0].quantity);
    const order=(await request('/api/restaurant/orders',{branchId:main.id,warehouseId:warehouse.id,orderType:'TAKEAWAY',items:[{productId:product.id,quantity:1,modifierIds:[modifier.id]}]},201)).data;
    const ticket=(await database.query('SELECT i.unit_price,i.recipe_snapshot,i.snapshot_version FROM restaurant_order_items i WHERE i.restaurant_order_id=$1 LIMIT 1',[order.id])).rows[0];
    const basePrice=Number((await database.query('SELECT price FROM product_prices WHERE product_id=$1 AND unit_id=$2 AND (branch_id=$3 OR branch_id IS NULL) ORDER BY (branch_id IS NOT NULL) DESC,effective_from DESC LIMIT 1',[product.id,unit.id,main.id])).rows[0].price);
    assert.ok(ticket.recipe_snapshot.some(item=>item.productId===createdProduct.id));assert.equal(ticket.snapshot_version,1);
    assert.equal(Number(ticket.unit_price),basePrice+5);
    for(const status of ['CONFIRMED','PREPARING','READY','COMPLETED'])await request(`/api/restaurant/orders/${order.id}/status`,{status});
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,createdProduct.id])).rows[0].quantity),before-1);
  });
  await check('credit-sale returns credit unpaid balance and refund only the remainder',async()=>{
    const customer=(await request('/api/resources/customers',{code:'REVIEW-CREDIT',name:'Review credit customer',credit_limit:10000,active:true,marketing_opt_in:false},201)).data;
    const saleResult=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,customerId:customer.id,items:[{productId:product.id,unitId:unit.id,quantity:1}],payments:[{method:'CARD',amount:14},{method:'CREDIT',amount:100}]},201)).data;
    const item=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[saleResult.id])).rows[0];
    const invoice=(await database.query('SELECT id FROM customer_invoices WHERE sale_id=$1',[saleResult.id])).rows[0];
    await request('/api/actions/customer-payment',{id:invoice.id,amount:30,method:'BANK'},201);
    const returned=(await request('/api/returns',{saleId:saleResult.id,items:[{saleItemId:item.id,quantity:1}],refundMethod:'CARD'},201)).data;
    assert.equal(returned.creditTotal,70);assert.equal(returned.refundTotal,44);
    const saved=(await database.query('SELECT paid_total,credit_total,status FROM customer_invoices WHERE id=$1',[invoice.id])).rows[0];
    assert.equal(Number(saved.paid_total),30);assert.equal(Number(saved.credit_total),70);assert.equal(saved.status,'PAID');
  });
  await check('gift cards are funded, charged on sale and restored on return',async()=>{
    const issued=(await request('/api/actions/gift-issue',{branchId:main.id,value:500,method:'CARD'},201)).data;
    assert.ok(issued.giftCode);
    const sold=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,items:[{productId:product.id,unitId:unit.id,quantity:1}],payments:[{method:'GIFT',amount:114,reference:issued.giftCode}]},201)).data;
    const item=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[sold.id])).rows[0];
    const receipt=(await request('/api/sales/'+sold.id)).data;
    assert.equal(receipt.total,114);assert.ok(receipt.paymentRef.includes('••••'));assert.equal(JSON.stringify(receipt).includes(issued.giftCode),false);
    const originalName=receipt.items[0].name;await database.query('UPDATE products SET name=$2 WHERE id=$1',[product.id,'Renamed after receipt']);
    assert.equal((await request('/api/sales/'+sold.id)).data.items[0].name,originalName);await database.query('UPDATE products SET name=$2 WHERE id=$1',[product.id,originalName]);
    assert.equal(Number((await database.query('SELECT balance FROM gift_cards WHERE id=$1',[issued.id])).rows[0].balance),386);
    await request('/api/returns',{saleId:sold.id,items:[{saleItemId:item.id,quantity:1}],refundMethod:'GIFT'},201);
    assert.equal(Number((await database.query('SELECT balance FROM gift_cards WHERE id=$1',[issued.id])).rows[0].balance),500);
    const movements=(await database.query('SELECT kind,amount,reference_id FROM gift_card_movements WHERE gift_card_id=$1 ORDER BY created_at',[issued.id])).rows;
    assert.deepEqual(movements.map(row=>row.kind),['ISSUE','SALE','RETURN'],JSON.stringify(movements));
  });
  await check('batch-tracked sales consume earliest expiry first and cannot exceed eligible stock',async()=>{
    const tracked=(await request('/api/products',{sku:'REVIEW-BATCH',name:'Review batch product',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:20,cost:10,taxRate:0},201)).data;
    await request('/api/actions/batch-enable',{productId:tracked.id},201);
    for(const [lotCode,expiresOn,quantity] of [['LOT-LATER','2099-01-01',5],['LOT-SOONER','2098-01-01',2]])await request('/api/actions/batch-receive',{warehouseId:warehouse.id,productId:tracked.id,lotCode,expiresOn,quantity,unitCost:10},201);
    const saleResult=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,items:[{productId:tracked.id,unitId:unit.id,quantity:3}],payments:[{method:'CARD',amount:60}]},201)).data;
    const item=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[saleResult.id])).rows[0];
    const allocations=(await database.query('SELECT b.lot_code,s.quantity FROM sale_item_batches s JOIN inventory_batches b ON b.id=s.batch_id WHERE s.sale_item_id=$1 ORDER BY b.expires_on',[item.id])).rows;
    assert.deepEqual(allocations.map(row=>[row.lot_code,Number(row.quantity)]),[['LOT-SOONER',2],['LOT-LATER',1]]);
    await request('/api/returns',{saleId:saleResult.id,items:[{saleItemId:item.id,quantity:1}],refundMethod:'CARD'},201);
    assert.equal(Number((await database.query('SELECT returned_quantity FROM sale_item_batches WHERE sale_item_id=$1 AND batch_id=(SELECT id FROM inventory_batches WHERE product_id=$2 AND lot_code=\'LOT-SOONER\')',[item.id,tracked.id])).rows[0].returned_quantity),1);
    await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,items:[{productId:tracked.id,unitId:unit.id,quantity:6}],payments:[{method:'CARD',amount:120}]},400);
  });
  await check('partial purchase receipts preserve batch identity and retries do not double stock',async()=>{
    const tracked=(await database.query("SELECT id FROM products WHERE sku='REVIEW-BATCH'")).rows[0];
    const order=(await request('/api/purchases/orders',{supplierId:supplier.id,branchId:main.id,warehouseId:warehouse.id,items:[{productId:tracked.id,unitId:unit.id,quantity:10,unitCost:10}]},201)).data;
    await request('/api/purchases/orders',{id:order.id,status:'PENDING_APPROVAL'},200,'PATCH');await request('/api/purchases/orders',{id:order.id,status:'APPROVED'},200,'PATCH');
    const body={requestKey:randomUUID(),supplierId:supplier.id,warehouseId:warehouse.id,purchaseOrderId:order.id,items:[{productId:tracked.id,unitId:unit.id,quantity:3,unitCost:10,lotCode:'PARTIAL-LOT',expiresOn:'2099-05-01'}]};
    const first=(await request('/api/purchases/receipts',body,201)).data;const retry=(await request('/api/purchases/receipts',body,201)).data;assert.equal(first.id,retry.id);
    assert.equal(Number((await database.query('SELECT received_quantity FROM purchase_order_items WHERE purchase_order_id=$1',[order.id])).rows[0].received_quantity),3);
    assert.equal(Number((await database.query("SELECT quantity FROM inventory_batches WHERE product_id=$1 AND lot_code='PARTIAL-LOT'",[tracked.id])).rows[0].quantity),3);
  });
  await check('supplier returns restore invoice credit and cap supplier refunds',async()=>{
    const received=(await database.query('SELECT i.id,r.supplier_id FROM goods_receipt_items i JOIN goods_receipts r ON r.id=i.goods_receipt_id WHERE i.product_id=$1 ORDER BY r.created_at DESC LIMIT 1',[product.id])).rows[0];
    const invoice=(await request('/api/actions/supplier-invoice',{branchId:main.id,supplierId:received.supplier_id,receiptId:(await database.query('SELECT goods_receipt_id FROM goods_receipt_items WHERE id=$1',[received.id])).rows[0].goods_receipt_id,number:'REVIEW-RETURN-INV',date:'2026-10-02',amount:180},201)).data;
    const applied=(await request('/api/actions/purchase-return',{receiptItemId:received.id,quantity:1,creditAmount:60,invoiceId:invoice.id,notes:'Review return'},201)).data;
    assert.equal(applied.appliedCredit,60);
    assert.equal(Number((await database.query('SELECT credit_total FROM supplier_invoices WHERE id=$1',[invoice.id])).rows[0].credit_total),60);
    const excess=(await request('/api/actions/purchase-return',{receiptItemId:received.id,quantity:1,creditAmount:50,notes:'Unapplied supplier credit'},201)).data;
    await request('/api/actions/supplier-credit-refund',{id:excess.creditNoteId,amount:20,method:'BANK'},201);
    const note=(await database.query('SELECT amount,applied_amount,refunded_amount FROM supplier_credit_notes WHERE id=$1',[excess.creditNoteId])).rows[0];
    assert.equal(Number(note.amount)-Number(note.applied_amount)-Number(note.refunded_amount),30);
  });
  await check('loyalty points reverse proportionally and reward value is reversed on refund',async()=>{
    const customer=(await database.query('SELECT id FROM customers WHERE active LIMIT 1')).rows[0];
    await request('/api/resources/loyalty-programs',{branch_id:main.id,name:'Review loyalty',points_per_currency:1,active:true},201);
    const reward=(await request('/api/resources/loyalty-rewards',{branch_id:main.id,name:'Review reward',points_cost:100,discount_amount:20,active:true},201)).data;
    const first=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,customerId:customer.id,items:[{productId:product.id,unitId:unit.id,quantity:2}],payments:[{method:'CARD',amount:228}]},201)).data;
    const firstItem=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[first.id])).rows[0];
    await request('/api/returns',{saleId:first.id,items:[{saleItemId:firstItem.id,quantity:1}],refundMethod:'CARD'},201);
    const balance=()=>database.query('SELECT balance FROM loyalty_accounts WHERE branch_id=$1 AND customer_id=$2',[main.id,customer.id]);
    assert.equal(Number((await balance()).rows[0].balance),100);
    const coupon=(await request('/api/actions/reward-redeem',{branchId:main.id,customerId:customer.id,rewardId:reward.id},201)).data;
    const discounted=(await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,customerId:customer.id,couponId:coupon.id,items:[{productId:product.id,unitId:unit.id,quantity:1}],payments:[{method:'CARD',amount:91.2}]},201)).data;
    const discountedItem=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[discounted.id])).rows[0];
    assert.equal((await database.query('SELECT status FROM reward_coupons WHERE id=$1',[coupon.id])).rows[0].status,'USED');
    await request('/api/returns',{saleId:discounted.id,items:[{saleItemId:discountedItem.id,quantity:1}],refundMethod:'CARD'},201);
    assert.equal(Number((await balance()).rows[0].balance),100);
    assert.equal((await database.query('SELECT status FROM reward_coupons WHERE id=$1',[coupon.id])).rows[0].status,'CANCELLED');
  });
  await check('bank reconciliation is reopened by a backdated ledger posting',async()=>{
    const bankAccount=(await request('/api/resources/accounts',{code:'REVIEW-BANK',name:'Review bank ledger',account_type:'ASSET',active:true},201)).data;
    const bank=(await request('/api/resources/banks',{name:'Review bank',account_number:'REVIEW-BANK-001',account_id:bankAccount.id,active:true},201)).data;
    await request('/api/actions/income',{branchId:main.id,date:'2026-10-01',debitAccountId:bankAccount.id,creditAccountId:incomeAccount,amount:50,memo:'Bank opening'},201);
    const reconciliation=(await request('/api/actions/bank-reconcile',{branchId:main.id,bankId:bank.id,date:'2026-10-10',statementBalance:50},201)).data;
    assert.equal(reconciliation.status,'COMPLETED');assert.equal(reconciliation.difference,0);
    await request('/api/actions/expense',{branchId:main.id,date:'2026-10-09',debitAccountId:expenseAccount,creditAccountId:bankAccount.id,amount:10,memo:'Backdated bank fee'},201);
    const saved=(await database.query('SELECT status,invalidated_at FROM bank_reconciliations WHERE id=$1',[reconciliation.id])).rows[0];
    assert.equal(saved.status,'DRAFT');assert.ok(saved.invalidated_at);
  });
  await check('marketing campaigns queue only opted-in customers',async()=>{
    const opted=(await request('/api/resources/customers',{code:'REVIEW-OPT-IN',name:'Opted-in customer',email:'opted@example.test',credit_limit:0,active:true,marketing_opt_in:true},201)).data;
    await request('/api/resources/customers',{code:'REVIEW-OPT-OUT',name:'Opted-out customer',email:'not-opted@example.test',credit_limit:0,active:true,marketing_opt_in:false},201);
    const campaign=(await request('/api/resources/campaigns',{branch_id:main.id,name:'Review campaign',subject:'Review',body:'Hello {{name}}',group_code:''},201)).data;
    await request('/api/actions/campaign-queue',{id:campaign.id},201);
    const recipients=(await database.query('SELECT customer_id,email FROM campaign_messages WHERE campaign_id=$1',[campaign.id])).rows;
    assert.equal(recipients.length,1);assert.equal(recipients[0].customer_id,opted.id);assert.equal(recipients[0].email,'opted@example.test');
  });
  await check('every posted journal balances and shift cash movements reconcile to the ledger',async()=>{
    const ledgerCash=async()=>Number((await database.query("SELECT COALESCE(SUM(l.debit-l.credit),0) AS balance FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_entry_id JOIN accounts a ON a.id=l.account_id WHERE j.status='POSTED' AND j.branch_id=$1 AND a.code='SYS-CASH'",[main.id])).rows[0].balance);
    const before=Number((await database.query('SELECT expected_cash FROM shifts WHERE id=$1',[shift.id])).rows[0].expected_cash);assert.equal(await ledgerCash(),before);
    const body={requestKey:randomUUID(),action:'cash',shiftId:shift.id,movementType:'DEPOSIT',amount:25.5,notes:'Review vault transfer'};
    const first=(await request('/api/shifts',body,201)).data;const retry=(await request('/api/shifts',body,201)).data;assert.equal(first.id,retry.id);assert.equal(await ledgerCash(),before+25.5);
    await request('/api/shifts',{action:'close',shiftId:shift.id,actualCash:before+23},200);assert.equal(await ledgerCash(),0);
    const unbalanced=(await database.query("SELECT j.id FROM journal_entries j LEFT JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING COUNT(l.id)<2 OR SUM(l.debit)<>SUM(l.credit)")).rows;assert.equal(unbalanced.length,0);
  });
  await check('PostgreSQL backup exports a real archive from the isolated database',async()=>{
    const response=await fetch(base+'/api/admin/backup',{method:'POST',headers:{Origin:base,Cookie:cookie,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(60000)});
    assert.equal(response.status,200);const rawBytes=Buffer.from(await response.arrayBuffer());
    assert.equal(rawBytes.subarray(0,5).toString(),'ZENC1');
    const decipher=createDecipheriv('aes-256-gcm',createHash('sha256').update(backupEncryptionKey).digest(),rawBytes.subarray(5,17));
    decipher.setAuthTag(rawBytes.subarray(17,33));
    const bytes=Buffer.concat([decipher.update(rawBytes.subarray(33)),decipher.final()]);
    assert.equal(bytes.subarray(0,5).toString(),'PGDMP');assert.ok(bytes.length>1000);
    const restoreName=testName+'_restore';const restoreUrl=new URL(sourceUrl);restoreUrl.pathname='/'+restoreName;
    await adminPool.query(`CREATE DATABASE "${restoreName}"`);
    const restored=new pg.Pool({connectionString:restoreUrl.toString()});
    try{
      let restoreBinary=process.env.PG_RESTORE_PATH;
      if(!restoreBinary&&process.env.PG_DUMP_PATH)restoreBinary=join(dirname(process.env.PG_DUMP_PATH),process.platform==='win32'?'pg_restore.exe':'pg_restore');
      if(!restoreBinary&&process.platform==='win32'){
        const root=join(process.env.ProgramFiles||'C:/Program Files','PostgreSQL');const versions=(await readdir(root)).filter(value=>/^\d+$/.test(value)).sort((a,b)=>Number(b)-Number(a));restoreBinary=join(root,versions[0],'bin','pg_restore.exe');
      }
      const child=spawn(restoreBinary||'pg_restore',['--no-owner','--no-acl','--host',sourceUrl.hostname,'--port',sourceUrl.port||'5432','--username',decodeURIComponent(sourceUrl.username),'--dbname',restoreName],{windowsHide:true,env:{...process.env,PGPASSWORD:decodeURIComponent(sourceUrl.password)},stdio:['pipe','ignore','pipe']});
      let stderr='';child.stderr.on('data',value=>{stderr+=value;});child.stdin.on('error',()=>{});child.stdin.end(bytes);
      const [code]=await once(child,'exit');assert.equal(code,0,'pg_restore failed: '+stderr.slice(-500));
      const originalCount=(await database.query('SELECT COUNT(*)::int AS count FROM sales')).rows[0].count;
      assert.equal((await restored.query('SELECT COUNT(*)::int AS count FROM sales')).rows[0].count,originalCount);
    }finally{await restored.end();await adminPool.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()',[restoreName]);await adminPool.query(`DROP DATABASE "${restoreName}"`);}
  });
  await check('meat cartons preserve product-specific stock, cost and lot quantities through sales and returns', async () => {
    const kg = boot.units.find(value => value.code === 'kg');
    const carton = boot.units.find(value => value.code === 'carton');
    const baseProduct = { name: 'Chilled beef cartons', inventoryUnitId: kg.id, salesUnitId: carton.id, purchaseUnitId: carton.id, branchId: main.id, price: 3000, cost: 2000, taxRate: 0, weighted: false, trackBatches: true, meatType: 'Beef', cutName: 'Cubes', originCountry: 'Egypt', storageCondition: 'CHILLED', storageTempMin: 0, storageTempMax: 4, shelfLifeDays: 7, expiryAlertDays: 2, preferredSupplierId: supplier.id };
    for (const factor of [10, 5]) {
      const input = { ...baseProduct, sku: `MEAT-CARTON-${factor}`, barcode: `MEAT-BC-${factor}`, salesFactor: factor, purchaseFactor: factor };
      const meat = (await request('/api/products', input, 201)).data;
      await request('/api/purchases/receipts', { supplierId: supplier.id, warehouseId: warehouse.id, items: [{ productId: meat.id, unitId: carton.id, quantity: 2, unitCost: 2000, lotCode: `CARTON-${factor}`, expiresOn: '2099-01-01' }] }, 201);
      const balance = async () => (await database.query('SELECT quantity,average_cost FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [meat.id, warehouse.id])).rows[0];
      assert.equal(Number((await balance()).quantity), 2 * factor);
      assert.equal(Number((await balance()).average_cost), 2000 / factor);
      const sold = (await request('/api/sales', { branchId: main.id, warehouseId: warehouse.id, items: [{ productId: meat.id, unitId: carton.id, quantity: 1 }], payments: [{ method: 'CARD', amount: 3000 }] }, 201)).data;
      assert.equal(Number((await balance()).quantity), factor);
      const item = (await database.query('SELECT id,unit_cost FROM sale_items WHERE sale_id=$1', [sold.id])).rows[0];
      assert.equal(Number(item.unit_cost), 2000);
      const returned = (await request('/api/returns', { saleId: sold.id, items: [{ saleItemId: item.id, quantity: 1 }], refundMethod: 'CARD' }, 201)).data;
      assert.equal(returned.refundTotal, 3000);
      assert.equal(Number((await balance()).quantity), 2 * factor);
      assert.equal(Number((await database.query('SELECT quantity FROM inventory_batches WHERE product_id=$1', [meat.id])).rows[0].quantity), 2 * factor);
      await request('/api/products', { ...input, id: meat.id, salesFactor: factor + 1, purchaseFactor: factor + 1 }, 400, 'PATCH');
      const saved = (await request('/api/products?branchId=' + main.id)).data.products.find(value => value.id === meat.id);
      assert.equal(saved.meatType, 'Beef'); assert.equal(saved.barcode, input.barcode);
      assert.equal(Number(saved.salesFactor), factor); assert.equal(saved.trackBatches, true);
      assert.equal(saved.preferredSupplierId, supplier.id); assert.equal(Number(saved.storageTempMax), 4);
    }
  });
  await check('actual-weight meat supports fractional kg and rejects incompatible units and storage limits', async () => {
    const kg = boot.units.find(value => value.code === 'kg');
    const g = boot.units.find(value => value.code === 'g');
    const carton = boot.units.find(value => value.code === 'carton');
    const input = { sku: 'MEAT-WEIGHT', name: 'Fresh beef by weight', inventoryUnitId: kg.id, salesUnitId: kg.id, purchaseUnitId: carton.id, purchaseFactor: 10, branchId: main.id, price: 400, cost: 200, taxRate: 0, weighted: true, trackBatches: true };
    const meat = (await request('/api/products', input, 201)).data;
    await request('/api/purchases/receipts', { supplierId: supplier.id, warehouseId: warehouse.id, items: [{ productId: meat.id, unitId: kg.id, quantity: 12.75, unitCost: 200, lotCode: 'ACTUAL-WEIGHT', expiresOn: '2099-01-01' }] }, 201);
    const sold = (await request('/api/sales', { branchId: main.id, warehouseId: warehouse.id, items: [{ productId: meat.id, unitId: kg.id, quantity: 1.25 }], payments: [{ method: 'CARD', amount: 500 }] }, 201)).data;
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1', [meat.id])).rows[0].quantity), 11.5);
    const item = (await database.query('SELECT id FROM sale_items WHERE sale_id=$1', [sold.id])).rows[0];
    await request('/api/returns', { saleId: sold.id, items: [{ saleItemId: item.id, quantity: 0.25 }], refundMethod: 'CARD' }, 201);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE product_id=$1', [meat.id])).rows[0].quantity), 11.75);
    await request('/api/products', { ...input, sku: 'BAD-WEIGHT-UNIT', salesUnitId: carton.id, salesFactor: 10 }, 400);
    await request('/api/products', { ...input, sku: 'BAD-WEIGHT-FACTOR', salesUnitId: g.id, salesFactor: 2 }, 400);
    await request('/api/products', { ...input, sku: 'BAD-TEMPERATURE', storageTempMin: 4, storageTempMax: 0 }, 400);
    await request('/api/products', { ...input, sku: 'BAD-BATCH-TRACKING', trackInventory: false }, 400);
  });
  await check('shared administrator roles can be edited without changing other users and the final admin is protected', async () => {
    await request('/api/users/' + boot.actor.id, { permissions: ['dashboard.view'] }, 400, 'PATCH');
    const second = (await request('/api/users', { username: 'second_admin', displayName: 'Second administrator', password: randomBytes(24).toString('hex'), permissions: ['system.admin'] }, 201)).data;
    const originalRoles = (await database.query('SELECT role_id FROM user_roles WHERE user_id=$1', [boot.actor.id])).rows;
    await database.query('DELETE FROM user_roles WHERE user_id=$1', [second.id]);
    for (const role of originalRoles) await database.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)', [second.id, role.role_id]);
    await request('/api/users/' + second.id, { permissions: ['dashboard.view'] }, 200, 'PATCH');
    const effective = async id => (await database.query('SELECT DISTINCT p.code FROM permissions p JOIN role_permissions rp ON rp.permission_id=p.id JOIN user_roles ur ON ur.role_id=rp.role_id WHERE ur.user_id=$1', [id])).rows.map(row => row.code);
    assert.deepEqual(await effective(second.id), ['dashboard.view']);
    assert.ok((await effective(boot.actor.id)).includes('system.admin'));
    await request('/api/users/' + boot.actor.id, { permissions: ['dashboard.view'] }, 400, 'PATCH');
  });
  await check('administrator can change their own password and sign in again', async () => {
    const nextPassword = randomBytes(128).toString('hex');
    await request('/api/users/' + boot.actor.id, { password: nextPassword }, 200, 'PATCH');
    await request('/api/me', undefined, 401);
    const login = await request('/api/auth/login', { username: 'admin', password: nextPassword });
    cookie = `${login.response.headers.get('set-cookie').split(';')[0]}; ${backendCookie}`;
    assert.equal((await request('/api/me')).data.actor.id, boot.actor.id);
  });
  }
  if (!licenseOnly) await testOnline({request,check,database,boot,main,other,warehouse,otherWarehouse,unit});
  if (!process.argv.includes('--online-only') && !licenseOnly) {
    await testTransfers({request,check,database,boot,unit});
    await testCustomer({request,check,database,main,warehouse,unit});
    await testProducts({request,check,database,boot,main,warehouse,unit});
    await testAccount({request,check,database,main,adminCookie:cookie});
    await testShifts({ request, check, database, boot, main, other, warehouse, unit });
    await testCheckoutIntegrity({request,check,database,main,other,warehouse,unit});
  }
  }
  await check('all posted journals remain balanced after the completed workflows',async()=>{
    const unbalanced=(await database.query("SELECT j.id FROM journal_entries j LEFT JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING COUNT(l.id)<2 OR SUM(l.debit)<>SUM(l.credit)")).rows;
    assert.equal(unbalanced.length,0);
  });
  console.log(`${results.length} integration checks passed.`);
} catch (error) {
  results.push({ name: 'integration run', status: 'fail', error: error.message }); console.error(error.message); process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
  if (database) await database.end();
  if (created) { await adminPool.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [testName]); await adminPool.query(`DROP DATABASE "${testName}"`); console.log('Isolated test database removed.'); }
  await adminPool.end();
  await mkdir('review-results', { recursive: true });
  const qaFlag = process.argv.find(flag => /^--qa-(reconciliation|concurrency|lifecycle|integrity|scale)-only$/.test(flag));
  const report = qaFlag ? qaFlag.slice(2,-5) : process.argv.includes('--resource-scope-bindings-only') ? 'resource-scope-bindings-integration' : process.argv.includes('--device-api-boundaries-only') ? 'device-api-boundaries-integration' : googleAuthBindingsOnly ? 'google-auth-bindings-integration' : turboPermissionBindingsOnly ? 'turbo-permission-bindings-integration' : process.argv.includes('--posting-permission-bindings-only') ? 'posting-permission-bindings-integration' : process.argv.includes('--operations-permission-bindings-only') ? 'ops-permissions-integration' : process.argv.includes('--report-summaries-only') ? 'report-summaries-integration' : process.argv.includes('--resource-permission-bindings-only') ? 'resource-permission-bindings' : process.argv.includes('--permission-bindings-only') ? 'permission-bindings-integration' : process.argv.includes('--online-optin-edit-only') ? 'online-optin-edit-integration' : process.argv.includes('--resources-only') ? 'resources-integration' : process.argv.includes('--return-drafts-only') ? 'return-drafts-integration' : checkoutOnly ? 'checkout-integrity' : licenseOnly ? 'license-integration' : process.argv.includes('--reset-fixture-only') ? 'phone-shop-fixture' : apiRegressionsOnly ? 'api-regressions-integration' : process.argv.includes('--inventory-only') ? 'inventory-integration' : process.argv.includes('--operations-only') ? 'operations-integration' : process.argv.includes('--commerce-only') ? 'commerce-integration' : process.argv.includes('--products-account-only') ? 'products-account-integration' : process.argv.includes('--customer-only') ? 'customer-integration' : process.argv.includes('--support-only') ? 'support-integration' : process.argv.includes('--transfers-only') ? 'transfer-integration' : process.argv.includes('--shifts-only') ? 'shift-integration' : 'integration';
  await writeFile(`review-results/${report}.json`, JSON.stringify({ at: new Date().toISOString(), databaseIsolated: true, results }, null, 2));
}
