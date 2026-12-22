import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';

// This is invoked only by test-integration.mjs against its generated database.
export async function testUserGrantBoundaries({ request, check, database, main }) {
  const suffix = randomBytes(4).toString('hex');
  const password = randomBytes(24).toString('base64url');
  const makeUser = async (label, permissions) => {
    const username = `grant_${label}_${suffix}`;
    const user = (await request('/api/users', { username, password, email: `${username}@example.test`, displayName: label, branchId: main.id, permissions }, 201)).data;
    return { ...user, username };
  };
  const login = async user => request('/api/auth/login', { username: user.username, password });
  const userCookie = response => response.headers.get('set-cookie').split(';')[0];

  await check('user managers cannot disable or rewrite a target elevated by a live temporary permission', async () => {
    const manager = await makeUser('manager', ['backend.view', 'backend.users', 'users.view', 'users.manage', 'dashboard.view']);
    const target = await makeUser('target', ['dashboard.view']);
    const cookie = userCookie((await login(manager)).response);
    const grant = (await request('/api/admin/grants', { action: 'grant', userId: target.id, permission: 'system.admin', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), note: 'Temporary elevation boundary fixture' }, 201)).data;
    const before = (await database.query('SELECT active FROM users WHERE id=$1', [target.id])).rows[0];
    const listed = (await request('/api/users', undefined, 200, 'GET', cookie)).data.users.find(user => user.id === target.id);
    assert.ok(listed.effectivePermissions.includes('system.admin'));
    assert.ok(!listed.permissions.includes('system.admin'), 'Editing a base role must not accidentally persist a temporary elevation.');
    assert.equal(listed.canManage, false);
    await request(`/api/users/${target.id}`, { active: false }, 403, 'PATCH', cookie);
    await request(`/api/users/${target.id}`, { permissions: ['dashboard.view'] }, 403, 'PATCH', cookie);
    assert.deepEqual((await database.query('SELECT active FROM users WHERE id=$1', [target.id])).rows[0], before);
    assert.equal((await database.query('SELECT revoked_at FROM user_permission_grants WHERE id=$1', [grant.id])).rows[0].revoked_at, null);
    // Expiry restores the manager's legitimate control without a process restart.
    await database.query("UPDATE user_permission_grants SET starts_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1", [grant.id]);
    const expired = (await request('/api/users', undefined, 200, 'GET', cookie)).data.users.find(user => user.id === target.id);
    assert.equal(expired.canManage, true);
    assert.ok(!expired.effectivePermissions.includes('system.admin'));
    await request(`/api/users/${target.id}`, { active: false }, 200, 'PATCH', cookie);
    assert.equal((await database.query('SELECT active FROM users WHERE id=$1', [target.id])).rows[0].active, false);
  });

  await check('password login recognizes only currently live temporary administrator access and revocation applies to copied sessions', async () => {
    const target = await makeUser('login', ['dashboard.view']);
    const previous = (await database.query('SELECT device_enforcement FROM app_license_state WHERE singleton=true')).rows[0].device_enforcement;
    try {
      await database.query("UPDATE app_license_state SET device_enforcement='required' WHERE singleton=true");
      await request('/api/auth/login', { username: target.username, password }, 403);
      const grant = (await request('/api/admin/grants', { action: 'grant', userId: target.id, permission: 'system.admin', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), note: 'Temporary administrator sign-in fixture' }, 201)).data;
      const signedIn = await login(target);
      assert.equal(signedIn.data.isSystemAdmin, true);
      const cookie = userCookie(signedIn.response);
      const actor = (await request('/api/me', undefined, 200, 'GET', cookie)).data.actor;
      assert.ok(actor.permissions.includes('system.admin'));
      assert.equal(actor.branchId, null);
      await request('/api/admin/grants', { action: 'revoke', grantId: grant.id, reason: 'Verify immediate withdrawal' });
      await request('/api/me', undefined, 401, 'GET', cookie);
      await request('/api/auth/login', { username: target.username, password }, 403);
      await database.query("UPDATE user_permission_grants SET revoked_at=NULL,revoked_by=NULL,starts_at=now()+interval '1 hour',expires_at=now()+interval '2 hours' WHERE id=$1", [grant.id]);
      await request('/api/auth/login', { username: target.username, password }, 403);
      await database.query("UPDATE user_permission_grants SET starts_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1", [grant.id]);
      await request('/api/auth/login', { username: target.username, password }, 403);
    } finally {
      await database.query('UPDATE app_license_state SET device_enforcement=$1 WHERE singleton=true', [previous]);
    }
  });

  await check('user creation rejects malformed permission selections and de-duplicates valid permissions before saving', async () => {
    for (const permissions of [null, 'dashboard.view', ['dashboard.view', true]]) {
      await request('/api/users', { username: `grant_invalid_${suffix}`, password, displayName: 'Invalid grant selection', branchId: main.id, permissions }, 400);
    }
    assert.equal((await database.query('SELECT count(*)::int AS n FROM users WHERE username=$1', [`grant_invalid_${suffix}`])).rows[0].n, 0);
    for (const invalid of [{ email: 'invalid' }, { email: true }, { email: 'x'.repeat(255) + '@example.test' }, { displayName: 'x'.repeat(151) }]) {
      await request('/api/users', { username: `grant_invalid_${suffix}`, password, displayName: 'Invalid account field', branchId: main.id, permissions: ['dashboard.view'], ...invalid }, 400);
    }
    assert.equal((await database.query('SELECT count(*)::int AS n FROM users WHERE username=$1', [`grant_invalid_${suffix}`])).rows[0].n, 0);
    const user = await makeUser('duplicates', ['dashboard.view', 'dashboard.view']);
    const saved = (await database.query('SELECT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=$1', [user.id])).rows;
    assert.deepEqual(saved, [{ code: 'dashboard.view' }]);
  });

  await check('a catalog permission missing from the database rolls back user creation instead of silently dropping access', async () => {
    const syntheticCode = `missing_settings_tax_${suffix}`;
    const username = `grant_unconfigured_${suffix}`;
    try {
      await database.query("UPDATE permissions SET code=$1 WHERE code='settings.tax'", [syntheticCode]);
      await request('/api/users', { username, password, displayName: 'Missing database permission', branchId: main.id, permissions: ['settings.tax'] }, 400);
      assert.equal((await database.query('SELECT count(*)::int AS n FROM users WHERE username=$1', [username])).rows[0].n, 0);
      assert.equal((await database.query("SELECT count(*)::int AS n FROM roles WHERE name='Permissions: Missing database permission'")).rows[0].n, 0);
    } finally {
      await database.query("UPDATE permissions SET code='settings.tax' WHERE code=$1", [syntheticCode]);
    }
  });

  await check('profile edit and password session rotation retain the approved device binding and later device blocking revokes access', async () => {
    const target = await makeUser('device_profile', ['dashboard.view', 'backend.view']);
    const fingerprint = `profile-device-${suffix}`;
    const previous = (await database.query('SELECT device_enforcement FROM app_license_state WHERE singleton=true')).rows[0].device_enforcement;
    try {
      await request('/api/device/status', { fingerprint, deviceName: 'Profile rotation fixture', browser: 'Test', os: 'Test' });
      const device = (await database.query('SELECT id FROM authorized_devices WHERE device_fingerprint=$1', [fingerprint])).rows[0];
      await request('/api/admin/devices', { action: 'approve', deviceId: device.id, durationDays: 1 });
      await database.query("UPDATE app_license_state SET device_enforcement='required' WHERE singleton=true");
      const signedIn = await request('/api/auth/login', { username: target.username, password, deviceFingerprint: fingerprint });
      const originalCookie = userCookie(signedIn.response);
      const email = `${target.username}@example.test`;
      await request('/api/auth/password-reset/request', { email });
      const liveCodes = async () => Number((await database.query('SELECT count(*)::int AS n FROM password_reset_codes WHERE user_id=$1 AND used_at IS NULL AND expires_at>now()', [target.id])).rows[0].n);
      assert.equal(await liveCodes(), 1);
      const profile = await request('/api/account', { displayName: 'Changed profile', email, currentPassword: password }, 200, 'PATCH', originalCookie);
      // A display name change leaves credentials and the browser session intact.
      assert.equal(profile.response.headers.get('set-cookie'), null);
      const profileCookie = originalCookie;
      await request('/api/me', undefined, 200, 'GET', profileCookie);
      assert.equal((await request('/api/account', undefined, 200, 'GET', profileCookie)).data.displayName, 'Changed profile');
      assert.equal(await liveCodes(), 1, 'A display-name-only edit does not change recovery credentials.');
      const changedPassword = `${password}-changed`;
      const changed = await request('/api/account', { displayName: 'Changed profile', email, currentPassword: password, newPassword: changedPassword, confirmPassword: changedPassword }, 200, 'PATCH', profileCookie);
      const changedCookie = userCookie(changed.response);
      await request('/api/me', undefined, 200, 'GET', changedCookie);
      await request('/api/me', undefined, 401, 'GET', originalCookie);
      await request('/api/me', undefined, 401, 'GET', profileCookie);
      assert.equal(await liveCodes(), 0, 'Self-service password change consumes earlier OTPs.');
      await request('/api/auth/password-reset/request', { email });
      assert.equal(await liveCodes(), 1);
      const finalPassword = `${password}-backend`;
      const backend = await request('/api/admin/account-password', { currentPassword: changedPassword, newPassword: finalPassword }, 200, 'POST', changedCookie);
      const backendCookie = userCookie(backend.response);
      await request('/api/me', undefined, 200, 'GET', backendCookie);
      await request('/api/me', undefined, 401, 'GET', changedCookie);
      assert.equal(await liveCodes(), 0, 'Backend account password change consumes earlier OTPs.');
      await request('/api/admin/devices', { action: 'block', deviceId: device.id });
      await request('/api/me', undefined, 401, 'GET', backendCookie);
    } finally {
      await database.query('UPDATE app_license_state SET device_enforcement=$1 WHERE singleton=true', [previous]);
    }
  });

  await check('changing recovery email or an administrator password reset invalidates every previously issued live OTP', async () => {
    const target = await makeUser('old_otp', ['dashboard.view']);
    const oldEmail = `${target.username}@example.test`;
    const newEmail = `changed_${target.username}@example.test`;
    const cookie = userCookie((await login(target)).response);
    const liveCodes = async () => Number((await database.query('SELECT count(*)::int AS n FROM password_reset_codes WHERE user_id=$1 AND used_at IS NULL AND expires_at>now()', [target.id])).rows[0].n);
    await request('/api/auth/password-reset/request', { email: oldEmail });
    assert.equal(await liveCodes(), 1);
    await request('/api/account', { displayName: 'Updated recovery email', email: newEmail, currentPassword: password }, 200, 'PATCH', cookie);
    assert.equal(await liveCodes(), 0, 'Old-address OTPs must not survive an email change.');
    await request('/api/auth/password-reset/request', { email: newEmail });
    assert.equal(await liveCodes(), 1);
    const newPassword = `${password}-admin`;
    await request(`/api/users/${target.id}`, { password: newPassword }, 200, 'PATCH');
    assert.equal(await liveCodes(), 0, 'Admin reset consumes earlier OTPs.');
    await request('/api/auth/login', { username: target.username, password: newPassword });
    await request('/api/auth/login', { username: target.username, password }, 401);
  });

  await check('legacy short current passwords can be upgraded through backend account change without weakening new-password policy', async () => {
    const target = await makeUser('legacy_password', ['dashboard.view', 'backend.view']);
    // Existing installations may contain a valid pre-policy password. Seed its
    // hash only inside this runner's disposable database; new user APIs must
    // continue rejecting newly chosen passwords shorter than eight characters.
    const legacyPassword = 'Old1234';
    const salt = randomBytes(16).toString('base64url');
    const legacyHash = `scrypt$${salt}$${scryptSync(legacyPassword, salt, 64).toString('base64url')}`;
    await database.query('UPDATE users SET password_hash=$2 WHERE id=$1', [target.id, legacyHash]);
    const legacyLogin = await request('/api/auth/login', { username: target.username, password: legacyPassword });
    const oldCookie = userCookie(legacyLogin.response);
    await request('/api/me', undefined, 200, 'GET', oldCookie);
    const nextPassword = randomBytes(24).toString('base64url');
    await request('/api/admin/account-password', { currentPassword: 'incorrect', newPassword: nextPassword }, 400, 'POST', oldCookie);
    await request('/api/admin/account-password', { currentPassword: legacyPassword, newPassword: '1234567' }, 400, 'POST', oldCookie);
    assert.equal((await database.query('SELECT password_hash FROM users WHERE id=$1', [target.id])).rows[0].password_hash, legacyHash);
    const changed = await request('/api/admin/account-password', { currentPassword: legacyPassword, newPassword: nextPassword }, 200, 'POST', oldCookie);
    const newCookie = userCookie(changed.response);
    await request('/api/me', undefined, 200, 'GET', newCookie);
    await request('/api/me', undefined, 401, 'GET', oldCookie);
    await request('/api/auth/login', { username: target.username, password: legacyPassword }, 401);
    await request('/api/auth/login', { username: target.username, password: nextPassword });
    const storedHash = (await database.query('SELECT password_hash FROM users WHERE id=$1', [target.id])).rows[0].password_hash;
    assert.ok(storedHash.startsWith('scrypt$'));
    assert.notEqual(storedHash, legacyHash);
  });
}
