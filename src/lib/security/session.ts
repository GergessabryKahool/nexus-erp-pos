import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { signingSecret } from './signing-secret';

export const SESSION_COOKIE = 'gerges_session';
const MAX_AGE_SECONDS = 60 * 60 * 8;

export type SessionPayload = { sub: string; exp: number; nonce: string; credentialVersion: string; deviceFingerprint?: string };
export const credentialVersion = (passwordHash: string) => createHash('sha256').update(passwordHash).digest('hex');

function sign(encoded: string) {
  return createHmac('sha256', signingSecret()).update(encoded).digest('base64url');
}

export function createSession(
  userId: string,
  passwordHash = '',
  deviceFingerprint?: string,
  maxAgeSeconds = MAX_AGE_SECONDS,
): { token: string; maxAge: number } {
  if (!userId || userId.length > 128) throw new Error('Invalid session subject.');
  if (deviceFingerprint !== undefined && !/^[a-z0-9._:-]{6,128}$/iu.test(deviceFingerprint)) throw new Error('Invalid session device.');
  const ttl = Number.isFinite(maxAgeSeconds)
    ? Math.min(MAX_AGE_SECONDS, Math.max(3600, Math.round(maxAgeSeconds)))
    : MAX_AGE_SECONDS;
  const payload: SessionPayload = { sub: userId, exp: Math.floor(Date.now() / 1000) + ttl, nonce: randomUUID(), credentialVersion: credentialVersion(passwordHash), ...(deviceFingerprint ? { deviceFingerprint } : {}) };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${encoded}.${sign(encoded)}`, maxAge: ttl };
}

export function readSession(token: string | undefined): SessionPayload | null {
  if (!token || token.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u.test(token)) return null;
  if (token.split('.').length !== 2) return null;
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return null;
  const expected = Buffer.from(sign(encoded));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const fields = payload as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    if (Object.keys(fields).some(key => !['sub', 'exp', 'nonce', 'credentialVersion', 'deviceFingerprint'].includes(key))
      || typeof fields.sub !== 'string' || !fields.sub || fields.sub.length > 128
      || typeof fields.exp !== 'number' || !Number.isSafeInteger(fields.exp) || fields.exp <= now || fields.exp > now + MAX_AGE_SECONDS
      || typeof fields.nonce !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(fields.nonce)
      || typeof fields.credentialVersion !== 'string' || !/^[a-f0-9]{64}$/u.test(fields.credentialVersion)
      || (fields.deviceFingerprint !== undefined && (typeof fields.deviceFingerprint !== 'string' || !/^[a-z0-9._:-]{6,128}$/iu.test(fields.deviceFingerprint)))) return null;
    return {
      sub: fields.sub, exp: fields.exp, nonce: fields.nonce, credentialVersion: fields.credentialVersion,
      ...(typeof fields.deviceFingerprint === 'string' ? { deviceFingerprint: fields.deviceFingerprint } : {}),
    };
  } catch {
    return null;
  }
}
