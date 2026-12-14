import { access, readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPublicKey } from 'node:crypto';
import pg from 'pg';
import { isPlaceholder, parseProductionOrigin, isValidCustomerMessageEndpoint } from './production-validation.mjs';

const errors = [];
const warnings = [];
const pass = message => console.log(`PASS  ${message}`);
const fail = message => errors.push(message);
const warn = message => warnings.push(message);

if (process.env.NODE_ENV !== 'production') fail('NODE_ENV must be set to production.');
if (!/^[1-9]\d*$/.test(process.env.TRUSTED_PROXY_HOPS || '') || Number(process.env.TRUSTED_PROXY_HOPS) > 10) {
  fail('Set TRUSTED_PROXY_HOPS to the exact number of trusted reverse-proxy hops (1–10); the proxy must overwrite or safely append X-Forwarded-For.');
} else pass('Trusted proxy depth is configured; confirm it matches the actual ingress chain.');
if (process.env.EDGE_RATE_LIMIT_CONFIGURED !== 'true') {
  fail('Enable shared edge/WAF rate limits and set EDGE_RATE_LIMIT_CONFIGURED=true; the application-local limiter is per process.');
} else pass('Shared edge rate limiting is declared for multi-instance deployments.');
const baseValue = process.env.APP_BASE_URL;
let baseUrl;
try {
  baseUrl = parseProductionOrigin(baseValue);
  pass('APP_BASE_URL is an HTTPS origin.');
} catch {
  fail('APP_BASE_URL must be a valid HTTPS origin.');
}

const sessionSecret = process.env.SESSION_SECRET || process.env.AUTH_SECRET;
if (isPlaceholder(sessionSecret) || sessionSecret.length < 32) fail('Set SESSION_SECRET (or AUTH_SECRET) to a unique random value of at least 32 characters.');
else pass('Session signing secret meets the minimum length and is not a sample value.');

const backupEncryptionKey = process.env.BACKUP_ENCRYPTION_KEY?.trim() || '';
if (isPlaceholder(backupEncryptionKey) || backupEncryptionKey.length < 32) {
  fail('Set BACKUP_ENCRYPTION_KEY to a unique random value of at least 32 characters for encrypted backups.');
} else pass('Backup encryption key meets the minimum length and is not a sample value.');

if (process.env.LICENSE_ENFORCEMENT !== 'required') fail('Set LICENSE_ENFORCEMENT=required for production activation enforcement.');
else pass('Production license enforcement is required.');
let licensePublicKey = process.env.LICENSE_PUBLIC_KEY_PEM?.replaceAll('\\n', '\n');
try { if (process.env.LICENSE_PUBLIC_KEY_PATH) licensePublicKey = await readFile(process.env.LICENSE_PUBLIC_KEY_PATH, 'utf8'); } catch { fail('LICENSE_PUBLIC_KEY_PATH cannot be read.'); }
try {
  const key = licensePublicKey ? createPublicKey(licensePublicKey) : null;
  if (!key || key.asymmetricKeyType !== 'ed25519') fail('Configure a readable Ed25519 LICENSE_PUBLIC_KEY_PATH or LICENSE_PUBLIC_KEY_PEM.');
  else pass('An Ed25519 public activation key is configured; no private signing key is required on the app server.');
} catch { fail('Configure a valid Ed25519 public activation key.'); }
let licenseInstanceSecret = process.env.LICENSE_INSTANCE_SECRET || '';
try { if (process.env.LICENSE_INSTANCE_SECRET_PATH) licenseInstanceSecret = (await readFile(process.env.LICENSE_INSTANCE_SECRET_PATH, 'utf8')).trim(); }
catch { fail('LICENSE_INSTANCE_SECRET_PATH cannot be read.'); }
if (isPlaceholder(licenseInstanceSecret) || licenseInstanceSecret.trim().length < 32) fail('Set a unique LICENSE_INSTANCE_SECRET or readable LICENSE_INSTANCE_SECRET_PATH with at least 32 characters.');
else pass('A private per-installation license binding secret is configured.');

