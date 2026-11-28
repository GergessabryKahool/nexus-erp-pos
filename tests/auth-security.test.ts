import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { verifyGoogleIdToken, GoogleIdentityError } from '../src/lib/security/google-id-token';
import { assertAuthFields, authEmail, deviceFingerprintValue, passwordResetInput } from '../src/lib/security/auth-input';
import { createSession, readSession } from '../src/lib/security/session';
import { hashOtpCode, passwordResetEmailConfigured, sendPasswordResetOtpEmail } from '../src/lib/security/password-reset';
import { trustedClientAddress } from '../src/lib/security/trusted-client-address';
import { parseUserUpdateRequest } from '../src/lib/security/user-update';

process.env.SESSION_SECRET = 'unit-test-only-strong-session-secret-at-least-thirty-two-characters';
const clientId = 'unit-test-client.apps.googleusercontent.com';

test('Google credentials require a trusted RS256 signature, issuer, audience and live claims', async () => {
  const keys = await generateKeyPair('RS256');
  const otherKeys = await generateKeyPair('RS256');
  const publicKey = await exportJWK(keys.publicKey);
  const resolveKey = createLocalJWKSet({ keys: [{ ...publicKey, kid: 'trusted-key', alg: 'RS256', use: 'sig' }] });
  const now = Math.floor(Date.now() / 1000);
  const base = {
    iss: 'https://accounts.google.com', aud: clientId, sub: '100000000000000000000',
    iat: now, exp: now + 3600, email: 'owner@gmail.com', email_verified: true, name: 'Owner',
  };
  const sign = (claims: Record<string, unknown>, key = keys.privateKey) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'trusted-key' }).sign(key);
  const identity = await verifyGoogleIdToken(await sign(base), clientId, resolveKey);
  assert.deepEqual(identity, { subject: base.sub, email: base.email, name: 'Owner', authoritativeEmail: true });
  for (const override of [
    { aud: 'attacker.apps.googleusercontent.com' }, { iss: 'https://attacker.example' },
    { exp: now - 60 }, { iat: now + 600 }, { email_verified: false }, { email_verified: 'true' },
    { azp: 'attacker.apps.googleusercontent.com' }, { sub: '' }, { exp: undefined },
  ]) {
    await assert.rejects(verifyGoogleIdToken(await sign({ ...base, ...override }), clientId, resolveKey), GoogleIdentityError);
  }
  await assert.rejects(verifyGoogleIdToken(await sign(base, otherKeys.privateKey), clientId, resolveKey), GoogleIdentityError);
  await assert.rejects(verifyGoogleIdToken('not-a-jwt', clientId, resolveKey), GoogleIdentityError);
  await assert.rejects(verifyGoogleIdToken(await sign(base), '', resolveKey), GoogleIdentityError);
  const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(base)).toString('base64url')}.`;
  await assert.rejects(verifyGoogleIdToken(unsigned, clientId, resolveKey), GoogleIdentityError);

  const thirdParty = await verifyGoogleIdToken(await sign({ ...base, email: 'owner@example.com' }), clientId, resolveKey);
  assert.equal(thirdParty.authoritativeEmail, false);
  const workspace = await verifyGoogleIdToken(await sign({ ...base, email: 'owner@example.com', hd: 'example.com' }), clientId, resolveKey);
  assert.equal(workspace.authoritativeEmail, true);
});

test('auth DTOs reject unknown fields, invalid identifiers and ambiguous recovery methods', () => {
  assert.throws(() => assertAuthFields({ email: 'owner@gmail.com' }, ['credential', 'deviceFingerprint']));
  assert.throws(() => assertAuthFields({ name: 'Owner', role: 'SYSTEM_ADMIN' }, ['name']));
  assert.equal(authEmail(' Owner@GMAIL.com '), 'owner@gmail.com');
  for (const email of [null, true, 'a@b', 'a\r\n@b.com', 'a'.repeat(255) + '@b.com']) assert.throws(() => authEmail(email));
  assert.equal(deviceFingerprintValue('DEV-1234-ABCD'), 'DEV-1234-ABCD');
  for (const fingerprint of ['', 'short', 'a'.repeat(129), {}, 'DEV-abc\r\n']) assert.throws(() => deviceFingerprintValue(fingerprint));
  assert.equal(passwordResetInput({ email: 'owner@gmail.com', code: '123456', password: ' new-pass ' }).method, 'otp');
  assert.equal(passwordResetInput({ email: 'owner', recoveryKey: 'x'.repeat(32), password: ' new-pass ' }).method, 'master');
  assert.equal(passwordResetInput({ token: 'x'.repeat(43), password: ' new-pass ' }).method, 'token');
  for (const fields of [
    {}, { code: '123456', token: 'x'.repeat(43), email: 'owner@gmail.com' },
    { code: '12', email: 'owner@gmail.com' }, { recoveryKey: [] }, { token: 'bad' }, { token: 'x'.repeat(43), email: 'owner@gmail.com' },
  ]) assert.throws(() => passwordResetInput({ ...fields, password: 'new-pass' }));
});

test('signed session payloads enforce complete schemas and an eight-hour lifetime', () => {
  const valid = createSession('user-id', 'password-hash');
  const payload = readSession(valid.token)!;
  assert.ok(payload);
  const enrolled = createSession('user-id', 'password-hash', 'DEV-1234-ABCD');
  assert.equal(readSession(enrolled.token)?.deviceFingerprint, 'DEV-1234-ABCD');
  assert.throws(() => createSession('user-id', 'password-hash', 'bad'));
  const signed = (fields: Record<string, unknown>) => {
    const encoded = Buffer.from(JSON.stringify(fields)).toString('base64url');
    return `${encoded}.${createHmac('sha256', process.env.SESSION_SECRET!).update(encoded).digest('base64url')}`;
  };
  for (const override of [
    { sub: '' }, { sub: {} }, { nonce: undefined }, { nonce: 'bad' }, { credentialVersion: undefined },
    { exp: Math.floor(Date.now() / 1000) - 1 }, { exp: Date.now() }, { unexpected: true }, { deviceFingerprint: 'bad' },
  ]) assert.equal(readSession(signed({ ...payload, ...override })), null);
  assert.equal(readSession('x'.repeat(3000)), null);
});

test('reset email fails closed when unconfigured and OTP hashes require the server pepper', async () => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.PASSWORD_RESET_FROM;
  const previousSecret = process.env.SESSION_SECRET;
  const previousAuthSecret = process.env.AUTH_SECRET;
  const originalLog = console.log;
  const logs: unknown[][] = [];
  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.PASSWORD_RESET_FROM;
    console.log = (...args: unknown[]) => { logs.push(args); };
    assert.equal(passwordResetEmailConfigured(), false);
    await assert.rejects(sendPasswordResetOtpEmail('owner@example.com', 'Owner', '123456'), /not configured/);
    assert.equal(logs.length, 0);
    const first = hashOtpCode('123456');
    process.env.SESSION_SECRET = 'another-unit-test-only-session-pepper-at-least-thirty-two-characters';
    assert.notEqual(hashOtpCode('123456'), first);
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_SECRET;
    assert.throws(() => hashOtpCode('123456'), /at least 32/);
  } finally {
    console.log = originalLog;
    for (const [name, value] of Object.entries({ RESEND_API_KEY: previousKey, PASSWORD_RESET_FROM: previousFrom, SESSION_SECRET: previousSecret, AUTH_SECRET: previousAuthSecret })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test('proxy client parsing rejects malformed IPv6 and canonicalizes equivalent addresses', () => {
  assert.equal(trustedClientAddress('2001:0DB8:0:0:0:0:0:1', '1'), '2001:db8::1');
  assert.equal(trustedClientAddress('::ffff:192.0.2.1', '1'), '::ffff:c000:201');
  for (const value of ['::::', '1::2::3', '2001:db8:zz::1', '1:2:3:4:5:6:7:8:9', '999.1.2.3', 'a'.repeat(4097)]) {
    assert.equal(trustedClientAddress(value, '1'), null);
  }
});

test('user updates enforce strict field allow-lists and require permanent system.admin for password resets', () => {
  const actorId = '11111111-1111-4111-8111-111111111111';
  const targetId = '22222222-2222-4222-8222-222222222222';
  const permanentAdmin = { id: actorId, username: 'admin', displayName: 'Admin', branchId: null, permissions: ['system.admin', 'users.manage'] };
  const tempAdminWithoutPermanent = { id: actorId, username: 'temp', displayName: 'Temp', branchId: null, permissions: ['backend.users', 'users.manage'] };

  assert.throws(() => parseUserUpdateRequest({ active: true, role: 'admin' }, actorId, targetId, permanentAdmin), /Unknown input field/);
  assert.throws(() => parseUserUpdateRequest({ is_admin: true }, actorId, targetId, permanentAdmin), /Unknown input field/);
  assert.throws(() => parseUserUpdateRequest({ password: 'new-strong-password' }, actorId, targetId, tempAdminWithoutPermanent), /permanent administrators/);
  assert.equal(parseUserUpdateRequest({ password: 'new-strong-password' }, actorId, targetId, permanentAdmin).password, 'new-strong-password');
});
