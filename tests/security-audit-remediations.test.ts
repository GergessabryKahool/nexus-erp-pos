import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AuthorizationError, type Actor } from '../src/lib/server/auth';
import { assistantStatusPayload, handleAssistantQuery } from '../src/lib/server/assistant';
import { verifyGoogleIdToken, GoogleIdentityError } from '../src/lib/security/google-id-token';
import { authenticateGoogleUser } from '../src/lib/server/oauth-auth';
import { settleRestaurantOrder } from '../src/lib/domain/restaurant';
import { receiveCarrierWebhook } from '../src/lib/server/carrier-webhook';
import { POST as postCustomerAuth } from '../src/app/api/customer/auth/route';
import { POST as postCustomerAccount } from '../src/app/api/customer/account/route';
import { POST as postUnsubscribe } from '../src/app/api/marketing/unsubscribe/route';
import { GET as getPublicOrder } from '../src/app/api/public/orders/[token]/route';
import { submitCustomerReview } from '../src/lib/server/customer-portal';
import { readUnsubscribeToken, unsubscribeToken } from '../src/lib/security/unsubscribe';
import { escapeCsvCell, reportCsv } from '../src/lib/report-rows';

process.env.SESSION_SECRET = 'security-remediation-test-secret-at-least-thirty-two-chars';

const sampleUuid = '11111111-1111-4111-8111-111111111111';
const staffActor: Actor = {
  id: '22222222-2222-4222-8222-222222222222',
  branchId: sampleUuid,
  username: 'staff_user',
  displayName: 'Staff User',
  permissions: ['support.create'],
};

type SqlCall = { sql: string; values: unknown[] };

async function withMockPool(
  handler: (sql: string, values: unknown[]) => Record<string, unknown>[],
  work: (calls: SqlCall[]) => Promise<void>,
) {
  const previousPool = global.__gergesPool;
  const calls: SqlCall[] = [];
  const execute = async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    const rows = handler(sql, values);
    return { rows, rowCount: rows.length };
  };
  global.__gergesPool = {
    query: execute,
    connect: async () => ({ query: execute, release() {} }),
  } as unknown as Pool;
  try {
    await work(calls);
  } finally {
    global.__gergesPool = previousPool;
  }
}

test('unauthenticated assistant queries never invoke external Gemini API and GET masks hasGeminiKey', async () => {
  const oldFetch = globalThis.fetch;
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'unit-test-gemini-secret-key';
  let externalProviderCalls = 0;

  globalThis.fetch = async (input) => {
    if (String(input).includes('generativelanguage.googleapis.com')) {
      externalProviderCalls += 1;
      return Response.json({ candidates: [{ content: { parts: [{ text: 'Authenticated AI guidance' }] } }] });
    }
    throw new Error(`Unexpected fetch: ${String(input)}`);
  };

  try {
    await withMockPool(() => [{ count: '0', total: '0' }], async () => {
      const anonymousReply = await handleAssistantQuery({ message: 'كيف أستخدم اختصارات لوحة المفاتيح؟' }, null);
      assert.equal(externalProviderCalls, 0);
      assert.match(anonymousReply.reply, /تسجيل الدخول/u);

      const authenticatedReply = await handleAssistantQuery({ message: 'كيف أستخدم اختصارات لوحة المفاتيح؟' }, staffActor);
      assert.equal(externalProviderCalls, 1);
      assert.equal(authenticatedReply.reply, 'Authenticated AI guidance');

      const anonStatus = await assistantStatusPayload(null);
      assert.equal(anonStatus.actor, null);
      assert.equal(anonStatus.hasGeminiKey, false);

      const authStatus = await assistantStatusPayload(staffActor);
      assert.equal(authStatus.hasGeminiKey, true);
    });
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  }
});

