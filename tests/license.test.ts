import { generateKeyPairSync, randomUUID, sign, type KeyObject } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installationFingerprint, verifyLicenseCode } from '@/lib/security/license';

function code(claims: Record<string, unknown>, privateKey: KeyObject) {
  const payload = Buffer.from(JSON.stringify(claims));
  return `${payload.toString('base64url')}.${sign(null, payload, privateKey).toString('base64url')}`;
}

test('offline signed license is installation-bound and respects its expiration', () => {
  const pair = generateKeyPairSync('ed25519');
  const installId = randomUUID();
  const fingerprint = installationFingerprint(installId, 'a'.repeat(48));
  assert.ok(fingerprint);
  const now = 2_000_000_000;
  const claims = { version: 1, product: 'nexus-erp-pos', licenseId: randomUUID(), instanceFingerprint: fingerprint, issuedAt: now - 60, expiresAt: now + 60 };
  const signed = code(claims, pair.privateKey);
  assert.equal(verifyLicenseCode(signed, pair.publicKey, fingerprint, now).status, 'active');
  assert.equal(verifyLicenseCode(signed, pair.publicKey, 'b'.repeat(64), now).status, 'wrong_instance');
  assert.equal(verifyLicenseCode(code({ ...claims, expiresAt: now - 1 }, pair.privateKey), pair.publicKey, fingerprint, now).status, 'expired');
  assert.equal(verifyLicenseCode(signed, generateKeyPairSync('ed25519').publicKey, fingerprint, now).status, 'invalid');
  assert.equal(verifyLicenseCode(`${signed}x`, pair.publicKey, fingerprint, now).status, 'invalid');
});

test('installation fingerprint needs a valid installation id and a long secret', () => {
  assert.equal(installationFingerprint('invalid', 'a'.repeat(48)), null);
  assert.equal(installationFingerprint(randomUUID(), 'short'), null);
});
