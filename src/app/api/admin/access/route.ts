import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { backendAccessState, AuthorizationError, requireBackendPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { query, transaction } from '@/lib/server/db';
import { hashPassword, verifyPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { loginPasswordValue } from '@/lib/security/auth-input';
import { BACKEND_ACCESS_COOKIE, createBackendAccessSession } from '@/lib/security/backend-access';
import { authCookieOptions } from '@/lib/security/cookies';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

type Settings = { enabled: boolean; passwordHash: string | null; sessionDurationMinutes: number };
const defaultSettings: Settings = { enabled: false, passwordHash: null, sessionDurationMinutes: 30 };
const publicSettings = (settings: Settings, unlocked: boolean) => ({ enabled: settings.enabled, unlocked, sessionDurationMinutes: settings.sessionDurationMinutes });

async function currentSettings(client?: { query: typeof query }) {
  const executor = client ?? { query };
  const result = await executor.query<Settings>(`SELECT enabled,password_hash AS "passwordHash",session_duration_minutes AS "sessionDurationMinutes" FROM backend_access_settings WHERE singleton=true ${client ? 'FOR UPDATE' : ''}`);
  return result.rows[0] ?? defaultSettings;
}
function password(value: unknown, label: string) {
  return newPasswordValue(value,label);
}
function duration(value: unknown) {
  if (!Number.isInteger(Number(value)) || Number(value) < 5 || Number(value) > 480) throw new Error('VALIDATION:Backend session duration must be 5–480 minutes.');
  return Number(value);
}
function setAccessCookie(response: NextResponse, actorId: string, hash: string, minutes: number, request: Request) {
  const session = createBackendAccessSession(actorId, hash, minutes);
  response.cookies.set(BACKEND_ACCESS_COOKIE, session.token, authCookieOptions(request, session.maxAge));
}

export async function GET() {
  try {
    const actor = await requirePermission('backend.view');
    const state = await backendAccessState(actor);
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid backend access request.');

    if (body.action === 'unlock') {
      const actor = await requirePermission('backend.view');
      const quota = await consumeRequestQuota('admin.access.unlock', actor.id, 20, 15 * 60_000);
      if (!quota.allowed) {
        return NextResponse.json({ error: 'Too many unlock attempts. Try again later.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
      }
      const submittedPassword = loginPasswordValue(body.password);
      const result = await transaction(async client => {
        const current = await currentSettings(client);
        if (!current.enabled || !current.passwordHash) return { settings: current, failure: null };
        const attempt = (await client.query<{ failed_attempt_count: number; locked_until: string | null }>('SELECT failed_attempt_count,locked_until FROM backend_access_attempts WHERE user_id=$1 FOR UPDATE', [actor.id])).rows[0];
        if (attempt?.locked_until && new Date(attempt.locked_until).getTime() > Date.now()) return { settings: current, failure: 'Backend password is temporarily locked. Try again later.' };
        if (!(await verifyPassword(submittedPassword, current.passwordHash))) {
          const failed = (await client.query<{ failed_attempt_count: number }>(`INSERT INTO backend_access_attempts(user_id,failed_attempt_count,locked_until,updated_at) VALUES($1,1,NULL,now())
            ON CONFLICT(user_id) DO UPDATE SET
              failed_attempt_count=CASE
                WHEN backend_access_attempts.locked_until IS NOT NULL AND backend_access_attempts.locked_until <= now() THEN 1
                ELSE backend_access_attempts.failed_attempt_count + 1
              END,
              locked_until=CASE
                WHEN backend_access_attempts.locked_until IS NOT NULL AND backend_access_attempts.locked_until <= now() THEN NULL
                WHEN backend_access_attempts.failed_attempt_count + 1 >= 5 THEN now() + interval '15 minutes'
                ELSE NULL
              END,
              updated_at=now()
            RETURNING failed_attempt_count`, [actor.id])).rows[0].failed_attempt_count;
          const locked = failed >= 5;
          await client.query(
            `INSERT INTO audit_logs(user_id,action,entity_type,after_data) VALUES($1,'BACKEND_ACCESS_FAILED','backend_access',jsonb_build_object('failedAttempts',$2::int,'locked',$3::boolean))`,
            [actor.id, failed, locked],
          );
          return { settings: current, failure: locked ? 'Backend password is temporarily locked. Try again later.' : 'Incorrect backend password.' };
        }
        await client.query(`INSERT INTO backend_access_attempts(user_id,failed_attempt_count,locked_until,updated_at) VALUES($1,0,NULL,now())
          ON CONFLICT(user_id) DO UPDATE SET failed_attempt_count=0,locked_until=NULL,updated_at=now()`, [actor.id]);
        await client.query(`INSERT INTO audit_logs(user_id,action,entity_type) VALUES($1,'BACKEND_ACCESS_UNLOCKED','backend_access')`, [actor.id]);
        return { settings: current, failure: null };
      });
      if (result.failure) throw new AuthorizationError(result.failure);
      const settings = result.settings;
      const response = NextResponse.json(publicSettings(settings, true));
      if (settings.enabled && settings.passwordHash) setAccessCookie(response, actor.id, settings.passwordHash, settings.sessionDurationMinutes, request);
      return response;
    }

    if (body.action === 'configure') {
      const actor = await requireBackendPermission('backend.manage');
      if (actor.branchId) throw new AuthorizationError('Only global administrators can configure backend access.');
      const quota = await consumeRequestQuota('admin.access.configure', actor.id, 15, 15 * 60_000);
      if (!quota.allowed) {
        return NextResponse.json({ error: 'Too many configuration attempts. Try again later.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
      }
      const enabled = body.enabled === true;
      const sessionDurationMinutes = duration(body.sessionDurationMinutes);
      const newPassword = body.newPassword === undefined || body.newPassword === '' ? null : password(body.newPassword, 'New backend password');
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const settings = await transaction(async client => {
        const current = await currentSettings(client);
        const changingPassword = Boolean(newPassword);
        if (current.passwordHash && (changingPassword || !enabled) && !(await verifyPassword(loginPasswordValue(currentPassword), current.passwordHash))) throw new Error('VALIDATION:Current backend password is incorrect.');
        if (enabled && !current.passwordHash && !newPassword) throw new Error('VALIDATION:Set a new backend password before enabling this protection.');
        const passwordHash = enabled ? (newPassword ? await hashPassword(newPassword) : current.passwordHash) : null;
        await client.query(`UPDATE backend_access_settings SET enabled=$2,password_hash=$3,session_duration_minutes=$4,updated_by=$5,updated_at=now() WHERE singleton=$1`, [true, enabled, passwordHash, sessionDurationMinutes, actor.id]);
        await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,after_data) VALUES($1,'BACKEND_ACCESS_CONFIGURED','backend_access',$2::jsonb)`, [actor.id, JSON.stringify({ enabled, sessionDurationMinutes, passwordChanged: changingPassword })]);
        return { enabled, passwordHash, sessionDurationMinutes };
      });
      const response = NextResponse.json(publicSettings(settings, true));
      if (settings.enabled && settings.passwordHash) setAccessCookie(response, actor.id, settings.passwordHash, settings.sessionDurationMinutes, request);
      else response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));
      return response;
    }
    throw new Error('VALIDATION:Unknown backend access action.');
  } catch (error) { return jsonError(error); }
}
