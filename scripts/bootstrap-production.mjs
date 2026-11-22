import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import permissionModule from '../src/lib/permissions.ts';
import pg from 'pg';

const { permissionCatalog } = permissionModule;

const scrypt = promisify(scryptCallback);
const required = [
  'DATABASE_URL', 'BOOTSTRAP_ADMIN_USERNAME', 'BOOTSTRAP_ADMIN_EMAIL',
  'BOOTSTRAP_ADMIN_NAME', 'BOOTSTRAP_ADMIN_PASSWORD', 'BOOTSTRAP_BRANCH_CODE',
  'BOOTSTRAP_WAREHOUSE_CODE', 'BOOTSTRAP_WAREHOUSE_NAME',
  'BOOTSTRAP_REGISTER_CODE', 'BOOTSTRAP_REGISTER_NAME'
];
const missing = required.filter(key => !process.env[key]?.trim());
if (process.env.NODE_ENV !== 'production') throw new Error('Set NODE_ENV=production before running the one-time production bootstrap.');
if (missing.length) throw new Error(`Missing required bootstrap settings: ${missing.join(', ')}.`);

const username = process.env.BOOTSTRAP_ADMIN_USERNAME.trim();
const email = process.env.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase();
const displayName = process.env.BOOTSTRAP_ADMIN_NAME.trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const branchCode = process.env.BOOTSTRAP_BRANCH_CODE.trim();
const warehouseCode = process.env.BOOTSTRAP_WAREHOUSE_CODE.trim();
const warehouseName = process.env.BOOTSTRAP_WAREHOUSE_NAME.trim();
const registerCode = process.env.BOOTSTRAP_REGISTER_CODE.trim();
const registerName = process.env.BOOTSTRAP_REGISTER_NAME.trim();
if (!/^[A-Za-z0-9._-]{3,64}$/.test(username)) throw new Error('BOOTSTRAP_ADMIN_USERNAME must be 3–64 letters, numbers, dots, underscores or hyphens.');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('BOOTSTRAP_ADMIN_EMAIL must be a valid email address.');
if (displayName.length < 2 || displayName.length > 120) throw new Error('BOOTSTRAP_ADMIN_NAME must be 2–120 characters.');
if (password.trim().length < 12 || password.length > 256) throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters and at most 256 characters.');
for (const [key, value] of [['BOOTSTRAP_BRANCH_CODE', branchCode], ['BOOTSTRAP_WAREHOUSE_CODE', warehouseCode], ['BOOTSTRAP_REGISTER_CODE', registerCode]]) {
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(value)) throw new Error(`${key} must be 2–32 letters, numbers, underscores or hyphens.`);
}
for (const [key, value] of [['BOOTSTRAP_WAREHOUSE_NAME', warehouseName], ['BOOTSTRAP_REGISTER_NAME', registerName]]) {
  if (value.length < 2 || value.length > 120) throw new Error(`${key} must be 2–120 characters.`);
}

const connectionString = process.env.DATABASE_URL;
try {
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw new Error();
} catch {
  throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
}