if (process.env.SEED_ADMIN_PASSWORD) fail('Remove SEED_ADMIN_PASSWORD from the production runtime; do not run the demo seed in production.');
else pass('Demo seed credentials are absent from the runtime environment.');
for (const name of ['BOOTSTRAP_ADMIN_PASSWORD', 'BOOTSTRAP_ADMIN_EMAIL', 'BOOTSTRAP_ADMIN_USERNAME']) {
  if (process.env[name]) fail(`Remove ${name} after the one-time administrator bootstrap.`);
}
if (process.env.ENABLE_PUBLIC_REGISTRATION === 'true') {
  warn('Public self-registration is enabled (ENABLE_PUBLIC_REGISTRATION=true); confirm open account creation is intended.');
} else {
  pass('Public self-registration is disabled in production.');
}

const sender = process.env.PASSWORD_RESET_FROM?.trim() || '';
const senderAddress = /<([^<>\s]+@[^<>\s]+)>/.exec(sender)?.[1] || sender;
const senderDomain = senderAddress.split('@')[1]?.toLowerCase();
const senderValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderAddress) && senderDomain && !['example.com', 'example.org', 'example.net', 'test'].includes(senderDomain);
if (isPlaceholder(process.env.RESEND_API_KEY) || !senderValid) {
  fail('Configure RESEND_API_KEY and PASSWORD_RESET_FROM for password recovery and email campaigns.');
} else pass('Email delivery credentials are present.');

const requireCustomerMessaging = process.env.REQUIRE_CUSTOMER_MESSAGING !== 'false';
const messageEndpoint = process.env.CUSTOMER_MESSAGE_ENDPOINT;
const messageToken = process.env.CUSTOMER_MESSAGE_TOKEN;
const messageChannel = process.env.CUSTOMER_MESSAGE_CHANNEL;
const hasAnyMessageSetting = Boolean(messageEndpoint || messageToken || messageChannel);
const validMessageEndpoint = isValidCustomerMessageEndpoint(messageEndpoint);
const validMessageConfig = validMessageEndpoint && !isPlaceholder(messageToken) && ['sms', 'whatsapp'].includes(messageChannel || '');
if (requireCustomerMessaging && !validMessageConfig) fail('Customer OTP/status messaging is required by default. Configure its HTTPS adapter, token and sms/whatsapp channel, or explicitly set REQUIRE_CUSTOMER_MESSAGING=false if this module is out of scope.');
else if (validMessageConfig) pass('Customer messaging adapter settings are present.');
else if (hasAnyMessageSetting) fail('Customer messaging settings are partial or invalid; configure all three values or remove them.');
else warn('Customer SMS/WhatsApp is not enabled; OTP and customer status messages will remain unavailable.');

const requireTurbo = process.env.REQUIRE_TURBO_SYNC === 'true';
const turboConfigured = !isPlaceholder(process.env.TURBO_API_KEY) && !isPlaceholder(process.env.TURBO_CLIENT_CODE);
if (requireTurbo && !turboConfigured) fail('Turbo sync is required but TURBO_API_KEY or TURBO_CLIENT_CODE is missing.');
else if (turboConfigured) pass('Turbo credentials are present; public callback registration and live delivery verification are still operational checks.');
else warn('Turbo carrier sync is not configured; carrier statuses will not update automatically.');

if (process.env.REQUIRE_DATABASE_TLS === 'true') {
  const urls = [process.env.DATABASE_URL, process.env.MIGRATION_DATABASE_URL];
  if (urls.some(value => {
    try { return !['require', 'verify-ca', 'verify-full'].includes(new URL(value || '').searchParams.get('sslmode') || ''); }
    catch { return true; }
  })) fail('REQUIRE_DATABASE_TLS=true needs both database URLs to use sslmode=require, verify-ca or verify-full.');
  else pass('Application and migration database connections request TLS.');
}

const distDir = process.env.NEXT_OUTPUT_DIR || '.next';
try {
  await access(resolve(distDir, 'BUILD_ID'));
  pass('Production build artifact exists.');
} catch {
  fail(`Production build is missing at ${distDir}; run npm run build first.`);
}

