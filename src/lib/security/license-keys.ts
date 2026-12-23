import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { query } from '@/lib/server/db';

export class LicenseConfigurationError extends Error {
  constructor() { super('إعداد التفعيل على الخادم غير مكتمل. تواصل مع مسؤول النظام.'); }
}

function normalizePem(raw: string): string {
  let text = raw.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }
  return text.replaceAll('\\r\\n', '\n').replaceAll('\\n', '\n').replaceAll('\r\n', '\n');
}

async function configuredPem(kind: 'PUBLIC' | 'PRIVATE'): Promise<string | null> {
  const inline = process.env[`LICENSE_${kind}_KEY_PEM`]?.trim();
  const path = process.env[`LICENSE_${kind}_KEY_PATH`]?.trim();
  if (!inline && !path) return null;
  try { return normalizePem(path ? await readFile(path, 'utf8') : inline!); }
  catch { throw new LicenseConfigurationError(); }
}

/** License verification may read an existing installation's public trust anchor. */
const strictProductionAnchors = () =>
  process.env.NODE_ENV === 'production' && process.env.ALLOW_DB_LICENSE_KEYS !== 'true';

export async function readLicensePublicKey(): Promise<KeyObject | null> {
  const configured = await configuredPem('PUBLIC');
  if (!configured && strictProductionAnchors()) throw new LicenseConfigurationError();
  const pem = configured ?? (await query<{ public_key: string | null }>(
    'SELECT public_key FROM app_license_state WHERE singleton=true',
  )).rows[0]?.public_key;
  if (!pem) return null;
  try {
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new LicenseConfigurationError();
    return key;
  } catch { throw new LicenseConfigurationError(); }
}

/** Issuing licenses requires an explicitly provisioned issuer secret, never a database fallback. */
export async function readLicensePrivateKey(): Promise<KeyObject | null> {
  const pem = await configuredPem('PRIVATE');
  if (!pem) return null;
  try {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new LicenseConfigurationError();
    return key;
  } catch { throw new LicenseConfigurationError(); }
}

export async function readLicenseInstanceSecret(): Promise<string> {
  const direct = process.env.LICENSE_INSTANCE_SECRET?.trim();
  const path = process.env.LICENSE_INSTANCE_SECRET_PATH?.trim();
  if (direct || path) {
    try {
      const secret = direct || (await readFile(path!, 'utf8')).trim();
      if (secret.length < 32) throw new LicenseConfigurationError();
      return secret;
    } catch { throw new LicenseConfigurationError(); }
  }
  if (strictProductionAnchors()) throw new LicenseConfigurationError();
  const row = (await query<{ instance_secret: string | null }>(
    'SELECT instance_secret FROM app_license_state WHERE singleton=true',
  )).rows[0];
  const secret = row?.instance_secret?.trim();
  if (!secret || secret.length < 32) throw new LicenseConfigurationError();
  return secret;
}
