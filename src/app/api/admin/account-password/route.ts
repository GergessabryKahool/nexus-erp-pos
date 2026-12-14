import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { currentSessionDeviceFingerprint, requireBackendPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { hashPassword, verifyPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { loginPasswordValue } from '@/lib/security/auth-input';
import { SESSION_COOKIE } from '@/lib/security/session';
import { issueAuthSession } from '@/lib/server/auth-sessions';
import { authCookieOptions } from '@/lib/security/cookies';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireBackendPermission('backend.view');
    const deviceFingerprint = await currentSessionDeviceFingerprint(actor);
    const quota = await consumeRequestQuota('admin.account-password', actor.id, 15, 15 * 60_000);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'Too many password change attempts. Try again later.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
    }
    const body = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid password change request.');
    const currentPassword = loginPasswordValue(body.currentPassword);
    const newPassword = newPasswordValue(body.newPassword, 'New password');
    if (currentPassword === newPassword) throw new Error('VALIDATION:Choose a different password.');

    const newHash = await hashPassword(newPassword);
    const updatedHash = await transaction(async client => {
      const user = (await client.query<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE id=$1 AND active=true FOR UPDATE',
        [actor.id]
      )).rows[0];
      if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
        throw new Error('VALIDATION:Current password is incorrect.');
      }
      await client.query('UPDATE users SET password_hash=$2,failed_login_count=0,locked_until=NULL,updated_at=now() WHERE id=$1', [actor.id, newHash]);
      await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [actor.id]);
      await client.query('UPDATE password_reset_requests SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [actor.id]);
      await client.query('UPDATE password_reset_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [actor.id]);
      await client.query(
        "INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'BACKEND_ACCOUNT_PASSWORD_CHANGED','user',$1,$2::jsonb)",
        [actor.id, JSON.stringify({ passwordChanged: true })]
      );
      return newHash;
    });

    const session = await issueAuthSession(actor.id, updatedHash, deviceFingerprint);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, session.token, authCookieOptions(request, session.maxAge));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
