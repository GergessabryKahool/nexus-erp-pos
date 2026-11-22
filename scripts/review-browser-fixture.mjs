// Local, disposable browser-review database. Type stop on stdin to clean up.
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { createServer } from 'node:net';
import { join } from 'node:path';
import pg from 'pg';

process.loadEnvFile('.env.local');
const source = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) throw new Error('Local PostgreSQL required.');
const name = `nexus_browser_${Date.now()}_${randomBytes(6).toString('hex')}`;
if (!/^nexus_browser_\d{13}_[a-f0-9]{12}$/.test(name)) throw new Error('Invalid fixture name.');
const maintenanceUrl = new URL(source); maintenanceUrl.pathname = '/postgres'; maintenanceUrl.search = ''; maintenanceUrl.hash = '';
const fixtureUrl = new URL(maintenanceUrl); fixtureUrl.pathname = '/' + name;
const maintenance = new pg.Pool({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 5000 });
const development = process.argv.includes('--dev');
const outputDirectory = development ? '.next-browser-review' : process.env.NEXT_OUTPUT_DIR || '.next';
const port = Number(process.env.BROWSER_AUDIT_PORT || 4338);
if (!Number.isInteger(port) || port<1024 || port>65535) throw new Error('Use a local browser fixture port from 1024 to 65535.');
const base=`http://127.0.0.1:${port}`;
const runId=process.env.AUDIT_RUN_ID||'full-20261024';
if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(runId)) throw new Error('Use a plain audit run name.');
const auditDirectory=`docs/audit/${runId}`;
let database, server, input, created = false, stopRequested = false, phase = 'port preflight';
let stop;
const stopped = new Promise(resolve => { stop = () => { stopRequested = true; resolve(); }; });
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
function ensureRunning() { if (stopRequested) throw new Error('Fixture stopped.'); }
const env = { ...process.env, DATABASE_URL: fixtureUrl.toString(), SESSION_SECRET: randomBytes(48).toString('hex'),
  NODE_ENV: development ? 'development' : 'production', NODE_OPTIONS: '', NEXT_OUTPUT_DIR: outputDirectory,
  SEED_ADMIN_PASSWORD: 'Browser-fixture-only-2026!', SEED_ADMIN_EMAIL: 'browser@example.test', LICENSE_ENFORCEMENT: 'off',
  APP_BASE_URL: '', RESEND_API_KEY: '', CUSTOMER_MESSAGE_ENDPOINT: '', CUSTOMER_MESSAGE_TOKEN: '',
  GEMINI_API_KEY: '', OPENAI_API_KEY: '', TURBO_API_KEY: '', TURBO_CLIENT_CODE: '', NEXT_TELEMETRY_DISABLED: '1',
  GOOGLE_CLIENT_ID: '', NEXT_PUBLIC_GOOGLE_CLIENT_ID: '', WALLET_WEBHOOK_SECRET: '', PASSWORD_RESET_FROM: '',
  LICENSE_PRIVATE_KEY_PEM: '', LICENSE_PRIVATE_KEY_PATH: '', MASTER_RECOVERY_KEY: '', AUTH_SECRET: '', MIGRATION_DATABASE_URL: '',
  LICENSE_PUBLIC_KEY_PEM: '', LICENSE_PUBLIC_KEY_PATH: '', LICENSE_INSTANCE_SECRET: '', LICENSE_INSTANCE_SECRET_PATH: '',
  TRUSTED_PROXY_HOPS: '', CUSTOMER_MESSAGE_CHANNEL: '', ENABLE_PUBLIC_REGISTRATION: 'true' };