test('Google ID token verification enforces exact hosted-domain (hd) match against email domain', async () => {
  const keys = await generateKeyPair('RS256');
  const publicKey = await exportJWK(keys.publicKey);
  const resolveKey = createLocalJWKSet({ keys: [{ ...publicKey, kid: 'hd-key', alg: 'RS256', use: 'sig' }] });
  const clientId = 'hd-check.apps.googleusercontent.com';
  const now = Math.floor(Date.now() / 1000);
  const sign = (claims: Record<string, unknown>) =>
    new SignJWT({
      iss: 'https://accounts.google.com',
      aud: clientId,
      sub: '90000000000000000001',
      iat: now,
      exp: now + 3600,
      email_verified: true,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'hd-key' })
      .sign(keys.privateKey);

  // Foreign Google Workspace domain claiming a victim domain email must NOT be authoritative.
  const mismatchedHd = await verifyGoogleIdToken(
    await sign({ email: 'admin@victim-corp.example', hd: 'attacker-workspace.example' }),
    clientId,
    resolveKey,
  );
  assert.equal(mismatchedHd.authoritativeEmail, false);

  // Matching Workspace domain (case-insensitive) is authoritative.
  const matchingHd = await verifyGoogleIdToken(
    await sign({ email: 'admin@Enterprise.Example', hd: 'enterprise.example' }),
    clientId,
    resolveKey,
  );
  assert.equal(matchingHd.authoritativeEmail, true);

  // Consumer googlemail.com without hd is authoritative, but gmail.com with foreign hd is not.
  const googleMail = await verifyGoogleIdToken(
    await sign({ email: 'owner@googlemail.com' }),
    clientId,
    resolveKey,
  );
  assert.equal(googleMail.authoritativeEmail, true);

  const gmailWithForeignHd = await verifyGoogleIdToken(
    await sign({ email: 'owner@gmail.com', hd: 'foreign.example' }),
    clientId,
    resolveKey,
  );
  assert.equal(gmailWithForeignHd.authoritativeEmail, false);

  // Empty or non-string hd claims are rejected.
  for (const invalidHd of ['', '   ', 123, null]) {
    await assert.rejects(
      verifyGoogleIdToken(await sign({ email: 'owner@example.com', hd: invalidHd }), clientId, resolveKey),
      GoogleIdentityError,
    );
  }
});

