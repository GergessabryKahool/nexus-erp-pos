import {
  createHmac,
  randomUUID,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { query, transaction } from '@/lib/server/db';
import { memoryCache } from '@/lib/server/memory-cache';
import { LicenseConfigurationError, readLicensePublicKey, readLicensePrivateKey, readLicenseInstanceSecret } from './license-keys';
export { LicenseConfigurationError, readLicensePublicKey, readLicensePrivateKey, readLicenseInstanceSecret } from './license-keys';

const PRODUCT_ID = 'gerges-pos';
const MAX_CODE_LENGTH = 12_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FINGERPRINT = /^[0-9a-f]{64}$/;

export type LicenseClaims = {
  version: 1;
  product: typeof PRODUCT_ID;
  licenseId: string;
  instanceFingerprint: string;
  issuedAt: number;
  expiresAt: number;
};

export type LicenseVerification =
  | { status: 'active' | 'expired'; claims: LicenseClaims }
  | { status: 'invalid' | 'wrong_instance'; claims: null };

export class LicenseRequiredError extends Error {
  constructor() {
    super('هذا الموقع غير مفعّل حاليًا. تواصل مع مسؤول النظام لتفعيل الترخيص.');
  }
}

function canonicalBase64Url(value: string) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.toString('base64url') === value ? decoded : null;
}

export function installationFingerprint(installationId: string, secret: string) {
  if (!UUID.test(installationId) || secret.trim().length < 32) return null;
  return createHmac('sha256', secret.trim())
    .update('gerges-pos-license-instance-v1\0')
    .update(installationId.toLowerCase())
    .digest('hex');
}

export async function canIssueLicenses(): Promise<boolean> {
  const privKey = await readLicensePrivateKey();
  return Boolean(privKey);
}

export function verifyLicenseCode(
  code: unknown,
  key: KeyObject,
  expectedFingerprint: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): LicenseVerification {
  if (typeof code !== 'string' || code.length < 20 || code.length > MAX_CODE_LENGTH || !FINGERPRINT.test(expectedFingerprint)) {
    return { status: 'invalid', claims: null };
  }
  const parts = code.split('.');
  if (parts.length !== 2) return { status: 'invalid', claims: null };
  const payload = canonicalBase64Url(parts[0]);
  const signature = canonicalBase64Url(parts[1]);
  if (!payload || !signature || signature.length !== 64 || !verify(null, payload, key, signature)) {
    return { status: 'invalid', claims: null };
  }

  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
  } catch {
    return { status: 'invalid', claims: null };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 'invalid', claims: null };
  const raw = value as Record<string, unknown>;
  if (
    raw.version !== 1 ||
    raw.product !== PRODUCT_ID ||
    typeof raw.licenseId !== 'string' ||
    !UUID.test(raw.licenseId) ||
    typeof raw.instanceFingerprint !== 'string' ||
    !FINGERPRINT.test(raw.instanceFingerprint) ||
    !Number.isSafeInteger(raw.issuedAt) ||
    !Number.isSafeInteger(raw.expiresAt)
  ) {
    return { status: 'invalid', claims: null };
  }

  const claims: LicenseClaims = {
    version: 1,
    product: PRODUCT_ID,
    licenseId: raw.licenseId,
    instanceFingerprint: raw.instanceFingerprint,
    issuedAt: raw.issuedAt as number,
    expiresAt: raw.expiresAt as number,
  };

  if (claims.issuedAt > nowSeconds + 300 || claims.expiresAt <= claims.issuedAt) {
    return { status: 'invalid', claims: null };
  }
  if (claims.instanceFingerprint !== expectedFingerprint) {
    return { status: 'wrong_instance', claims: null };
  }
  return { status: claims.expiresAt <= nowSeconds ? 'expired' : 'active', claims };
}

export function invalidateLicenseCache(): void {
  memoryCache.invalidateTag('license');
}