// Opt-in provider-only transport for the positive customer browser journey.
// Real application APIs, OTP generation, authorization and SQL are unchanged.
if (process.argv.includes('--customer-messages')) Object.assign(env, {
  CUSTOMER_MESSAGE_ENDPOINT: 'https://customer-message.invalid/test',
  CUSTOMER_MESSAGE_TOKEN: 'synthetic-customer-provider-token', CUSTOMER_MESSAGE_CHANNEL: 'sms',
  TEST_CUSTOMER_MESSAGE_TRANSPORT: '1',
  CUSTOMER_TEST_TRANSPORT_LOG: join(process.cwd(), 'docs/audit/phase-closure-20261025/customer-provider-transport.jsonl'),
  NODE_OPTIONS: `--import=${new URL('./test-customer-message-transport.mjs', import.meta.url).href}`
});
// Explicit browser-only carrier sandbox: never contact the live Turbo provider.
if (process.argv.includes('--turbo-controls')) Object.assign(env, {
  TEST_TURBO_BROWSER_TRANSPORT: '1',
  TURBO_BROWSER_TRANSPORT_LOG: join(process.cwd(), 'docs/audit/phase-closure-20261025/turbo-browser-provider.jsonl'),
  NODE_OPTIONS: `--import=${new URL('./test-turbo-browser-transport.mjs', import.meta.url).href}`
});
// A closed Resend transport is required for real campaign API/UI verification.
if (process.argv.includes('--campaign-controls')) Object.assign(env, {
  TEST_CAMPAIGN_BROWSER_TRANSPORT: '1', RESEND_API_KEY: 'synthetic-campaign-only-key',
  PASSWORD_RESET_FROM: 'fixture@example.test', APP_BASE_URL: base,
  CAMPAIGN_BROWSER_TRANSPORT_LOG: join(process.cwd(), 'docs/audit/phase-closure-20261025/campaign-provider.jsonl'),
  NODE_OPTIONS: `--import=${new URL('./test-campaign-browser-transport.mjs', import.meta.url).href}`
});
if (process.argv.includes('--auth-controls')) {
  const receiver = new URL(process.env.TEST_AUTH_BROWSER_RECEIVER || 'http://invalid/');
  if (receiver.protocol !== 'http:' || receiver.hostname !== '127.0.0.1' || !/^\d{4,5}$/.test(receiver.port)
    || !/^[a-f0-9]{64}$/.test(process.env.TEST_AUTH_BROWSER_RECEIVER_TOKEN || '')
    || !/^[a-f0-9]{96}$/.test(process.env.TEST_AUTH_BROWSER_MASTER_KEY || '')) throw new Error('Auth controls require a private loopback receiver and synthetic memory-only credentials.');
  Object.assign(env, { RESEND_API_KEY: 'synthetic-browser-recovery-key', PASSWORD_RESET_FROM: 'fixture@example.test',
    APP_BASE_URL: base, MASTER_RECOVERY_KEY: process.env.TEST_AUTH_BROWSER_MASTER_KEY,
    TEST_AUTH_BROWSER_TRANSPORT: '1', NODE_OPTIONS: `--import=${new URL('./test-auth-browser-transport.mjs', import.meta.url).href}` });
}
// Optional local license controls verification. Issuer credentials are generated
// only in this process and passed to its owned child; never written to metadata.
if (process.argv.includes('--license-controls')) {
  const keys = generateKeyPairSync('ed25519');
  Object.assign(env, { LICENSE_ENFORCEMENT: '',
    LICENSE_PUBLIC_KEY_PEM: keys.publicKey.export({type:'spki',format:'pem'}).toString(),
    LICENSE_PRIVATE_KEY_PEM: keys.privateKey.export({type:'pkcs8',format:'pem'}).toString(),
    LICENSE_INSTANCE_SECRET: randomBytes(48).toString('base64url') });
}
try {
  // Fail before creating a database if this port belongs to any other server.
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => probe.close(error => error ? reject(error) : resolve()));
  });
  ensureRunning();
  if (!development) { phase = 'production build check'; await readFile(join(outputDirectory, 'BUILD_ID'), 'utf8'); }
  phase = 'isolated database creation';
  await maintenance.query(`CREATE DATABASE "${name}"`); created = true;
  database = new pg.Pool({ connectionString: fixtureUrl.toString(), connectionTimeoutMillis: 5000 });
  if ((await database.query('SELECT current_database() AS name')).rows[0]?.name !== name) throw new Error('Fixture database identity mismatch.');
  await database.query('CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  phase = 'isolated migrations';
  for (const file of (await readdir('db/migrations')).filter(file => file.endsWith('.sql')).sort()) {
    ensureRunning();
    await database.query(await readFile('db/migrations/' + file, 'utf8'));
    await database.query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
  }
  ensureRunning();
  phase = 'isolated seed';
  const seed = spawn(process.execPath, ['scripts/seed.mjs'], { env, windowsHide: true, stdio: 'ignore' });
  if ((await once(seed, 'exit'))[0] !== 0) throw new Error('Fixture seed failed.');
  await database.query("UPDATE app_license_state SET device_enforcement='off' WHERE singleton=true");
  if (process.argv.includes('--license-controls')) await database.query("UPDATE app_license_state SET enforcement='off' WHERE singleton=true");
  if (process.argv.includes('--full-audit')) {
    const hash = (await database.query("SELECT password_hash FROM users WHERE username='admin'")).rows[0].password_hash;
    const branchId = (await database.query("SELECT id FROM branches WHERE code='MAIN'")).rows[0].id;
    const profiles = [
      {name:'qa_cashier',permissions:['dashboard.view','sales.view','sales.create','products.view','customers.view','cash.view','shifts.open','shifts.close']},
      {name:'qa_viewer',permissions:['dashboard.view','products.view','inventory.view','reports.view']},
      {name:'qa_inventory',permissions:['dashboard.view','products.view','inventory.view','inventory.receive','inventory.issue','inventory.count','inventory.adjust','purchases.view','purchases.receive','suppliers.view']},
      {name:'qa_accountant',permissions:['dashboard.view','reports.view','accounting.view','accounting.journal','accounting.reconcile','cash.view','sales.view','purchases.view','customers.view','suppliers.view']},
    ];
    for (const profile of profiles) {
      const user=(await database.query('INSERT INTO users(branch_id,username,display_name,password_hash) VALUES($1,$2,$2,$3) RETURNING id',[branchId,profile.name,hash])).rows[0];
      const role=(await database.query('INSERT INTO roles(code,name) VALUES($1,$1) RETURNING id',[`AUDIT_${profile.name}`])).rows[0];
      await database.query('INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE code=ANY($2::text[])',[role.id,profile.permissions]);
      await database.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)',[user.id,role.id]);
    }
    await mkdir(auditDirectory,{recursive:true});
    await writeFile(`${auditDirectory}/browser-fixture.json`,JSON.stringify({database:name,base,syntheticDataOnly:true,accounts:profiles.map(profile=>profile.name)},null,2));
  }
  const branch = (await database.query('SELECT id FROM branches ORDER BY created_at LIMIT 1')).rows[0];
  const table = (await database.query("INSERT INTO restaurant_tables(branch_id,code,name,seats,status) VALUES($1,'QA-TABLE','طاولة اختبار المراجعة',4,'OCCUPIED') RETURNING id", [branch.id])).rows[0];
  await database.query("INSERT INTO restaurant_orders(order_number,branch_id,table_id,order_type,status,created_at) VALUES('QA-OLD-OPEN',$1,$2,'DINE_IN','NEW',now()-interval '2 days')", [branch.id, table.id]);
  await database.query("INSERT INTO restaurant_orders(order_number,branch_id,table_id,order_type,status,total) SELECT 'QA-CLOSED-'||n,$1,$2,'DINE_IN','COMPLETED',10 FROM generate_series(1,101)n", [branch.id, table.id]);
  ensureRunning();
  phase = 'owned server readiness';
  let childReady = false, childError = false, output = '';
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', development ? 'dev' : 'start', '-p', String(port), '-H', '127.0.0.1'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.once('error', () => { childError = true; });
  const observeOutput = chunk => { output = (output + chunk).slice(-8192); if (output.includes('Ready in')) childReady = true; };
  server.stdout.on('data', observeOutput); server.stderr.on('data', observeOutput);
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    ensureRunning();
    if (childError || server.exitCode !== null || server.signalCode !== null) throw new Error('Fixture server failed.');
    // A health response is trusted only after this specific child reports that
    // it bound its listener, never merely because something answers on 4338.
    if (childReady) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
        if (response.ok && server.exitCode === null && server.signalCode === null) { ready = true; break; }
      } catch {}
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('Fixture readiness timed out.');
  console.log(`READY ${base}/login — synthetic admin / Browser-fixture-only-2026!`);
  console.log('Type stop to remove this isolated fixture.');
  input = createInterface({ input: process.stdin });
  await Promise.race([stopped, new Promise(resolve => { input.on('line', line => { if (line.trim() === 'stop') resolve(); }); input.on('close', resolve); })]);
  input.close();
} catch (error) { if (!stopRequested) { console.error('Browser fixture failed:', phase, error.code || error.name); process.exitCode = 1; } }
finally {
  input?.close();
  if (server && server.exitCode === null && server.signalCode === null && server.pid) {
    const exited = once(server, 'exit'); server.kill();
    let timer;
    try { await Promise.race([exited, new Promise(resolve => { timer = setTimeout(resolve, 10_000); })]); }
    finally { clearTimeout(timer); }
    if (server.exitCode === null && server.signalCode === null) { server.kill('SIGKILL'); await exited; }
  }
  await database?.end();
  if (created) await maintenance.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await maintenance.end();
  process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
  console.log('Browser fixture cleaned up.');
}
