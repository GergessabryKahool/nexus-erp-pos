import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// The parent runner creates/migrates/seeds an owned local database and disables
// provider credentials. These records and sessions exist only in that database.
export async function testPermissionBindings(ctx) {
  if (process.env.PERMISSION_BINDINGS_CORE_ONLY === '1') {
    const { testOnlinePermissionBindings } = await import('./test-online-permission-bindings.mjs');
    return testOnlinePermissionBindings(ctx);
  }
  const { request, check, database, main, other, base, adminCookie } = ctx;
  const rows = [], failures = [];
  const suffix = randomBytes(4).toString('hex');
  const directory = 'docs/audit/phase-closure-20261025';
  const stage = process.env.PERMISSION_BINDINGS_STAGE === 'before' ? 'before' : 'after';
  const buildId = (await readFile('.next/BUILD_ID', 'utf8')).trim();
  const own = (await database.query(`INSERT INTO online_couriers(branch_id,name,phone,balance)
    VALUES($1,$2,'+201000009001',123.45) RETURNING id`, [main.id, `Permission own ${suffix}`])).rows[0];
  const foreign = (await database.query(`INSERT INTO online_couriers(branch_id,name,phone,balance)
    VALUES($1,$2,'+201000009002',678.90) RETURNING id`, [other.id, `Permission foreign ${suffix}`])).rows[0];
  async function user(label, permissions, branchId = main.id) {
    const username = `perm-${label}-${suffix}`, password = randomBytes(24).toString('base64url');
    const created = (await request('/api/users', { username, displayName: `Permission ${label}`, password,
      branchId, permissions: permissions.length ? permissions : ['dashboard.view'] }, 201)).data;
    if (!permissions.length) await database.query('DELETE FROM user_roles WHERE user_id=$1', [created.id]);
    const login = await request('/api/auth/login', { username, password }, 200, 'POST', '');
    const session = login.response.headers.get('set-cookie').split(';')[0];
    const me = (await request('/api/me', undefined, 200, 'GET', session)).data;
    assert.deepEqual([...me.actor.permissions].sort(), [...permissions].sort());
    assert.equal(me.actor.branchId, branchId);
    return { id: created.id, session };
  }
  const none = await user('none', []), dashboard = await user('dashboard', ['dashboard.view']);
  const finance = await user('finance', ['online.finance']), view = await user('view', ['online.view']);
  const viewFinance = await user('view-finance', ['online.view', 'online.finance']);
  const managerWithoutView = await user('manager', ['online.couriers']);
  async function probe(name, session, expected, validate, options = {}) {
    const method = options.method || 'GET';
    const response = await fetch(base + '/api/online/couriers' + (options.query || ''), {
      method, headers: { Origin: base, Cookie: session, 'Content-Type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined, signal: AbortSignal.timeout(10000)
    });
    const body = await response.json();
    const evidence = { name, method, path: '/api/online/couriers' + (options.query || ''), expectedStatus: expected,
      actualStatus: response.status, receivedCourierIds: body.couriers?.map(row => row.id) || [],
      exposedSyntheticPhone: body.couriers?.some(row => row.id === own.id && row.phone === '+201000009001') || false };
    rows.push(evidence);
    try {
      await check(name, async () => {
        assert.equal(response.status, expected, `${name}: expected ${expected}, received ${response.status}`);
        if (validate) validate(body);
      });
      evidence.status = 'pass';
    } catch (error) { evidence.status = 'fail'; evidence.error = error.message; failures.push(error.message); }
  }
  const branchOnly = body => {
    assert.ok(body.couriers.some(row => row.id === own.id));
    assert.ok(!body.couriers.some(row => row.id === foreign.id));
    assert.ok(body.couriers.every(row => row.branch_id === main.id));
  };
  try {
    await probe('courier GET rejects anonymous access', '', 401);
    await probe('courier GET rejects an authenticated user with no permissions', none.session, 403);
    await probe('courier GET rejects dashboard-only permission and courier contact disclosure', dashboard.session, 403);
    await probe('courier GET rejects finance permission without online.view', finance.session, 403);
    await probe('courier GET rejects courier management permission without online.view', managerWithoutView.session, 403);
    await probe('courier GET allows online.view in own branch and masks balances', view.session, 200, body => {
      branchOnly(body); assert.ok(body.couriers.every(row => row.balance === null));
    });
    await probe('courier GET ignores foreign branch query overrides', view.session, 200, branchOnly, { query: '?branchId=' + other.id });
    await probe('courier GET allows branch finance to see exact own courier balance', viewFinance.session, 200, body => {
      branchOnly(body); assert.equal(Number(body.couriers.find(row => row.id === own.id).balance), 123.45);
    });
    await probe('courier GET allows administrator to read both branches and balances', adminCookie, 200, body => {
      assert.equal(Number(body.couriers.find(row => row.id === own.id).balance), 123.45);
      assert.equal(Number(body.couriers.find(row => row.id === foreign.id).balance), 678.90);
    });
    const newCourier = { requestKey: randomUUID(), branchId: main.id, name: 'Should not persist', phone: '+201000009003' };
    await probe('courier POST rejects view-only modification', view.session, 403, undefined, { method: 'POST', body: newCourier });
    await probe('courier POST rejects management without section view', managerWithoutView.session, 403, undefined, { method: 'POST', body: newCourier });
    await check('denied courier mutations leave no database row', async () => {
      assert.equal(Number((await database.query("SELECT count(*) AS n FROM online_couriers WHERE phone='+201000009003'")).rows[0].n), 0);
    });
    // Authorization is live state, so a role revoked after login must take effect
    // on the existing authenticated session, without waiting for re-login.
    await database.query('DELETE FROM user_roles WHERE user_id=$1', [view.id]);
    await probe('courier GET rejects the same session immediately after permission revocation', view.session, 403);
  } finally {
    await mkdir(directory, { recursive: true });
    await writeFile(`${directory}/permission-couriers-${stage}.json`, JSON.stringify({ at: new Date().toISOString(),
      buildId, databaseIsolated: true, actualHttpAndSql: true, providersDisabled: true,
      credentialsIncluded: false, cases: rows.length, passed: rows.filter(row => row.status === 'pass').length,
      failed: failures.length, rows }, null, 2));
  }
  assert.equal(failures.length, 0, failures.join('\n'));
  const { testOnlinePermissionBindings } = await import('./test-online-permission-bindings.mjs');
  await testOnlinePermissionBindings(ctx);
}
