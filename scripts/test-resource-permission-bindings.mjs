import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile as execute } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const execFile = promisify(execute);

export async function testResourcePermissionBindings({ request, check, database, main, other, unit, resourceSessionCache }) {
  const { stdout } = await execFile(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', "const m=await import('./src/lib/server/resources.ts');console.log(JSON.stringify(m.resources||m.default.resources));"], { windowsHide: true, maxBuffer: 1024 * 1024 });
  const definitions = JSON.parse(stdout), suffix = randomBytes(5).toString('hex');
  const directory = 'docs/audit/phase-closure-20261025', rows = [], sessions = resourceSessionCache || new Map();
  async function actor(permissions, branchId = main.id) {
    const effective = [...new Set(permissions)].sort(), key = JSON.stringify([effective, branchId]);
    if (sessions.has(key)) return sessions.get(key);
    const username = `res-perm-${sessions.size}-${suffix}`, password = randomBytes(24).toString('base64url');
    const created = (await request('/api/users', { username, displayName: username, password, branchId, permissions: effective.length ? effective : ['dashboard.view'] }, 201)).data;
    if (!effective.length) await database.query('DELETE FROM user_roles WHERE user_id=$1', [created.id]);
    const login = await request('/api/auth/login', { username, password }, 200, 'POST', '');
    const session = login.response.headers.get('set-cookie').split(';')[0];
    const me = (await request('/api/me', undefined, 200, 'GET', session)).data;
    assert.deepEqual([...me.actor.permissions].sort(), effective); assert.equal(me.actor.branchId, branchId);
    sessions.set(key, session); return session;
  }
  const none = await actor([]);
  for (const [resource, config] of Object.entries(definitions)) {
    await check(`resource permission ${resource}: exact read grant allows, absent grant and anonymous deny`, async () => {
      const reader = await actor([config.read]);
      const allowed = (await request('/api/resources/' + resource, undefined, 200, 'GET', reader)).data;
      assert.ok(Array.isArray(allowed.rows)); assert.equal(allowed.canWrite, Boolean(config.write && config.write === config.read));
      await request('/api/resources/' + resource, undefined, 403, 'GET', none);
      await request('/api/resources/' + resource, undefined, 401, 'GET', '');
      rows.push({ resource, readPermission: config.read, writePermission: config.write || null, readGrantAllowed: true, absentReadDenied: true, anonymousDenied: true, readOnlyLedger: !config.write, writeVerified: false });
      if (config.write) {
        await request('/api/resources/' + resource, {}, 403, 'POST', none);
        await request('/api/resources/' + resource, { id: randomUUID() }, 403, 'PATCH', none);
        if (config.read !== config.write) {
          await request('/api/resources/' + resource, {}, 403, 'POST', reader);
          await request('/api/resources/' + resource, { id: randomUUID() }, 403, 'PATCH', reader);
        }
      }
    });
  }
  const product = async (label, extra = {}) => (await request('/api/products', { sku: `PERMISSION-${label}-${suffix}`, name: label, inventoryUnitId: unit.id, salesUnitId: unit.id, branchId: main.id, price: 10, cost: 4, taxRate: 0, ...extra }, 201)).data;
  const component = await product('ingredient'), finished = await product('finished', { trackInventory: false });
  const ids = { branches: main.id, units: unit.id, products: component.id };
  const order = ['branches', 'warehouses', 'units', 'conversions', 'categories', 'suppliers', 'customers', 'accounts', 'analytical', 'taxes', 'banks', 'assets', 'budgets', 'employees', 'tables', 'pricing', 'loyalty-programs', 'loyalty-rewards', 'campaigns', 'restaurant-modifiers', 'recipes', 'recipe-items', 'barcodes', 'applicants', 'interviews', 'goals', 'reviews', 'contracts'];
  assert.deepEqual(order.slice().sort(), Object.keys(definitions).filter(key => definitions[key].write).sort());
  function payload(resource, config) {
    const body = {};
    for (const field of config.fields) {
      if (field.readOnly) continue;
      if (field.reference) body[field.key] = field.required ? ids[field.reference] || unit.id : null;
      else if (field.type === 'boolean') body[field.key] = field.default ?? true;
      else if (field.options) body[field.key] = field.options[0];
      else if (field.type === 'number') body[field.key] = Math.max(field.min || 0, field.key === 'decimal_precision' ? 0 : 1);
      else if (field.type === 'date') body[field.key] = '2026-10-01';
      else if (field.type === 'datetime-local') body[field.key] = '2026-10-25T12:00:00.000Z';
      else body[field.key] = `Authorization ${suffix}`;
    }
    for (const field of ['code', 'employee_number', 'contract_number', 'asset_number', 'account_number']) if (Object.hasOwn(body, field)) body[field] = `P-${resource}-${suffix}`;
    if (resource === 'conversions') Object.assign(body, { from_unit_id: ids['new-unit'], to_unit_id: unit.id, factor: 2 });
    if (resource === 'recipes') Object.assign(body, { product_id: finished.id, yield_unit_id: unit.id });
    if (resource === 'recipe-items') Object.assign(body, { recipe_id: ids.recipes, ingredient_product_id: component.id, unit_id: unit.id });
    if (resource === 'barcodes') Object.assign(body, { product_id: component.id, unit_id: unit.id, symbology: 'CODE128', primary_barcode: false });
    if (resource === 'restaurant-modifiers') Object.assign(body, { product_id: finished.id, ingredient_product_id: component.id, ingredient_unit_id: unit.id, ingredient_quantity: 1 });
    if (resource === 'contracts') body.ends_on = '2027-10-01';
    if (resource === 'budgets') body.period_end = '2026-10-31';
    if (resource === 'campaigns') body.group_code = null;
    return body;
  }
  for (const resource of order) {
    const config = definitions[resource], row = rows.find(value => value.resource === resource);
    await check(`resource permission ${resource}: minimum writer grants persist valid create/update; denied writes do not change row`, async () => {
      const body = payload(resource, config), writer = await actor([config.read, config.write], resource === 'branches' ? null : main.id);
      const created = (await request('/api/resources/' + resource, body, 201, 'POST', writer)).data; assert.ok(created.id); ids[resource] = created.id;
      if (resource === 'units') { ids['new-unit'] = created.id; ids.units = unit.id; }
      if (resource === 'branches') ids.branches = main.id;
      assert.ok((await request('/api/resources/' + resource, undefined, 200, 'GET', writer)).data.rows.some(value => value.id === created.id));
      const original = (await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0]; assert.ok(original);
      const change = config.fields.find(field => field.key === 'name') || config.fields.find(field => field.key === 'notes') || config.fields.find(field => field.type === 'number') || config.fields.find(field => !field.reference && !field.readOnly && field.type !== 'boolean');
      const updated = { ...body, id: created.id, [change.key]: change.type === 'number' ? Number(body[change.key]) + 1 : `Permission update ${suffix}` };
      await request('/api/resources/' + resource, updated, 403, 'PATCH', none);
      assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0], original);
      if (resource === 'conversions') {
        await request('/api/resources/' + resource, updated, 400, 'PATCH', writer);
        assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0], original); row.updateContract = 'immutable conversion; valid writer rejected';
      } else {
        await request('/api/resources/' + resource, updated, 200, 'PATCH', writer);
        const saved = (await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0]; assert.equal(change.type === 'number' ? Number(saved[change.key]) : saved[change.key], updated[change.key]); row.updateContract = 'valid writer persisted update';
      }
      if (config.branch && config.branch !== 'id') {
        const snapshot = (await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0];
        await request('/api/resources/' + resource, { ...body, [config.branch]: other.id }, 403, 'POST', writer);
        await request('/api/resources/' + resource, { ...updated, [config.branch]: other.id }, 403, 'PATCH', writer);
        assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0], snapshot);
        const foreignActor = await actor([config.read, config.write], other.id);
        assert.ok(!(await request('/api/resources/' + resource, undefined, 200, 'GET', foreignActor)).data.rows.some(value => value.id === created.id));
        await request('/api/resources/' + resource, { ...updated, [config.branch]: other.id }, 400, 'PATCH', foreignActor);
        assert.deepEqual((await database.query(`SELECT * FROM ${config.table} WHERE id=$1`, [created.id])).rows[0], snapshot); row.branchIsolation = 'own row absent from foreign reader; foreign create/move and cross-ID edit rejected without mutation';
      } else if (resource === 'branches') {
        const branchWriter = await actor([config.read, config.write], main.id);
        await request('/api/resources/' + resource, body, 400, 'POST', branchWriter); row.branchIsolation = 'branch-bound settings writer cannot create branches; global grant can';
      } else row.branchIsolation = config.scope ? 'indirect scope not fully exercised by this matrix; see domain fixtures' : 'global master data by implemented design';
      row.writeVerified = true;
    });
  }
  await mkdir(directory, { recursive: true });
  await writeFile(`${directory}/permission-resources.json`, JSON.stringify({ at: new Date().toISOString(), buildId: (await readFile('.next/BUILD_ID', 'utf8')).trim(), realHttpAndSql: true, providersCalled: false, resources: rows.length, exactReadGrantsVerified: rows.length, writableBindingsVerified: rows.filter(row => row.writeVerified).length, limitation: 'Generic resource endpoints only; domain posting actions, indirect-scope seeded foreign ledgers and all UI actions are separate coverage.', rows }, null, 2) + '\n');
}
