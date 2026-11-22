import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';

const scrypt = promisify(scryptCallback);
const password = process.env.SEED_ADMIN_PASSWORD;
const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@local.test';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (!password || !password.trim() || password.length < 8 || password.length > 256) throw new Error('Set SEED_ADMIN_PASSWORD to 8–256 nonblank characters before running db:seed.');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error('SEED_ADMIN_EMAIL must be a valid email address.');

async function hashPassword(value) {
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(value, salt, 64);
  return `scrypt$${salt}$${derived.toString('base64url')}`;
}

const permissionCatalog = [
  'backend.view', 'backend.manage', 'backend.maintenance', 'backend.users', 'backend.backup', 'backend.audit', 'online.view', 'online.create', 'online.import', 'online.prepare', 'online.dispatch', 'online.deliver', 'online.return', 'online.finance', 'online.couriers', 'online.print', 'system.admin', 'dashboard.view', 'products.view', 'products.create', 'products.edit', 'products.archive', 'inventory.view', 'inventory.receive', 'inventory.issue', 'inventory.adjust', 'inventory.count', 'inventory.transfer', 'transfers.create', 'transfers.approve', 'transfers.dispatch', 'transfers.receive', 'purchases.view', 'purchases.create', 'purchases.approve', 'purchases.receive', 'purchases.pay', 'sales.view', 'sales.create', 'sales.return', 'sales.discount', 'sales.void', 'customers.view', 'customers.manage', 'suppliers.view', 'suppliers.manage', 'cash.view', 'cash.move', 'shifts.open', 'shifts.close', 'accounting.view', 'accounting.journal', 'accounting.reconcile', 'reports.view', 'users.view', 'users.manage', 'roles.manage', 'settings.manage', 'settings.identity', 'settings.tax', 'settings.sales', 'settings.receipts', 'settings.operations', 'settings.inventory', 'audit.view', 'restaurant.tables', 'restaurant.orders', 'restaurant.kitchen', 'restaurant.recipes', 'restaurant.delivery', 'hr.view', 'hr.manage', 'notifications.view', 'support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'
];

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const branchA = (await client.query(`INSERT INTO branches (code, name) VALUES ('MAIN','Main Branch') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0];
    const branchB = (await client.query(`INSERT INTO branches (code, name) VALUES ('BRANCH-2','Branch 2') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0];
    const warehouseA = (await client.query(`INSERT INTO warehouses (branch_id, code, name) VALUES ($1,'MAIN','Main Warehouse') ON CONFLICT (branch_id, code) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [branchA.id])).rows[0];
    await client.query(`INSERT INTO warehouses (branch_id, code, name) VALUES ($1,'BRANCH-2','Branch 2 Warehouse') ON CONFLICT (branch_id, code) DO UPDATE SET name = EXCLUDED.name`, [branchB.id]);
    const unitRows = [
      ['pcs', 'Piece', 'COUNT', 0, true], ['box', 'Box', 'COUNT', 0, false], ['pack', 'Pack', 'COUNT', 0, false],
      ['kg', 'Kilogram', 'WEIGHT', 3, true], ['g', 'Gram', 'WEIGHT', 0, false], ['lb', 'Pound', 'WEIGHT', 3, false], ['oz', 'Ounce', 'WEIGHT', 3, false],
      ['l', 'Liter', 'VOLUME', 3, true], ['ml', 'Milliliter', 'VOLUME', 0, false], ['m', 'Meter', 'LENGTH', 3, true], ['cm', 'Centimeter', 'LENGTH', 1, false]
    ];
    const units = {};
    for (const [code, name, dimension, precision, reference] of unitRows) {
      units[code] = (await client.query(`INSERT INTO units (code, name, dimension, decimal_precision, is_reference) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [code, name, dimension, precision, reference])).rows[0].id;
    }
    for (const [from, to, factor] of [['box','pcs',12],['pack','pcs',6],['kg','g',1000],['kg','lb',2.2046226218],['kg','oz',35.27396195],['l','ml',1000],['m','cm',100]]) {
      await client.query(`INSERT INTO unit_conversions (from_unit_id, to_unit_id, factor) VALUES ($1,$2,$3) ON CONFLICT (from_unit_id,to_unit_id) DO UPDATE SET factor = EXCLUDED.factor`, [units[from], units[to], factor]);
    }
    const role = (await client.query(`INSERT INTO roles (code, name, description, is_system) VALUES ('SYSTEM_ADMIN','System Administrator','Seeded full-access administrator',true) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0];
    for (const code of permissionCatalog) {
      const permission = (await client.query(`INSERT INTO permissions (code, module, name, description) VALUES ($1,$2,$1,$1) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [code, code.split('.')[0]])).rows[0];
      await client.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [role.id, permission.id]);
    }
    const admin = (await client.query(`INSERT INTO users (branch_id, username, email, display_name, password_hash) VALUES ($1,'admin',$2,'System Administrator',$3) ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, active = true, locked_until = NULL, failed_login_count = 0 RETURNING id`, [branchA.id, adminEmail, await hashPassword(password)])).rows[0];
    await client.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [admin.id, role.id]);
    await client.query(`INSERT INTO cash_registers (branch_id, code, name) VALUES ($1,'POS-1','Main POS') ON CONFLICT (branch_id, code) DO UPDATE SET name = EXCLUDED.name`, [branchA.id]);
    await client.query(`INSERT INTO restaurant_tables (branch_id, code, name, floor_name, seats) VALUES ($1,'T-01','Table 1','Main Floor',4) ON CONFLICT (branch_id, code) DO UPDATE SET name = EXCLUDED.name`, [branchA.id]);
    await client.query(`INSERT INTO system_profiles (code, name, system_type, enabled_modules, is_default) VALUES ('HYBRID','Hybrid Retail and Restaurant','HYBRID','["retail","restaurant","accounting"]',true) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`);
    const product = (await client.query(`INSERT INTO products (sku, name, product_type, inventory_unit_id, purchase_unit_id, sales_unit_id, tax_rate, min_stock, reorder_level, created_by, updated_by) VALUES ('TEST-ITEM-001','Test Item 001','STOCK',$1,$1,$1,14,5,10,$2,$2) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [units.pcs, admin.id])).rows[0];
    await client.query(`INSERT INTO product_prices (product_id, unit_id, price, cost) SELECT $1,$2,100,60 WHERE NOT EXISTS (SELECT 1 FROM product_prices WHERE product_id = $1 AND unit_id = $2)`, [product.id, units.pcs]);
    await client.query(`INSERT INTO inventory_balances (warehouse_id, product_id, quantity, average_cost) VALUES ($1,$2,100,60) ON CONFLICT (warehouse_id, location_id, product_id, variant_id) DO NOTHING`, [warehouseA.id, product.id]);
    await client.query(`INSERT INTO inventory_movements (warehouse_id, product_id, movement_type, quantity, unit_id, base_quantity, unit_cost, reference_type, notes, created_by) SELECT $1,$2,'OPENING',100,$3,100,60,'seed','Initial test balance',$4 WHERE NOT EXISTS (SELECT 1 FROM inventory_movements WHERE warehouse_id = $1 AND product_id = $2 AND reference_type = 'seed')`, [warehouseA.id, product.id, units.pcs, admin.id]);
    await client.query(`INSERT INTO suppliers (code, name) VALUES ('SUP-TEST','Test Supplier') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`);
    await client.query(`INSERT INTO customers (code, name) VALUES ('CUS-TEST','Test Customer') ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name`);
    await client.query("INSERT INTO online_couriers(branch_id,name,provider_code) SELECT id,'Turbo — شركة الشحن','TURBO' FROM branches WHERE active ON CONFLICT(branch_id,provider_code) DO NOTHING");
    await client.query('COMMIT');
    console.log('Seed complete. Sign in with username admin and the SEED_ADMIN_PASSWORD you supplied.');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
} finally { await pool.end(); }
