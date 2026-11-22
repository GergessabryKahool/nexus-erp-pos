import assert from 'node:assert/strict';
import { createDecipheriv, createHash } from 'node:crypto';
import test from 'node:test';
import { trustedForwardedValue, trustedProxyHopCount } from '../src/lib/security/trusted-client-address';
import { authCookieOptions, shouldUseSecureCookie } from '../src/lib/security/cookies';
import { assertSameOrigin } from '../src/lib/server/http';
import { permanentPermissionCodesSql } from '../src/lib/server/effective-permissions';
import { encryptBackupPayload } from '../src/lib/server/backup';
import { parseEgyptianWalletSms } from '../src/lib/domain/wallet-validation';
import { acquireRealtimeSlot } from '../src/lib/server/realtime-events';
import { actions } from '../src/lib/server/actions';

test('trustedProxyHopCount and trustedForwardedValue enforce strict numeric hop bounds and rightmost hop selection', () => {
  for (const invalid of ['', '0', '-1', '11', '1abc', '2.5', undefined]) {
    assert.equal(trustedProxyHopCount(invalid), null);
    assert.equal(trustedForwardedValue('https', invalid), null);
    assert.equal(trustedForwardedValue('pos.example.com', invalid), null);
  }

  assert.equal(trustedProxyHopCount('1'), 1);
  assert.equal(trustedForwardedValue('http, https', '1'), 'https');
  assert.equal(trustedForwardedValue('evil.example.test, pos.example.com', '1'), 'pos.example.com');
  assert.equal(trustedForwardedValue('only-one-hop', '2'), null);
});

test('shouldUseSecureCookie defaults to secure in production and authCookieOptions enforces SameSite=Strict', () => {
  const prevHops = process.env.TRUSTED_PROXY_HOPS;
  try {
    delete process.env.TRUSTED_PROXY_HOPS;
    const httpReq = new Request('http://127.0.0.1:3000/api/auth/login', {
      headers: { 'x-forwarded-proto': 'https' },
    });
    assert.equal(shouldUseSecureCookie(httpReq, 'development'), false);
    assert.equal(shouldUseSecureCookie(httpReq, 'production'), true);

    const opts = authCookieOptions(new Request('https://pos.example.com/api/auth/login'), 3600);
    assert.equal(opts.httpOnly, true);
    assert.equal(opts.sameSite, 'strict');
    assert.equal(opts.secure, true);
    assert.equal(opts.path, '/');
    assert.equal(opts.maxAge, 3600);
  } finally {
    if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = prevHops;
  }
});

test('assertSameOrigin canonicalizes APP_BASE_URL host and rejects malformed Host values', () => {
  const prevBase = process.env.APP_BASE_URL;
  const prevHops = process.env.TRUSTED_PROXY_HOPS;
  try {
    delete process.env.TRUSTED_PROXY_HOPS;
    process.env.APP_BASE_URL = 'https://pos.example.com:8443/subpath';
    const valid = new Request('https://pos.example.com:8443/api/sales', {
      method: 'POST',
      headers: { origin: 'https://pos.example.com:8443', host: 'pos.example.com:8443' },
    });
    assert.doesNotThrow(() => assertSameOrigin(valid));

    process.env.APP_BASE_URL = '';
    for (const badHost of ['evil.com@pos.example.com', 'pos.example.com/path', 'pos.example.com?x=1']) {
      const badReq = new Request('https://pos.example.com/api/sales', {
        method: 'POST',
        headers: { origin: 'https://pos.example.com', host: badHost },
      });
      assert.throws(() => assertSameOrigin(badReq), /Invalid cross-site request/);
    }
  } finally {
    if (prevBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevBase;
    if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = prevHops;
  }
});

test('permanentPermissionCodesSql excludes temporary user_permission_grants', () => {
  const sql = permanentPermissionCodesSql('$1');
  assert.match(sql, /FROM user_roles ur/u);
  assert.match(sql, /JOIN permissions p/u);
  assert.doesNotMatch(sql, /user_permission_grants/u);
});

test('encryptBackupPayload fails closed on short BACKUP_ENCRYPTION_KEY and encrypts with a 32+ char key', () => {
  const prevKey = process.env.BACKUP_ENCRYPTION_KEY;
  try {
    process.env.BACKUP_ENCRYPTION_KEY = 'too-short-secret';
    assert.throws(
      () => encryptBackupPayload(Buffer.from('sensitive-backup-data')),
      /BACKUP_ENCRYPTION_KEY must be at least 32 characters/
    );

    const validSecret = '0123456789abcdef0123456789abcdef-strong-backup-key';
    process.env.BACKUP_ENCRYPTION_KEY = validSecret;
    const plaintext = Buffer.from('{"tables":{"users":[]}}', 'utf8');
    const out = encryptBackupPayload(plaintext);
    assert.equal(out.encrypted, true);
    assert.equal(out.buffer.subarray(0, 5).toString('utf8'), 'ZENC1');

    const iv = out.buffer.subarray(5, 17);
    const tag = out.buffer.subarray(17, 33);
    const ciphertext = out.buffer.subarray(33);
    const key = createHash('sha256').update(validSecret).digest();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    assert.deepEqual(decrypted, plaintext);
  } finally {
    if (prevKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = prevKey;
  }
});

test('parseEgyptianWalletSms extracts prefix-currency Arabic amounts with Vodafone Cash and InstaPay references', () => {
  const parsed = parseEgyptianWalletSms(
    'فودافون كاش: تم استلام ج.م 250.50 من رقم 01012345678 رقم العملية 987654321'
  );
  assert.equal(parsed.provider, 'VODAFONE_CASH');
  assert.equal(parsed.amount, 250.5);
  assert.equal(parsed.senderPhone, '01012345678');
  assert.equal(parsed.reference, '987654321');
});

test('acquireRealtimeSlot enforces per-user SSE stream limits and releases slots idempotently', () => {
  const userId = 'audit-sse-user-' + Date.now();
  const releases: Array<() => void> = [];
  for (let i = 0; i < 8; i++) {
    const release = acquireRealtimeSlot(userId);
    assert.equal(typeof release, 'function');
    releases.push(release!);
  }
  assert.equal(acquireRealtimeSlot(userId), null);
  releases[0]();
  releases[0](); // idempotent double release
  const extra = acquireRealtimeSlot(userId);
  assert.equal(typeof extra, 'function');
  extra!();
  for (let i = 1; i < releases.length; i++) releases[i]();
});

test('actions registry maintains 29 actions and reservation-cancel supports optional status', () => {
  assert.equal(Object.keys(actions).length, 29);
  const statusField = actions['reservation-cancel'].fields.find(field => field.key === 'status');
  assert.ok(statusField);
  assert.deepEqual(statusField.options, ['CONFIRMED', 'CANCELLED']);
  assert.equal(statusField.required, false);
});