const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const appRoleName = decodeURIComponent(new URL(connectionString).username);
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const role = (await client.query(`
      SELECT r.rolsuper,r.rolcreatedb,r.rolcreaterole,pg_get_userbyid(d.datdba) AS database_owner,
        has_schema_privilege(current_user,'public','CREATE') AS can_create_schema_objects,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
         WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND c.relowner=r.oid) AS owned_relations
      FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user
    `)).rows[0];
    if (!role || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.database_owner === appRoleName
      || role.can_create_schema_objects || Number(role.owned_relations) > 0) {
      throw new Error('Use a non-superuser application role without database ownership, schema ownership or DDL privileges.');
    }

    const migrationFiles = (await readdir(new URL('../db/migrations/', import.meta.url)))
      .filter(file => /^\d+_.+\.sql$/.test(file)).sort();
    const migrationTable = await client.query("SELECT to_regclass('public.schema_migrations') AS table_name");
    if (!migrationTable.rows[0]?.table_name) throw new Error('Run all database migrations before the production bootstrap.');
    const applied = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map(row => row.name));
    const missingMigrations = migrationFiles.filter(file => !applied.has(file));
    if (missingMigrations.length) throw new Error(`Apply every migration before bootstrap (${missingMigrations.length} pending).`);

    const users = Number((await client.query('SELECT count(*)::int AS count FROM users')).rows[0].count);
    if (users !== 0) throw new Error('This bootstrap only runs on a database with no user accounts. It never resets an existing password.');
    const branch = (await client.query('SELECT id FROM branches WHERE code=$1 AND active=true FOR UPDATE', [branchCode])).rows[0];
    if (!branch) throw new Error('BOOTSTRAP_BRANCH_CODE must identify an existing active branch from the applied migrations.');
    for (const code of permissionCatalog) {
      await client.query(`
        INSERT INTO permissions(code,module,name,description)
        VALUES($1,$2,$1,$1) ON CONFLICT(code) DO NOTHING
      `, [code, code.split('.')[0]]);
    }
    const permissionCount = Number((await client.query('SELECT count(*)::int AS count FROM permissions')).rows[0].count);
    if (permissionCount < permissionCatalog.length) throw new Error('The permission catalog is incomplete.');

    const adminRole = (await client.query(`
      INSERT INTO roles(code,name,description,is_system)
      VALUES('SYSTEM_ADMIN','System Administrator','Initial production administrator',true)
      ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,is_system=true
      RETURNING id
    `)).rows[0];
    await client.query(`
      INSERT INTO role_permissions(role_id,permission_id)
      SELECT $1,id FROM permissions ON CONFLICT DO NOTHING
    `, [adminRole.id]);

    const warehouse = (await client.query(`
      INSERT INTO warehouses(branch_id,code,name)
      VALUES($1,$2,$3)
      ON CONFLICT(branch_id,code) DO UPDATE SET name=EXCLUDED.name
      RETURNING id
    `, [branch.id, warehouseCode, warehouseName])).rows[0];
    const adminHashSalt = randomBytes(16).toString('base64url');
    const adminHashValue = await scrypt(password, adminHashSalt, 64);
    const admin = (await client.query(`
      INSERT INTO users(branch_id,username,email,display_name,password_hash)
      VALUES($1,$2,$3,$4,$5) RETURNING id
    `, [branch.id, username, email, displayName, `scrypt$${adminHashSalt}$${adminHashValue.toString('base64url')}`])).rows[0];
    await client.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)', [admin.id, adminRole.id]);
    await client.query(`
      INSERT INTO cash_registers(branch_id,code,name)
      VALUES($1,$2,$3) ON CONFLICT(branch_id,code) DO NOTHING
    `, [branch.id, registerCode, registerName]);

    const units = [
      ['pcs','Piece','COUNT',0,true], ['box','Box','COUNT',0,false], ['pack','Pack','COUNT',0,false],
      ['kg','Kilogram','WEIGHT',3,true], ['g','Gram','WEIGHT',0,false], ['lb','Pound','WEIGHT',3,false], ['oz','Ounce','WEIGHT',3,false],
      ['l','Liter','VOLUME',3,true], ['ml','Milliliter','VOLUME',0,false], ['m','Meter','LENGTH',3,true], ['cm','Centimeter','LENGTH',1,false]
    ];
    for (const [code, name, dimension, precision, reference] of units) {
      await client.query(`
        INSERT INTO units(code,name,dimension,decimal_precision,is_reference)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(code) DO NOTHING
      `, [code, name, dimension, precision, reference]);
    }
    const unitIds = Object.fromEntries((await client.query('SELECT code,id FROM units WHERE code = ANY($1::text[])', [units.map(([code]) => code)])).rows.map(row => [row.code, row.id]));
    const conversions = [['box','pcs',12],['pack','pcs',6],['kg','g',1000],['kg','lb',2.2046226218],['kg','oz',35.27396195],['l','ml',1000],['m','cm',100]];
    for (const [from, to, factor] of conversions) {
      await client.query('INSERT INTO unit_conversions(from_unit_id,to_unit_id,factor) VALUES($1,$2,$3) ON CONFLICT(from_unit_id,to_unit_id) DO NOTHING', [unitIds[from], unitIds[to], factor]);
    }

    await client.query('COMMIT');
    console.log('Production bootstrap complete: one administrator, one warehouse, one register and standard units configured. No sample products, customers, suppliers or sales were created.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
