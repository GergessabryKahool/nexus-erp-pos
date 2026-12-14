import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { authenticateGoogleUser, registerWithEmailPassword } from '../src/lib/server/oauth-auth';
import { AuthenticationError } from '../src/lib/server/auth';

const oauthTestKid = 'account-state-test';
const oauthTestKeysPromise = (async () => {
  const keys = await generateKeyPair('RS256');
  const publicKey = await exportJWK(keys.publicKey);
  return { keys, publicKey };
})();

test('verified Google identities preserve disabled accounts and lockouts before writes', async () => {
  const oldPool = global.__gergesPool;
  const oldFetch = global.fetch;
  const oldClientId = process.env.GOOGLE_CLIENT_ID;
  const oldSecret = process.env.SESSION_SECRET;
  const clientId = 'account-state-test.apps.googleusercontent.com';
  const { keys, publicKey } = await oauthTestKeysPromise;
  const now = Math.floor(Date.now() / 1000);
  const credential = await new SignJWT({ email: 'fixture@gmail.com', email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: oauthTestKid })
    .setIssuer('https://accounts.google.com').setAudience(clientId)
    .setSubject('100000000000000000001').setIssuedAt(now).setExpirationTime(now + 3600)
    .sign(keys.privateKey);
  process.env.GOOGLE_CLIENT_ID = clientId;
  process.env.SESSION_SECRET = 'account-state-test-only-secret-at-least-thirty-two-characters';
  global.fetch = async input => {
    assert.equal(String(input), 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({ keys: [{ ...publicKey, kid: oauthTestKid, alg: 'RS256', use: 'sig' }] });
  };
  try {
    for (const linked of [true, false]) {
      for (const active of [true, false]) {
        const lockout = new Date(Date.now() + 15 * 60_000);
        const stored = {
          id: '11111111-1111-4111-8111-111111111111', username: 'fixture', email: 'fixture@gmail.com',
          display_name: 'Fixture', password_hash: 'fixture-hash', active,
          locked_until: active ? lockout : null,
        };
        const statements: string[] = [];
        const execute = async (sql: string) => {
          statements.push(sql);
          let rows: Record<string, unknown>[] = [];
          if (sql.includes('FROM oauth_identities i')) rows = linked ? [{ ...stored }] : [];
          else if (sql.includes('FROM users WHERE lower(email)')) rows = [{ ...stored }];
          else if (sql.includes('AS allowed')) rows = [{ allowed: true }];
          else if (sql.startsWith('UPDATE users SET failed_login_count')) stored.locked_until = null;
          return { rows, rowCount: rows.length };
        };
        global.__gergesPool = { query: execute } as unknown as Pool;
        // A rejected first attempt must not remove the lock for a second attempt.
        for (let attempt = 0; attempt < 2; attempt += 1) {
          await assert.rejects(authenticateGoogleUser({ credential }), AuthenticationError);
        }
        assert.equal(stored.locked_until, active ? lockout : null);
        assert.equal(statements.some(sql => /^\s*(?:INSERT|UPDATE|DELETE)\b/u.test(sql)), false);
      }
    }
  } finally {
    global.__gergesPool = oldPool;
    global.fetch = oldFetch;
    if (oldClientId === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = oldClientId;
    if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
  }
});

test('unlinked Google sign-in and email registration create 0-permission users while linked Google users open their existing account', async () => {
  const oldPool = global.__gergesPool;
  const oldFetch = global.fetch;
  const oldClientId = process.env.GOOGLE_CLIENT_ID;
  const oldSecret = process.env.SESSION_SECRET;
  const clientId = 'account-flow-test.apps.googleusercontent.com';
  const { keys, publicKey } = await oauthTestKeysPromise;
  const now = Math.floor(Date.now() / 1000);
  const signToken = (sub: string, email: string, name: string) =>
    new SignJWT({ email, email_verified: true, name })
      .setProtectedHeader({ alg: 'RS256', kid: oauthTestKid })
      .setIssuer('https://accounts.google.com')
      .setAudience(clientId)
      .setSubject(sub)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(keys.privateKey);

  process.env.GOOGLE_CLIENT_ID = clientId;
  process.env.SESSION_SECRET = 'account-flow-test-only-secret-at-least-thirty-two-characters';
  global.fetch = async input => {
    assert.equal(String(input), 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({ keys: [{ ...publicKey, kid: oauthTestKid, alg: 'RS256', use: 'sig' }] });
  };

  try {
    const newCredential = await signToken('google-new-sub', 'freshuser@gmail.com', 'Fresh Google User');
    const createdRoles: Array<{ code: string; description: string }> = [];
    const rolePermInserts: string[] = [];
    const oauthInserts: Array<[string, string]> = [];

    const createNewMockClient = () => ({
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.includes('SELECT id FROM branches')) return { rows: [{ id: 'branch-1' }], rowCount: 1 };
        if (sql.includes('INSERT INTO users(')) {
          return {
            rows: [{
              id: 'new-user-id', username: String(params[1]), email: String(params[2]),
              display_name: String(params[3]), password_hash: String(params[4]), active: true, locked_until: null,
            }],
            rowCount: 1,
          };
        }
        if (sql.includes('INSERT INTO roles(')) {
          createdRoles.push({ code: String(params[0]), description: sql });
          return { rows: [{ id: 'role-empty-id' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO role_permissions')) rolePermInserts.push(sql);
        if (sql.includes('INSERT INTO oauth_identities')) oauthInserts.push([String(params[0]), String(params[1])]);
        return { rows: [], rowCount: 0 };
      },
    });

    const queryForNewUser = async (sql: string) => {
      if (sql.includes('SELECT device_enforcement FROM app_license_state')) return { rows: [{ device_enforcement: 'off' }], rowCount: 1 };
      if (sql.includes('SELECT enforcement, status')) return { rows: [{ enforcement: 'off', status: 'active' }], rowCount: 1 };
      if (sql.includes('FROM app_license_state')) return { rows: [{ enforcement: 'off', status: 'active', device_enforcement: 'off' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    };

    global.__gergesPool = {
      query: queryForNewUser,
      connect: async () => {
        const c = createNewMockClient();
        return { query: c.query, release: () => {} };
      },
    } as unknown as Pool;

    const googleNew = await authenticateGoogleUser({ credential: newCredential });
    assert.equal(googleNew.registered, true);
    assert.equal(googleNew.isSystemAdmin, false);
    assert.equal(googleNew.user.email, 'freshuser@gmail.com');
    assert.equal(createdRoles.length, 1);
    assert.match(createdRoles[0].description, /No permissions until explicitly granted/);
    assert.equal(rolePermInserts.length, 0);
    assert.deepEqual(oauthInserts, [['google-new-sub', 'new-user-id']]);

    // Email registration also yields 0 permissions and non-admin user.
    const signupResult = await registerWithEmailPassword({
      name: 'Direct Signup User',
      email: 'direct@example.test',
      password: 'Valid-Password-123!',
    });
    assert.equal(signupResult.registered, true);
    assert.equal(signupResult.isSystemAdmin, false);
    assert.equal(rolePermInserts.length, 0);

    // Linked Google user opens their existing account without creating a new user.
    let userInserts = 0;
    const activatedDevices: string[] = [];
    const linkedCredential = await signToken('google-admin-sub', 'owner@gmail.com', 'Owner Admin');
    global.__gergesPool = {
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.includes('FROM oauth_identities i')) {
          return {
            rows: [{
              id: 'existing-admin-id', username: 'admin', email: 'owner@gmail.com',
              display_name: 'Owner', password_hash: 'admin-hash', active: true, locked_until: null,
            }],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM user_roles ur')) return { rows: [{ code: 'system.admin' }], rowCount: 1 };
        if (sql.includes('FROM authorized_devices WHERE device_fingerprint=$1 AND status=\'blocked\'')) return { rows: [], rowCount: 0 };
        if (sql.includes('INSERT INTO authorized_devices')) {
          activatedDevices.push(String(params[0]));
          return { rows: [{ id: 'dev-1' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO users(')) userInserts += 1;
        return { rows: [], rowCount: 0 };
      },
    } as unknown as Pool;

    const linkedLogin = await authenticateGoogleUser({ credential: linkedCredential, deviceFingerprint: 'DEV-1234-ABCD' });
    assert.equal(linkedLogin.registered, false);
    assert.equal(linkedLogin.isSystemAdmin, true);
    assert.equal(linkedLogin.user.id, 'existing-admin-id');
    assert.equal(userInserts, 0);
    assert.deepEqual(activatedDevices, ['DEV-1234-ABCD']);
  } finally {
    global.__gergesPool = oldPool;
    global.fetch = oldFetch;
    if (oldClientId === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = oldClientId;
    if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
  }
});