test('Google OAuth writes blocked-device attempts to audit_logs.after_data and records LOGIN_SUCCEEDED', async () => {
  const oldFetch = globalThis.fetch;
  const oldClientId = process.env.GOOGLE_CLIENT_ID;
  const clientId = 'oauth-audit.apps.googleusercontent.com';
  const keys = await generateKeyPair('RS256');
  const publicKey = await exportJWK(keys.publicKey);
  const now = Math.floor(Date.now() / 1000);
  const credential = await new SignJWT({
    email: 'admin@gmail.com',
    email_verified: true,
    name: 'System Admin',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'oauth-audit-kid' })
    .setIssuer('https://accounts.google.com')
    .setAudience(clientId)
    .setSubject('google-admin-audit-sub')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(keys.privateKey);

  process.env.GOOGLE_CLIENT_ID = clientId;
  globalThis.fetch = async () =>
    Response.json({ keys: [{ ...publicKey, kid: 'oauth-audit-kid', alg: 'RS256', use: 'sig' }] });

  try {
    // Case 1: Blocked admin device logs to audit_logs.after_data (not invalid metadata column) and denies login.
    await withMockPool((sql) => {
      if (sql.includes('FROM oauth_identities i')) {
        return [{
          id: sampleUuid,
          username: 'admin',
          email: 'admin@gmail.com',
          display_name: 'Admin',
          password_hash: 'scrypt$fixture',
          active: true,
          locked_until: null,
        }];
      }
      if (sql.includes('FROM user_roles ur')) return [{ code: 'system.admin' }];
      if (sql.includes("FROM authorized_devices WHERE device_fingerprint=$1 AND status='blocked'")) {
        return [{ id: '99999999-9999-4999-8999-999999999999' }];
      }
      return [];
    }, async (calls) => {
      await assert.rejects(
        authenticateGoogleUser({ credential, deviceFingerprint: 'DEV-BLOCKED-9999' }),
        AuthorizationError,
      );
      const blockedAudit = calls.find(call => call.sql.includes('DEVICE_BLOCKED_LOGIN_ATTEMPT'));
      assert.ok(blockedAudit, 'Expected DEVICE_BLOCKED_LOGIN_ATTEMPT audit insert');
      assert.match(blockedAudit.sql, /\bafter_data\b/);
      assert.equal(blockedAudit.sql.includes('metadata'), false);
      assert.match(blockedAudit.sql, /'authorized_device'/);
    });

    // Case 2: Allowed admin device logs LOGIN_SUCCEEDED in audit_logs.
    await withMockPool((sql) => {
      if (sql.includes('FROM oauth_identities i')) {
        return [{
          id: sampleUuid,
          username: 'admin',
          email: 'admin@gmail.com',
          display_name: 'Admin',
          password_hash: 'scrypt$fixture',
          active: true,
          locked_until: null,
        }];
      }
      if (sql.includes('FROM user_roles ur')) return [{ code: 'system.admin' }];
      return [];
    }, async (calls) => {
      const result = await authenticateGoogleUser({ credential, deviceFingerprint: 'DEV-ALLOWED-1234' });
      assert.equal(result.ok, true);
      const successAudit = calls.find(call => call.sql.includes('LOGIN_SUCCEEDED'));
      assert.ok(successAudit, 'Expected LOGIN_SUCCEEDED audit insert for Google sign-in');
    });
  } finally {
    globalThis.fetch = oldFetch;
    if (oldClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = oldClientId;
  }
});

test('restaurant settlement enforces strict DTO allow-lists, UUID validation, and bounded payment references before DB access', async () => {
  await withMockPool(() => [], async (calls) => {
    const invalidPayloads: Record<string, unknown>[] = [
      { payments: [] },
      { payments: Array.from({ length: 11 }, () => ({ method: 'CASH', amount: 10 })) },
      { payments: [{ method: 'CASH', amount: 10 }], unexpectedOverride: true },
      { payments: [{ method: 'CASH', amount: 10, verified: true }] },
      { payments: [{ method: 'GIFT', amount: 10, reference: 12345 as unknown as string }] },
      { payments: [{ method: 'CARD', amount: 10, reference: 'R'.repeat(257) }] },
      { payments: [{ method: 'BITCOIN', amount: 10 }] },
      { payments: [{ method: 'CARD', amount: 0 }] },
      { shiftId: 'not-a-uuid', payments: [{ method: 'CARD', amount: 25 }] },
      { customerId: 'not-a-uuid', payments: [{ method: 'CARD', amount: 25 }] },
      { requestKey: 'not-a-uuid', payments: [{ method: 'CARD', amount: 25 }] },
      { tipTotal: 100_000_000_000, payments: [{ method: 'CARD', amount: 25 }] },
    ];

    for (const payload of invalidPayloads) {
      await assert.rejects(settleRestaurantOrder(sampleUuid, payload, staffActor));
    }
    assert.equal(calls.length, 0, 'Malformed settlement DTOs must fail before touching PostgreSQL');
  });
});

test('carrier webhook throttles unauthenticated flood attempts before secret comparison', async () => {
  const oldSecret = process.env.TURBO_WEBHOOK_SECRET;
  const oldHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TURBO_WEBHOOK_SECRET = 'carrier-webhook-secret-at-least-32-chars!!';
  process.env.TRUSTED_PROXY_HOPS = '1';

  try {
    await withMockPool((sql) => {
      if (sql.includes('INSERT INTO request_rate_limits')) return [{ request_count: 999 }];
      return [];
    }, async (calls) => {
      const response = await receiveCarrierWebhook(
        new Request('http://localhost:3000/api/webhooks/turbo', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.42',
            'x-webhook-secret': 'wrong-secret',
          },
          body: JSON.stringify({ trackingNumber: '123' }),
        }),
      );
      assert.equal(response.status, 429);
      assert.equal(response.headers.get('Retry-After'), '60');
      assert.ok(calls.some(call => call.values[0] === 'turbo.webhook.attempt'));
    });
  } finally {
    if (oldSecret === undefined) delete process.env.TURBO_WEBHOOK_SECRET;
    else process.env.TURBO_WEBHOOK_SECRET = oldSecret;
    if (oldHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = oldHops;
  }
});

