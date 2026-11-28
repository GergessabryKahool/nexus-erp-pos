import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import pg from 'pg';

process.loadEnvFile('.env.local');
const sourceUrl = new URL(process.env.DATABASE_URL || '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(sourceUrl.hostname)) throw new Error('Bootstrap integration test requires local PostgreSQL and will not modify a remote database.');

const suffix = `${Date.now()}_${randomBytes(4).toString('hex')}`;
const databaseName = `gpos_bootstrap_${suffix}`;
const roleName = `gpos_app_${suffix}`;
const migrationRoleName = `gpos_migrator_${suffix}`;
const rolePassword = randomBytes(24).toString('base64url');
const migrationRolePassword = randomBytes(24).toString('base64url');
const bootstrapPassword = randomBytes(24).toString('base64url');
const licensePublicKey = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
const testUrl = new URL(sourceUrl); testUrl.username = roleName; testUrl.password = rolePassword; testUrl.pathname = `/${databaseName}`;
const migrationUrl = new URL(sourceUrl); migrationUrl.username = migrationRoleName; migrationUrl.password = migrationRolePassword; migrationUrl.pathname = `/${databaseName}`;
const adminPool = new pg.Pool({ connectionString: sourceUrl.toString(), connectionTimeoutMillis: 5000 });
let appRoleCreated = false;
let migrationRoleCreated = false;
let databaseCreated = false;
let testPool; let migrationPool;
const auditPreflight = process.argv.includes('--preflight-audit');
const auditPhase = process.argv.includes('--before-fix') ? 'before' : 'after';
const auditResults = [];

async function run(script, env, shouldPass = true) {
  const child = spawn(process.execPath, script, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const [code] = await once(child, 'exit');
  if (shouldPass && code !== 0) throw new Error(`${script.at(-1)} failed: ${output.slice(-1200)}`);
  if (shouldPass === false && code === 0) throw new Error(`${script.at(-1)} unexpectedly succeeded.`);
  return shouldPass === null ? { code, output } : output;
}

try {
  await adminPool.query(`CREATE ROLE "${migrationRoleName}" LOGIN PASSWORD '${migrationRolePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  migrationRoleCreated = true;
  await adminPool.query(`CREATE ROLE "${roleName}" LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  appRoleCreated = true;
  await adminPool.query(`CREATE DATABASE "${databaseName}" OWNER "${migrationRoleName}"`);
  databaseCreated = true;
  const env = {
    ...process.env,
    DATABASE_URL: testUrl.toString(),
    MIGRATION_DATABASE_URL: migrationUrl.toString(),
    NODE_ENV: 'production',
    SESSION_SECRET: randomBytes(48).toString('base64url'),
    LICENSE_ENFORCEMENT: 'required',
    LICENSE_PUBLIC_KEY_PEM: licensePublicKey.toString(),
    LICENSE_PUBLIC_KEY_PATH: '',
    LICENSE_INSTANCE_SECRET: randomBytes(48).toString('base64url'),
    LICENSE_INSTANCE_SECRET_PATH: '',
    BOOTSTRAP_ADMIN_USERNAME: 'deployment_owner',
    BOOTSTRAP_ADMIN_EMAIL: 'owner@acme.com',
    BOOTSTRAP_ADMIN_NAME: 'Isolated Bootstrap Owner',
    BOOTSTRAP_ADMIN_PASSWORD: bootstrapPassword,
    BOOTSTRAP_BRANCH_CODE: 'MAHATTA',
    BOOTSTRAP_WAREHOUSE_CODE: 'DEPLOY',
    BOOTSTRAP_WAREHOUSE_NAME: 'Deployment Test Warehouse',
    BOOTSTRAP_REGISTER_CODE: 'DEPLOY',
    BOOTSTRAP_REGISTER_NAME: 'Deployment Test Register'
  };
  await run(['scripts/migrate.mjs'], env);
  migrationPool = new pg.Pool({ connectionString: migrationUrl.toString() });
  await migrationPool.query(`GRANT USAGE ON SCHEMA public TO "${roleName}"`);
  await migrationPool.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO "${roleName}"`);
  await migrationPool.query(`GRANT USAGE,SELECT,UPDATE ON ALL SEQUENCES IN SCHEMA public TO "${roleName}"`);
  await migrationPool.query(`ALTER DEFAULT PRIVILEGES FOR ROLE "${migrationRoleName}" IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO "${roleName}"`);
  await migrationPool.query(`ALTER DEFAULT PRIVILEGES FOR ROLE "${migrationRoleName}" IN SCHEMA public GRANT USAGE,SELECT,UPDATE ON SEQUENCES TO "${roleName}"`);
  await migrationPool.query(`ALTER DEFAULT PRIVILEGES FOR ROLE "${migrationRoleName}" IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO "${roleName}"`);
  await run(['--import', 'tsx', 'scripts/bootstrap-production.mjs'], env);

  testPool = new pg.Pool({ connectionString: testUrl.toString() });
  const checks = (await testPool.query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM products) AS products,
      (SELECT count(*)::int FROM customers) AS customers,
      (SELECT count(*)::int FROM suppliers) AS suppliers,
      (SELECT count(*)::int FROM sales) AS sales,
      (SELECT count(*)::int FROM units WHERE active) AS units,
      (SELECT count(*)::int FROM warehouses WHERE code='DEPLOY') AS warehouses,
      (SELECT count(*)::int FROM cash_registers WHERE code='DEPLOY') AS registers,
      (SELECT count(*)::int FROM permissions) =
        (SELECT count(DISTINCT rp.permission_id)::int FROM role_permissions rp JOIN roles r ON r.id=rp.role_id WHERE r.code='SYSTEM_ADMIN') AS complete_admin_permissions
  `)).rows[0];
  assert.equal(checks.users, 1);
  assert.equal(checks.products + checks.customers + checks.suppliers + checks.sales, 0);
  assert.ok(checks.units >= 11);
  assert.equal(checks.warehouses, 1);
  assert.equal(checks.registers, 1);
  assert.equal(checks.complete_admin_permissions, true);
  const passwordHash = (await testPool.query("SELECT password_hash FROM users WHERE username='deployment_owner'")).rows[0].password_hash;
  assert.ok(passwordHash.startsWith('scrypt$'));

  await run(['--import', 'tsx', 'scripts/bootstrap-production.mjs'], env, false);
  assert.equal((await testPool.query("SELECT password_hash FROM users WHERE username='deployment_owner'")).rows[0].password_hash, passwordHash);
  const preflightEnv = {
    ...env,
    SEED_ADMIN_PASSWORD: '',
    BOOTSTRAP_ADMIN_USERNAME: '',
    BOOTSTRAP_ADMIN_EMAIL: '',
    BOOTSTRAP_ADMIN_PASSWORD: '',
    APP_BASE_URL: 'https://pos.acme.com',
    TRUSTED_PROXY_HOPS: '1',
    EDGE_RATE_LIMIT_CONFIGURED: 'true',
    BACKUP_ENCRYPTION_KEY: randomBytes(48).toString('base64url'),
    RESEND_API_KEY: 'synthetic-test-provider-key',
    PASSWORD_RESET_FROM: 'Nexus ERP POS <noreply@acme.com>',
    REQUIRE_CUSTOMER_MESSAGING: 'false',
    CUSTOMER_MESSAGE_ENDPOINT: '',
    CUSTOMER_MESSAGE_TOKEN: '',
    CUSTOMER_MESSAGE_CHANNEL: '',
    REQUIRE_TURBO_SYNC: 'false',
    TURBO_API_KEY: '',
    TURBO_CLIENT_CODE: ''
  };
  const preflightOutput = await run(['scripts/preflight-production.mjs'], preflightEnv);
  assert.match(preflightOutput, /Production preflight passed/);
  if (auditPreflight) {
    const check = async (name, expectedPass, expectedMessage, overrides = {}) => {
      const result = await run(['scripts/preflight-production.mjs'], { ...preflightEnv, ...overrides }, null);
      const passed = (result.code === 0) === expectedPass && (!expectedMessage || expectedMessage.test(result.output));
      auditResults.push({ name, status: passed ? 'pass' : 'fail', expected: expectedPass ? 'accept' : 'reject', exitCode: result.code });
    };
    await check('healthy production fixture passes with separate runtime/migration roles', true, /Production preflight passed/);
    await check('exact shipped SESSION_SECRET placeholder is rejected', false, /Set SESSION_SECRET/, { SESSION_SECRET: 'REPLACE_WITH_A_UNIQUE_RANDOM_VALUE_AT_LEAST_32_CHARACTERS' });
    await check('exact shipped BACKUP_ENCRYPTION_KEY placeholder is rejected', false, /Set BACKUP_ENCRYPTION_KEY/, { BACKUP_ENCRYPTION_KEY: 'REPLACE_WITH_BACKUP_ENCRYPTION_KEY_MIN_32_CHARS' });
    await check('exact shipped Resend key placeholder is rejected', false, /Configure RESEND_API_KEY/, { RESEND_API_KEY: 'REPLACE_WITH_RESEND_API_KEY' });
    await check('shipped adapter token placeholder is rejected', false, /Customer OTP\/status messaging/, { REQUIRE_CUSTOMER_MESSAGING: 'true', CUSTOMER_MESSAGE_ENDPOINT: 'https://messages.acme.com/v1/messages', CUSTOMER_MESSAGE_CHANNEL: 'whatsapp', CUSTOMER_MESSAGE_TOKEN: 'REPLACE_WITH_PRIVATE_ADAPTER_TOKEN' });
    await check('reserved sample adapter endpoint is rejected', false, /Customer OTP\/status messaging/, { REQUIRE_CUSTOMER_MESSAGING: 'true', CUSTOMER_MESSAGE_ENDPOINT: 'https://YOUR-MESSAGING-ADAPTER.example.com/v1/messages', CUSTOMER_MESSAGE_CHANNEL: 'whatsapp', CUSTOMER_MESSAGE_TOKEN: randomBytes(32).toString('base64url') });
    try {
      await testPool.query("UPDATE users SET active=false WHERE username='deployment_owner'");
      await check('disabled sole administrator is rejected', false, /active.*administrator/i);
    } finally { await testPool.query("UPDATE users SET active=true WHERE username='deployment_owner'"); }
    try {
      await testPool.query("UPDATE users SET locked_until=now()+interval '15 minutes' WHERE username='deployment_owner'");
      await check('locked sole administrator is rejected', false, /active.*administrator/i);
    } finally { await testPool.query("UPDATE users SET locked_until=NULL WHERE username='deployment_owner'"); }
    try {
      await testPool.query("DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE code='SYSTEM_ADMIN') AND permission_id=(SELECT id FROM permissions WHERE code='system.admin')");
      await check('administrator role without actual wildcard permission is rejected', false, /active.*administrator/i);
    } finally { await testPool.query("INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.code='SYSTEM_ADMIN' AND p.code='system.admin' ON CONFLICT DO NOTHING"); }
    try {
      await testPool.query("UPDATE roles SET code='CUSTOM_DEPLOY_ADMIN' WHERE code='SYSTEM_ADMIN'");
      await check('active custom role with permanent system.admin is accepted', true, /Production preflight passed/);
    } finally { await testPool.query("UPDATE roles SET code='SYSTEM_ADMIN' WHERE code='CUSTOM_DEPLOY_ADMIN'"); }
    // Migration 015 creates working defaults in other branches. Isolate the
    // intended negative cases instead of mistaking a usable second branch for a bug.
    const activeWarehouses = (await testPool.query('SELECT id FROM warehouses WHERE active')).rows.map(row => row.id);
    const activeRegisters = (await testPool.query('SELECT id FROM cash_registers WHERE active')).rows.map(row => row.id);
    try {
      await testPool.query("UPDATE warehouses SET active=(code='DEPLOY')");
      await testPool.query("UPDATE cash_registers SET active=(code='DEPLOY')");
      try {
        await testPool.query("UPDATE branches SET active=false WHERE code='MAHATTA'");
        await check('warehouse and register on inactive branch cannot certify POS readiness', false, /active branch.*active warehouse.*cash register/i);
      } finally { await testPool.query("UPDATE branches SET active=true WHERE code='MAHATTA'"); }
      try {
        await testPool.query("UPDATE cash_registers SET branch_id=(SELECT id FROM branches WHERE code='GAMAL') WHERE code='DEPLOY'");
        await check('warehouse and register on different branches cannot certify POS readiness', false, /active branch.*active warehouse.*cash register/i);
      } finally { await testPool.query("UPDATE cash_registers SET branch_id=(SELECT id FROM branches WHERE code='MAHATTA') WHERE code='DEPLOY'"); }
    } finally {
      await testPool.query('UPDATE warehouses SET active=(id=ANY($1::uuid[]))', [activeWarehouses]);
      await testPool.query('UPDATE cash_registers SET active=(id=ANY($1::uuid[]))', [activeRegisters]);
    }
    await check('restored healthy fixture still passes', true, /Production preflight passed/);
    assert.equal(auditResults.filter(row => row.status === 'fail').length, 0, 'Production preflight regression(s) failed.');
  }
  console.log('Production bootstrap and preflight passed in a disposable local database with separate non-superuser runtime and migration roles; demo records were absent and repeated bootstrap preserved credentials.');
} finally {
  await testPool?.end();
  await migrationPool?.end();
  if (databaseCreated) {
    await adminPool.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]).catch(() => {});
    await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}"`).catch(() => {});
  }
  if (appRoleCreated) await adminPool.query(`DROP ROLE IF EXISTS "${roleName}"`).catch(() => {});
  if (migrationRoleCreated) await adminPool.query(`DROP ROLE IF EXISTS "${migrationRoleName}"`).catch(() => {});
  if (auditPreflight) {
    const remainingDatabases = Number((await adminPool.query('SELECT count(*)::int AS count FROM pg_database WHERE datname=$1', [databaseName])).rows[0].count);
    const remainingRoles = Number((await adminPool.query('SELECT count(*)::int AS count FROM pg_roles WHERE rolname=ANY($1::text[])', [[roleName, migrationRoleName]])).rows[0].count);
    const report = { at: new Date().toISOString(), phase: auditPhase, syntheticDataOnly: true, operationalDatabaseModified: false, results: auditResults, generatedDatabaseRemoved: remainingDatabases === 0, generatedRolesRemoved: remainingRoles === 0 };
    await mkdir('docs/audit/local-20261025', { recursive: true });
    await writeFile(`docs/audit/local-20261025/preflight-regressions-${auditPhase}.json`, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ phase: auditPhase, passed: auditResults.filter(row => row.status === 'pass').length, failed: auditResults.filter(row => row.status === 'fail').length, generatedDatabaseRemoved: report.generatedDatabaseRemoved, generatedRolesRemoved: report.generatedRolesRemoved }));
    if (remainingDatabases || remainingRoles) process.exitCode = 1;
  }
  await adminPool.end();
}
