import assert from 'node:assert/strict';
import { randomUUID, sign } from 'node:crypto';

export async function testLicense({ request, check, database, main, privateKey, adminPassword }) {
  const initial = (await request('/api/license', undefined, 200, 'GET', '')).data;
  await check('pre-login status exposes only the installation fingerprint and activation readiness', async () => {
    assert.equal(initial.enforcement, 'required');
    assert.equal(initial.status, 'not_activated');
    assert.match(initial.fingerprint, /^[0-9a-f]{64}$/);
    assert.equal(initial.publicKeyConfigured, true);
    assert.equal(initial.instanceSecretConfigured, true);
    assert.equal(initial.licenseId, undefined);
  });

  const username = `license_reader_${randomUUID().slice(0, 8)}`;
  const password = randomUUID() + randomUUID();
  await check('unlicensed administrator retains maintenance access while operating APIs stay blocked', async () => {
    const login = await request('/api/auth/login', { username: 'admin', password: adminPassword }, 200, 'POST', '');
    const maintenanceCookie = login.response.headers.get('set-cookie').split(';')[0];
    assert.equal(login.data.isSystemAdmin, true);
    const state = (await request('/api/admin/license', undefined, 200, 'GET', maintenanceCookie)).data;
    assert.equal(state.status, 'not_activated');
    await request('/api/products', undefined, 403, 'GET', maintenanceCookie);
    await request('/api/me', undefined, 403, 'GET', maintenanceCookie);
    // Create an ordinary account directly in this isolated fixture, since user
    // administration is also an operating API and must remain licensed.
    const adminHash = (await database.query("SELECT password_hash FROM users WHERE username='admin'")).rows[0].password_hash;
    await database.query('INSERT INTO users(username,display_name,password_hash,branch_id) VALUES($1,$2,$3,$4)', [username + '_before', 'License reader', adminHash, main.id]);
    const blocked = await request('/api/auth/login', { username: username + '_before', password: adminPassword }, 403, 'POST', '');
    assert.match(blocked.data.error, /تفعيل/i);
  });

  const now = Math.floor(Date.now() / 1000);
  const claims = { version: 1, product: 'nexus-erp-pos', licenseId: randomUUID(), instanceFingerprint: initial.fingerprint, issuedAt: now, expiresAt: now + 86_400 };
  const payload = Buffer.from(JSON.stringify(claims));
  const code = `${payload.toString('base64url')}.${sign(null, payload, privateKey).toString('base64url')}`;
  const foreignPayload = Buffer.from(JSON.stringify({ ...claims, licenseId: randomUUID(), instanceFingerprint: 'f'.repeat(64) }));
  const foreignCode = `${foreignPayload.toString('base64url')}.${sign(null, foreignPayload, privateKey).toString('base64url')}`;

  await check('pre-login activation rejects malformed and foreign-install codes', async () => {
    await request('/api/license', { code: 'not-a-license' }, 400, 'POST', '');
    await request('/api/license', { code: foreignCode }, 400, 'POST', '');
  });

  await check('a signed activation code unlocks the installation before any user signs in', async () => {
    const activated = await request('/api/license', { code }, 200, 'POST', '');
    assert.equal(activated.data.status, 'active');
    assert.equal(activated.data.enforcement, 'required');
    await request('/api/license', { code }, 409, 'POST', '');
  });

  const login = await request('/api/auth/login', { username: 'admin', password: adminPassword }, 200, 'POST', '');
  const adminCookie = login.response.headers.get('set-cookie').split(';')[0];
  await check('administrator can sign in after activation and view license details', async () => {
    const state = (await request('/api/admin/license', undefined, 200, 'GET', adminCookie)).data;
    assert.equal(state.status, 'active');
    const products = await request('/api/products', undefined, 200, 'GET', adminCookie);
    assert.ok(Array.isArray(products.data.products));
    await request('/api/account', undefined, 200, 'GET', adminCookie);
  });

  await check('activation is audited without saving the raw code', async () => {
    const audit = (await database.query("SELECT after_data FROM audit_logs WHERE action='LICENSE_ACTIVATED' ORDER BY created_at DESC LIMIT 1")).rows[0];
    assert.equal(audit.after_data.code, undefined);
    assert.equal(audit.after_data.codeHash.length, 64);
    assert.equal(audit.after_data.source, 'pre-login');
  });

  await check('normal users work after activation but cannot manage the license', async () => {
    await request('/api/users', { username, displayName: 'License reader', password, permissions: ['products.view'], branchId: main.id }, 201, 'POST', adminCookie);
    const userLogin = await request('/api/auth/login', { username, password }, 200, 'POST', '');
    const session = userLogin.response.headers.get('set-cookie').split(';')[0];
    await request('/api/admin/license', undefined, 403, 'GET', session);
    await request('/api/products', undefined, 200, 'GET', session);
  });

  await check('clearing activation blocks existing sessions and future sign-ins', async () => {
    const cleared = await request('/api/admin/license', { action: 'clear' }, 200, 'POST', adminCookie);
    assert.equal(cleared.data.status, 'not_activated');
    await request('/api/products', undefined, 403, 'GET', adminCookie);
    await request('/api/me', undefined, 403, 'GET', adminCookie);
    const blockedLogin = await request('/api/auth/login', { username, password }, 403, 'POST', '');
    assert.match(blockedLogin.data.error, /تفعيل/i);
    const maintenance = await request('/api/auth/login', { username: 'admin', password: adminPassword }, 200, 'POST', '');
    const maintenanceSession = maintenance.response.headers.get('set-cookie').split(';')[0];
    await request('/api/admin/license', undefined, 200, 'GET', maintenanceSession);
    await request('/api/products', undefined, 403, 'GET', maintenanceSession);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM audit_logs WHERE action='LICENSE_ACTIVATION_CLEARED'")).rows[0].count, 1);
  });

  await check('pre-login activation attempts are rate limited and admin can renew a cleared installation', async () => {
    await request('/api/license', { code: 'invalid-3' }, 400, 'POST', '');
    await request('/api/license', { code: 'invalid-4' }, 400, 'POST', '');
    await request('/api/license', { code: 'invalid-5' }, 429, 'POST', '');
    const reactivated = await request('/api/admin/license', { action: 'activate', code }, 200, 'POST', adminCookie);
    assert.equal(reactivated.data.status, 'active');
    await request('/api/products', undefined, 200, 'GET', adminCookie);
  });
}
