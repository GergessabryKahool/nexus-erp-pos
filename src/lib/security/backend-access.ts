import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { signingSecret } from './signing-secret';

export const BACKEND_ACCESS_COOKIE = 'gerges_backend_access';
type BackendAccessPayload = { sub: string; exp: number; credentialVersion: string };

function version(passwordHash: string) { return createHash('sha256').update(`backend:${passwordHash}`).digest('hex'); }
function sign(encoded: string) { return createHmac('sha256', signingSecret()).update(`backend-access:${encoded}`).digest('base64url'); }

export function createBackendAccessSession(userId: string, passwordHash: string, durationMinutes: number) {
  const maxAge = durationMinutes * 60;
  const payload: BackendAccessPayload = { sub: userId, exp: Math.floor(Date.now() / 1000) + maxAge, credentialVersion: version(passwordHash) };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${encoded}.${sign(encoded)}`, maxAge };
}

export function readBackendAccessSession(token: string | undefined): BackendAccessPayload | null {
  if (!token || token.split('.').length !== 2) return null;
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return null;
  const expected = Buffer.from(sign(encoded)), received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as BackendAccessPayload;
    return typeof payload.sub === 'string' && typeof payload.credentialVersion === 'string' && Number.isFinite(payload.exp) && payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}

export function backendCredentialVersion(passwordHash: string) { return version(passwordHash); }
