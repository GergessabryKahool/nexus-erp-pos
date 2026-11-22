import { createHash } from 'node:crypto';
import { transaction } from '@/lib/server/db';
import { currentLicenseState, invalidateLicenseCache, LicenseConfigurationError, readLicensePublicKey, verifyLicenseCode } from '@/lib/security/license';

export class LicenseAlreadyActiveError extends Error {
  constructor() { super('هذا التثبيت مفعّل بالفعل.'); }
}

export async function activateLicenseCode(codeInput: unknown, actorId: string | null, source: 'admin' | 'pre-login', preventActiveReplacement = false) {
  if (typeof codeInput !== 'string' || codeInput.trim().length < 20 || codeInput.trim().length > 12_000) {
    throw new Error('VALIDATION:أدخل كود تفعيل صالحًا.');
  }
  const code = codeInput.trim();
  const state = await currentLicenseState();
  if (!state.fingerprint || !state.publicKeyConfigured || !state.instanceSecretConfigured) throw new LicenseConfigurationError();
  const publicKey = await readLicensePublicKey();
  if (!publicKey) throw new LicenseConfigurationError();
  const verified = verifyLicenseCode(code, publicKey, state.fingerprint);
  if (verified.status !== 'active' || !verified.claims) throw new Error('VALIDATION:كود التفعيل غير صالح أو لا يخص هذا التثبيت.');

  await transaction(async client => {
    await client.query('SELECT singleton FROM app_license_state WHERE singleton=true FOR UPDATE');
    const existing = (await client.query<{ activation_code: string | null }>(
      'SELECT activation_code FROM app_license_state WHERE singleton=true'
    )).rows[0]?.activation_code;
    if (preventActiveReplacement && existing && verifyLicenseCode(existing, publicKey, state.fingerprint!).status === 'active') {
      throw new LicenseAlreadyActiveError();
    }
    await client.query('UPDATE app_license_state SET activation_code=$1,updated_by=$2,activated_at=now(),updated_at=now() WHERE singleton=true', [code, actorId]);
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data)
      VALUES($1,'LICENSE_ACTIVATED','system_license',$2,$3::jsonb,$4::jsonb)`, [
      actorId,
      verified.claims.licenseId,
      JSON.stringify(existing ? { codeHash: createHash('sha256').update(existing).digest('hex') } : null),
      JSON.stringify({
        licenseId: verified.claims.licenseId,
        expiresAt: new Date(verified.claims.expiresAt * 1000).toISOString(),
        codeHash: createHash('sha256').update(code).digest('hex'),
        source,
      })
    ]);
  });
  invalidateLicenseCache();
  return currentLicenseState();
}
