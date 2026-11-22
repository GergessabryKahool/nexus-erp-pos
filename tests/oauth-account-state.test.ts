import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { authenticateGoogleUser } from '../src/lib/server/oauth-auth';
import { AuthenticationError } from '../src/lib/server/auth';

test('verified Google identities preserve disabled accounts and lockouts before writes', async () => {
  const oldPool = global.__nexusPool;
  const oldFetch = global.fetch;
  const oldClientId = process.env.GOOGLE_CLIENT_ID;
  const oldSecret = process.env.SESSION_SECRET;
  const clientId = 'account-state-test.apps.googleusercontent.com';
  const keys = await generateKeyPair('RS256');
  const publicKey = await exportJWK(keys.publicKey);
  const now = Math.floor(Date.now() / 1000);
  const credential = await new SignJWT({ email: 'fixture@gmail.com', email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: 'account-state-test' })
    .setIssuer('https://accounts.google.com').setAudience(clientId)
    .setSubject('100000000000000000001').setIssuedAt(now).setExpirationTime(now + 3600)
    .sign(keys.privateKey);
  process.env.GOOGLE_CLIENT_ID = clientId;
  process.env.SESSION_SECRET = 'account-state-test-only-secret-at-least-thirty-two-characters';
  global.fetch = async input => {
    assert.equal(String(input), 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({ keys: [{ ...publicKey, kid: 'account-state-test', alg: 'RS256', use: 'sig' }] });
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
        global.__nexusPool = { query: execute } as unknown as Pool;
        // A rejected first attempt must not remove the lock for a second attempt.
        for (let attempt = 0; attempt < 2; attempt += 1) {
          await assert.rejects(authenticateGoogleUser({ credential }), AuthenticationError);
        }
        assert.equal(stored.locked_until, active ? lockout : null);
        assert.equal(statements.some(sql => /^\s*(?:INSERT|UPDATE|DELETE)\b/u.test(sql)), false);
      }
    }
  } finally {
    global.__nexusPool = oldPool;
    global.fetch = oldFetch;
    if (oldClientId === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = oldClientId;
    if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
  }
});