test('customer portal auth & account endpoints enforce rate limits, strict fields, and strict UUID format', async () => {
  // 1. Customer OTP request returns 429 when IP/phone quota is exhausted (preventing phone enumeration floods).
  await withMockPool((sql) => {
    if (sql.includes('FROM app_license_state')) return [{ enforcement: 'off', status: 'active' }];
    if (sql.includes('INSERT INTO request_rate_limits')) return [{ request_count: 999 }];
    return [];
  }, async () => {
    const res = await postCustomerAuth(
      new Request('http://localhost:3000/api/customer/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'localhost:3000', origin: 'http://localhost:3000' },
        body: JSON.stringify({ action: 'request', phone: '+201012345678' }),
      }),
    );
    assert.equal(res.status, 429);
  });

  // 2. Customer account POST rejects unknown mass-assignment fields with 400.
  const validCustomerToken = 'c'.repeat(43);
  await withMockPool((sql) => {
    if (sql.includes('FROM app_license_state')) return [{ enforcement: 'off', status: 'active' }];
    if (sql.includes('FROM customer_sessions')) return [{ id: sampleUuid, phone_normalized: '+201012345678' }];
    if (sql.includes('INSERT INTO request_rate_limits')) return [{ request_count: 1 }];
    return [];
  }, async () => {
    const res = await postCustomerAccount(
      new Request('http://localhost:3000/api/customer/account', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          cookie: `gerges_customer=${validCustomerToken}`,
        },
        body: JSON.stringify({ action: 'link-gift-card', code: 'GIFT-1234-5678-9012', balanceOverride: 5000 }),
      }),
    );
    assert.equal(res.status, 400);
  });

  // 3. submitCustomerReview rejects malformed 36-char hyphen strings before SQL execution.
  await withMockPool(() => [], async (calls) => {
    await assert.rejects(
      submitCustomerReview(sampleUuid, '------------------------------------', 5, 'Great'),
      /الفاتورة غير صحيحة/u,
    );
    assert.equal(calls.length, 0);
  });
});

test('unsubscribe tokens enforce maximum length bounds and strict UUID structure', () => {
  const validId = '123e4567-e89b-12d3-a456-426614174000';
  const validToken = unsubscribeToken(validId);
  assert.equal(readUnsubscribeToken(validToken), validId);

  // Oversized token rejected immediately before HMAC calculation.
  assert.equal(readUnsubscribeToken('a'.repeat(300) + '.sig'), null);

  // Validly signed non-UUID 36-character hyphenated payload must be rejected.
  const forgedPayload = Buffer.from('------------------------------------').toString('base64url');
  const forgedSig = createHmac('sha256', process.env.SESSION_SECRET!)
    .update(`unsubscribe:${forgedPayload}`)
    .digest('base64url');
  assert.equal(readUnsubscribeToken(`${forgedPayload}.${forgedSig}`), null);
});

test('public order tracking and marketing unsubscribe endpoints enforce per-IP rate quotas', async () => {
  await withMockPool((sql) => {
    if (sql.includes('FROM app_license_state')) return [{ enforcement: 'off', status: 'active' }];
    if (sql.includes('INSERT INTO request_rate_limits')) return [{ request_count: 999 }];
    return [];
  }, async () => {
    const orderRes = await getPublicOrder(
      new Request('http://localhost:3000/api/public/orders/tok123'),
      { params: Promise.resolve({ token: 'tok123' }) },
    );
    assert.equal(orderRes.status, 429);

    const unsubRes = await postUnsubscribe(
      new Request('http://localhost:3000/api/marketing/unsubscribe?token=abc', { method: 'POST' }),
    );
    assert.equal(unsubRes.status, 429);
  });
});

test('CSV cell escaping neutralizes leading whitespace and newline-prefixed spreadsheet formulas', () => {
  for (const dangerous of [
    '=CMD()',
    '+SUM(A1:A2)',
    '-10+20',
    '@SUM(1,2)',
    '   =HYPERLINK("http://evil.example")',
    '\t=1+1',
    '\n=1+1',
    '\r\n+1+1',
    '  \t @IMPORTXML()',
  ]) {
    const escaped = escapeCsvCell(dangerous);
    assert.ok(escaped.startsWith('"\''), `Expected formula neutralization for ${JSON.stringify(dangerous)}, got ${escaped}`);
  }

  // Normal Arabic/English strings and positive numbers remain untouched.
  assert.equal(escapeCsvCell('منتج عادي'), '"منتج عادي"');
  assert.equal(escapeCsvCell('125.50'), '"125.50"');
  const csv = reportCsv(['item'], [{ item: '  =1+2' }], k => k);
  assert.match(csv, /"' {2}=1\+2"/);
});