if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL is missing.');
} else {
  let dbUrl;
  try {
    dbUrl = new URL(process.env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(dbUrl.protocol) || !dbUrl.hostname || !dbUrl.pathname.slice(1)) throw new Error();
  } catch {
    fail('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (dbUrl) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 5000 });
    try {
      const role = (await pool.query(`
        SELECT r.rolsuper,r.rolcreatedb,r.rolcreaterole,pg_get_userbyid(d.datdba) AS database_owner,
          has_schema_privilege(current_user,'public','CREATE') AS can_create_schema_objects,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND c.relowner=r.oid) AS owned_relations,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (
             NOT has_table_privilege(current_user,c.oid,'SELECT') OR NOT has_table_privilege(current_user,c.oid,'INSERT')
             OR NOT has_table_privilege(current_user,c.oid,'UPDATE') OR NOT has_table_privilege(current_user,c.oid,'DELETE')
           )) AS missing_table_privileges,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind='S' AND NOT has_sequence_privilege(current_user,c.oid,'USAGE')) AS missing_sequence_privileges
        FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user`)).rows[0];
      if (!role || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.database_owner === decodeURIComponent(dbUrl.username)
        || role.can_create_schema_objects || Number(role.owned_relations) > 0) {
        fail('DATABASE_URL must use a non-superuser runtime role without database/schema ownership or DDL privileges.');
      } else pass('Runtime database role is separate from the schema owner and has no DDL privileges.');
      if (Number(role?.missing_table_privileges) || Number(role?.missing_sequence_privileges)) fail('Runtime database role is missing required table or sequence grants.');
      else if (role) pass('Runtime database role has the required data and sequence grants.');

      if (!process.env.MIGRATION_DATABASE_URL) fail('MIGRATION_DATABASE_URL is required for the separate schema-owner role.');
      else {
        let migrationUrl;
        try {
          migrationUrl = new URL(process.env.MIGRATION_DATABASE_URL);
          if (!['postgres:', 'postgresql:'].includes(migrationUrl.protocol) || !migrationUrl.hostname || !migrationUrl.pathname.slice(1)) throw new Error();
        } catch { fail('MIGRATION_DATABASE_URL must be a valid PostgreSQL connection URL.'); }
        if (migrationUrl) {
          const migrationPool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL, max: 1, connectionTimeoutMillis: 5000 });
          try {
            const migrationRole = (await migrationPool.query(`
              SELECT r.rolsuper,r.rolcreatedb,r.rolcreaterole,pg_get_userbyid(d.datdba) AS database_owner,
                current_database() AS database_name,
                (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND c.relowner<>r.oid) AS unowned_relations
              FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user`)).rows[0];
            const appDatabase = (await pool.query('SELECT current_database() AS name')).rows[0].name;
            if (!migrationRole || migrationRole.database_name !== appDatabase || migrationRole.rolsuper || migrationRole.rolcreatedb || migrationRole.rolcreaterole
              || migrationRole.database_owner !== decodeURIComponent(migrationUrl.username) || Number(migrationRole.unowned_relations) > 0) {
              fail('MIGRATION_DATABASE_URL must use the separate non-superuser owner of this database schema, without CREATEDB or CREATEROLE.');
            } else pass('Migration role owns the application schema and is separate from runtime.');
          } catch (error) {
            fail(`Migration database checks could not complete (${error.code || error.name || 'database error'}).`);
          } finally { await migrationPool.end(); }
        }
      }

      const hasMigrations = (await pool.query("SELECT to_regclass('public.schema_migrations') AS table_name")).rows[0]?.table_name;
      if (!hasMigrations) fail('Database migrations have not been applied.');
      else {
        const migrationFiles = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(file => /^\d+_.+\.sql$/.test(file)).sort();
        const applied = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map(row => row.name));
        const pending = migrationFiles.filter(file => !applied.has(file));
        if (pending.length) fail(`Database is missing ${pending.length} migration(s); apply all migrations before startup.`);
        else pass(`All ${migrationFiles.length} database migrations are applied.`);
      }

      const state = (await pool.query(`
        SELECT
          (SELECT count(*)::int FROM users) AS users,
          (SELECT count(*)::int FROM branches WHERE active) AS branches,
          (SELECT count(*)::int FROM warehouses WHERE active) AS warehouses,
          (SELECT count(*)::int FROM cash_registers WHERE active) AS registers,
          (SELECT count(*)::int FROM units WHERE active) AS units,
          EXISTS(SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id
            JOIN role_permissions rp ON rp.role_id=ur.role_id
            JOIN permissions p ON p.id=rp.permission_id
            WHERE u.active AND (u.locked_until IS NULL OR u.locked_until<=now())
              AND p.code='system.admin') AS administrator_role,
          EXISTS(SELECT 1 FROM branches b
            JOIN warehouses w ON w.branch_id=b.id AND w.active
            JOIN cash_registers c ON c.branch_id=b.id AND c.active
            WHERE b.active) AS usable_pos_branch,
          EXISTS(SELECT 1 FROM users WHERE active AND (
            lower(coalesce(email,'')) ~ '@(local\\.test|example\\.test|test\\.local)$'
            OR lower(username) LIKE '%test%' OR lower(display_name) LIKE '%test%'
          )) AS likely_test_account,
          EXISTS(SELECT 1 FROM products WHERE sku='TEST-ITEM-001')
            OR EXISTS(SELECT 1 FROM customers WHERE code='CUS-TEST')
            OR EXISTS(SELECT 1 FROM suppliers WHERE code='SUP-TEST')
            AS demo_seed_data
      `)).rows[0];
      if (Number(state.users) === 0) fail('No administrator exists; run the one-time production bootstrap.');
      else pass('At least one user account exists.');
      if (!state.usable_pos_branch) fail('At least one active branch must have an active warehouse and cash register in that same branch.');
      else pass('An active branch has an active warehouse and cash register.');
      if (Number(state.units) === 0) fail('No active units of measure exist; run the one-time production bootstrap.');
      else pass('Units of measure are configured.');
      if (!state.administrator_role) fail('No active, unlocked administrator has a permanent system.admin permission; confirm a durable production administrator.');
      else pass('An active, unlocked administrator has a permanent system.admin permission.');
      if (state.likely_test_account) fail('An active account looks like a test/demo account; review accounts and rotate or disable any credentials that were shared.');
      else pass('No common test/demo account markers were found.');
      if (state.demo_seed_data) fail('Demo product/customer/supplier records from db:seed are present; remove them and verify the production catalog before launch.');
      else pass('Known db:seed demo records are absent.');

      const history = (await pool.query(`SELECT
        EXISTS(SELECT 1 FROM operation_requests WHERE operation='gift-issue'
          AND coalesce(result->>'type','')<>'encrypted-idempotency-result') AS unprotected_gift_history,
        EXISTS(SELECT 1 FROM app_license_state WHERE nullif(trim(private_key),'') IS NOT NULL) AS legacy_signing_material,
        EXISTS(SELECT 1 FROM app_license_state WHERE nullif(trim(master_recovery_key),'') IS NOT NULL) AS legacy_recovery_material
      `)).rows[0];
      if (history.unprotected_gift_history) fail('Legacy unprotected gift replay results require reconciliation. Run the security-history dry-run and follow SECURITY-HISTORY.ar.md before launch.');
      else pass('No unprotected gift replay history was found.');
      if (history.legacy_signing_material || history.legacy_recovery_material) fail('Historical private signing/recovery material remains in the database. Plan controlled reconciliation using SECURITY-HISTORY.ar.md; the preflight never deletes or rotates keys.');
      else pass('Historical private signing/recovery columns are clear.');
    } catch (error) {
      fail(`Database checks could not complete (${error.code || error.name || 'database error'}).`);
    } finally {
      await pool.end();
    }
  }
}

for (const warning of warnings) console.log(`WARN  ${warning}`);
for (const error of errors) console.error(`FAIL  ${error}`);
if (errors.length) {
  console.error(`Production preflight blocked: ${errors.length} issue(s), ${warnings.length} warning(s).`);
  process.exitCode = 1;
} else {
  console.log(`Production preflight passed with ${warnings.length} warning(s).`);
}
