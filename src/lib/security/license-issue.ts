import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { currentLicenseState, LicenseConfigurationError } from '@/lib/security/license';
import { activateLicenseCode } from '@/lib/security/license-activation';

const PRODUCT_ID = 'nexus-erp-pos';

export async function readLicensePrivateKey(): Promise<KeyObject | null> {
  const pemInline = process.env.LICENSE_PRIVATE_KEY_PEM?.trim();
  const pemPath = process.env.LICENSE_PRIVATE_KEY_PATH?.trim();
  if (!pemInline && !pemPath) return null;
  try {
    const pem = pemPath ? await readFile(pemPath, 'utf8') : pemInline!.replaceAll('\\n', '\n');
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Wrong license key type.');
    return key;
  } catch {
    throw new LicenseConfigurationError();
  }
}

export async function canIssueLicenses(): Promise<boolean> {
  try {
    const key = await readLicensePrivateKey();
    return key !== null;
  } catch {
    return false;
  }
}

export async function issueAndActivateLicense(actorId: string, durationDays: number) {
  const privateKey = await readLicensePrivateKey();
  if (!privateKey) throw new Error('المفتاح الخاص للترخيص غير متوفر. لا يمكن إصدار تراخيص من لوحة التحكم.');

  const state = await currentLicenseState();
  if (!state.fingerprint || !state.publicKeyConfigured || !state.instanceSecretConfigured) throw new LicenseConfigurationError();

  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + durationDays * 86_400;
  const claims = {
    version: 1 as const,
    product: PRODUCT_ID,
    licenseId: randomUUID(),
    instanceFingerprint: state.fingerprint,
    issuedAt,
    expiresAt,
  };

  const payload = Buffer.from(JSON.stringify(claims));
  const signature = sign(null, payload, privateKey);
  const code = `${payload.toString('base64url')}.${signature.toString('base64url')}`;

  return activateLicenseCode(code, actorId, 'admin');
}
