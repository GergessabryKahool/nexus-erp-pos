import { createHash } from 'node:crypto';
import { createSession, readSession } from '@/lib/security/session';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';
import { query } from '@/lib/server/db';
import { memoryCache } from '@/lib/server/memory-cache';

const tokenHash = (token: string) => createHash('sha256').update(`auth-session:${token}`).digest('hex');

export async function issueAuthSession(userId: string, passwordHash: string, deviceFingerprint?: string) {
  const settings = await getApplicationSettingsSafe();
  const timeoutHours = Number.isInteger(settings.sessionTimeoutHours)
    ? Math.min(8, Math.max(1, settings.sessionTimeoutHours))
    : 8;
  const session = createSession(userId, passwordHash, deviceFingerprint, timeoutHours * 3600);
  await query(
    'INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)',
    [tokenHash(session.token), userId, new Date(Date.now() + session.maxAge * 1000)]
  );
  if (Math.random() < 0.01) {
    void query("DELETE FROM auth_sessions WHERE expires_at < now()-interval '7 days' OR revoked_at < now()-interval '7 days'").catch(error => {
      const code: unknown = (error as { code?: unknown })?.code;
      console.error('Expired session cleanup failed', { code: typeof code === 'string' && /^[A-Z0-9]{5}$/u.test(code) ? code : undefined });
    });
  }
  return session;
}

export async function revokeAuthSession(token: string | undefined) {
  if (!token) return false;
  const session = readSession(token);
  if (!session) return false;
  const result = await query(
    'UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',
    [tokenHash(token)]
  );
  memoryCache.invalidateTag(`actor:${session.sub}`);
  return result.rowCount === 1;
}

export function authSessionTokenHash(token: string) {
  return tokenHash(token);
}