export async function currentLicenseState() {
  return memoryCache.getOrSet('license:state', async () => {
    const row = (await query<{
      installationId: string;
      activationCode: string | null;
      enforcement: string | null;
    }>(
      'SELECT installation_id AS "installationId", activation_code AS "activationCode", enforcement FROM app_license_state WHERE singleton=true'
    )).rows[0];

    if (!row) throw new LicenseConfigurationError();

    let secret: string | null = null;
    let secretError = false;
    try {
      secret = await readLicenseInstanceSecret();
    } catch {
      secretError = true;
    }
    const fingerprint = installationFingerprint(row.installationId, secret || '');

    let key: KeyObject | null = null;
    let keyError = false;
    try {
      key = await readLicensePublicKey();
    } catch {
      keyError = true;
    }

    // Only the explicit 'off' setting disables enforcement; typos fail closed.
    const envEnforce = process.env.LICENSE_ENFORCEMENT?.trim().toLowerCase();
    if (envEnforce && !['off', 'required'].includes(envEnforce)) throw new LicenseConfigurationError();
    const enforced = envEnforce ? envEnforce === 'required' : row.enforcement !== 'off';

    const configured = Boolean(key && fingerprint);
    let status: 'configuration_required' | 'not_activated' | 'active' | 'expired' | 'invalid' | 'wrong_instance' = 'not_activated';
    let claims: LicenseClaims | null = null;

    if (keyError || secretError || (enforced && !configured)) {
      status = 'configuration_required';
    } else if (row.activationCode) {
      if (!configured) {
        status = 'configuration_required';
      } else {
        const result = verifyLicenseCode(row.activationCode, key!, fingerprint!);
        status = result.status;
        claims = result.claims;
      }
    }

    let hasPrivateKey = false;
    try { hasPrivateKey = Boolean(await readLicensePrivateKey()); } catch { /* Issuer configuration does not disable verification. */ }

    return {
      enforcement: enforced ? ('required' as const) : ('off' as const),
      enforcementLockedByEnv: Boolean(envEnforce),
      status,
      installationId: row.installationId,
      fingerprint,
      publicKeyConfigured: Boolean(key),
      instanceSecretConfigured: Boolean(fingerprint),
      activationPresent: Boolean(row.activationCode),
      canIssue: hasPrivateKey,
      license: claims ? { licenseId: claims.licenseId, issuedAt: claims.issuedAt, expiresAt: claims.expiresAt } : null,
    };
  }, process.env.VERCEL ? 2_000 : 30_000, 'license');
}

export async function issueLicenseCode(fingerprint: string, durationDays: number): Promise<string> {
  const cleanFingerprint = fingerprint.trim().toLowerCase();
  if (!FINGERPRINT.test(cleanFingerprint)) {
    throw new Error('VALIDATION:بصمة التثبيت غير صحيحة، يجب أن تكون 64 حرفاً بنظام hex.');
  }
  if (!Number.isSafeInteger(durationDays) || durationDays < 0 || durationDays > 36500) {
    throw new Error('VALIDATION:مدة الترخيص يجب أن تكون عدداً صحيحاً بين صفر و 36500 يوم.');
  }

  const privateKey = await readLicensePrivateKey();
  if (!privateKey) {
    throw new LicenseConfigurationError();
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  // durationDays <= 0 or 36500 means lifetime (100 years)
  const expiresAt = durationDays <= 0 || durationDays >= 36500
    ? issuedAt + 100 * 365 * 24 * 3600
    : issuedAt + Math.floor(durationDays * 24 * 3600);

  const claims: LicenseClaims = {
    version: 1,
    product: PRODUCT_ID,
    licenseId: randomUUID(),
    instanceFingerprint: cleanFingerprint,
    issuedAt,
    expiresAt,
  };

  const payload = Buffer.from(JSON.stringify(claims));
  const signature = sign(null, payload, privateKey);
  return `${payload.toString('base64url')}.${signature.toString('base64url')}`;
}

export async function setLicenseEnforcement(mode: 'off' | 'required', actorId: string | null) {
  await transaction(async client => {
    await client.query(
      'UPDATE app_license_state SET enforcement=$1, updated_by=$2, updated_at=now() WHERE singleton=true',
      [mode, actorId]
    );
    await client.query(
      `INSERT INTO audit_logs(user_id, action, entity_type, after_data)
       VALUES($1, 'LICENSE_ENFORCEMENT_CHANGED', 'system_license', $2::jsonb)`,
      [actorId, JSON.stringify({ enforcement: mode })]
    );
  });
  invalidateLicenseCache();
  return currentLicenseState();
}

export async function enforceApplicationLicense() {
  const state = await currentLicenseState();
  if (state.enforcement !== 'required') return;
  if (!state.publicKeyConfigured || !state.instanceSecretConfigured || state.status === 'configuration_required') {
    throw new LicenseConfigurationError();
  }
  if (state.status !== 'active' || !state.license || state.license.expiresAt <= Math.floor(Date.now() / 1000)) {
    throw new LicenseRequiredError();
  }
}
