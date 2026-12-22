import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { query, transaction } from '@/lib/server/db';
import { hashPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { authEmail, authString, deviceFingerprintValue } from '@/lib/security/auth-input';
import { verifyGoogleIdToken } from '@/lib/security/google-id-token';
import { issueAuthSession } from '@/lib/server/auth-sessions';
import { currentLicenseState } from '@/lib/security/license';
import { AuthenticationError, AuthorizationError } from '@/lib/server/auth';
import { effectiveUserPermissionCodes } from '@/lib/server/effective-permissions';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';

export interface GoogleAuthPayload { credential: string; deviceFingerprint?: string }
export interface RegisterUserPayload { name: string; email: string; password: string; deviceFingerprint?: string }
interface AuthUser {
  id: string; username: string; email: string | null; display_name: string;
  password_hash: string; active: boolean; locked_until: Date | null;
}
export interface AuthSuccessResult {
  ok: true;
  user: { id: string; username: string; displayName: string; email: string | null };
  isSystemAdmin: boolean;
  registered?: boolean;
  session: { token: string; maxAge: number };
}

async function assertPublicRegistrationEnabled(): Promise<void> {
  const envEnabled = process.env.NODE_ENV === 'production'
    ? process.env.ENABLE_PUBLIC_REGISTRATION === 'true'
    : process.env.ENABLE_PUBLIC_REGISTRATION !== 'false';
  const appSettings = await getApplicationSettingsSafe();
  if (!envEnabled || appSettings.allowSelfRegistration === false) {
    throw new AuthorizationError('التسجيل العام معطل على هذا الخادم. تواصل مع مسؤول النظام.');
  }
}

async function enforceStaffLicense(): Promise<void> {
  const license = await currentLicenseState();
  if (license.enforcement === 'required' && license.status !== 'active') {
    throw new AuthorizationError('يجب تفعيل ترخيص النظام قبل تسجيل مستخدمين جدد.');
  }
}

/** Best-effort registration of an unapproved device as pending so admins see it in /backend. */
async function recordPendingDevice(fingerprint: string | undefined, user?: Pick<AuthUser, 'username' | 'display_name'>): Promise<void> {
  if (!fingerprint) return;
  try {
    const label = user ? `جهاز (${user.display_name || user.username})` : 'جهاز مسجل عبر الموقع';
    await query(
      `INSERT INTO authorized_devices (device_fingerprint, device_name, status, duration_days, last_seen_at, last_user_username, last_user_display_name, last_user_role)
       VALUES ($1, $2, 'pending', 365, now(), $3, $4, $5)
       ON CONFLICT (device_fingerprint) DO UPDATE SET
         last_seen_at = now(),
         last_user_username = COALESCE(EXCLUDED.last_user_username, authorized_devices.last_user_username),
         last_user_display_name = COALESCE(EXCLUDED.last_user_display_name, authorized_devices.last_user_display_name)`,
      [fingerprint, label.slice(0, 100), user?.username ?? null, user?.display_name ?? null, user ? 'مستخدم' : null],
    );
  } catch { /* Non-fatal if device table or test mock omits pending registration. */ }
}

/** Auto-activate non-blocked admin devices on Google login to match password login. */
async function ensureAdminDeviceActive(fingerprint: string, user: Pick<AuthUser, 'id' | 'username' | 'display_name'>): Promise<void> {
  const blocked = await query<{ id: string }>(
    `SELECT id FROM authorized_devices WHERE device_fingerprint=$1 AND status='blocked' LIMIT 1`,
    [fingerprint],
  );
  if (blocked.rows[0]) {
    await query(
      `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
       VALUES($1,'DEVICE_BLOCKED_LOGIN_ATTEMPT','authorized_device',$2,$3::jsonb)`,
      [user.id, blocked.rows[0].id, JSON.stringify({ provider: 'google', fingerprint })],
    ).catch(() => {});
    throw new AuthorizationError('تم حظر هذا الجهاز من الوصول إلى النظام.');
  }
  const displayName = user.display_name || user.username;
  await query(
    `INSERT INTO authorized_devices (device_fingerprint, device_name, status, duration_days, activated_at, expires_at, last_seen_at, updated_at, last_user_username, last_user_display_name, last_user_role)
     VALUES ($1, $2, 'active', 0, now(), NULL, now(), now(), $3, $4, 'مدير النظام (System Administrator)')
     ON CONFLICT (device_fingerprint) DO UPDATE SET
       status = 'active',
       duration_days = 0,
       expires_at = NULL,
       activated_at = COALESCE(authorized_devices.activated_at, now()),
       last_seen_at = now(),
       updated_at = now(),
       last_user_username = EXCLUDED.last_user_username,
       last_user_display_name = EXCLUDED.last_user_display_name,
       last_user_role = EXCLUDED.last_user_role
     WHERE authorized_devices.status <> 'blocked'`,
    [fingerprint, `جهاز مسؤول (${displayName})`.slice(0, 100), user.username, displayName],
  ).catch(() => {});
}

/** Device approval is an administrator action; signing in never changes approval. */
export async function assertApprovedAuthDevice(
  fingerprint: string | undefined,
  user?: Pick<AuthUser, 'username' | 'display_name'>,
): Promise<void> {
  const settings = await query<{ device_enforcement: string | null }>(
    'SELECT device_enforcement FROM app_license_state WHERE singleton=true',
  );
  if (settings.rows[0]?.device_enforcement === 'off') return;
  if (!fingerprint) throw new AuthorizationError('هذا الجهاز غير معتمد. تواصل مع مسؤول النظام لتفعيله.');
  const result = await query<{ approved: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM authorized_devices
      WHERE device_fingerprint=$1 AND status='active' AND (expires_at IS NULL OR expires_at>now())) AS approved`,
    [fingerprint],
  );
  if (!result.rows[0]?.approved) {
    await recordPendingDevice(fingerprint, user);
    throw new AuthorizationError('هذا الجهاز غير معتمد. تواصل مع مسؤول النظام لتفعيله.');
  }
}

async function createUnprivilegedUser(client: PoolClient, name: string, email: string, passwordHash: string): Promise<AuthUser> {
  // Serialize same-email registration across Google and password routes.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`register:${email}`]);
  const duplicate = await client.query('SELECT id FROM users WHERE lower(email)=$1', [email]);
  if (duplicate.rowCount) throw new Error('VALIDATION:البريد الإلكتروني مسجل بالفعل. يرجى تسجيل الدخول.');
  const base = email.split('@')[0].replace(/[^a-z0-9_]/gu, '_').slice(0, 24) || 'user';
  const username = `${base}_${randomBytes(6).toString('hex')}`;
  const branch = await client.query<{ id: string }>('SELECT id FROM branches WHERE active=true ORDER BY created_at,id LIMIT 1');
  if (!branch.rows[0]) throw new AuthorizationError('التسجيل غير متاح قبل إعداد فرع نشط بواسطة المسؤول.');
  const inserted = await client.query<AuthUser>(
    `INSERT INTO users(branch_id,username,email,display_name,password_hash,active,last_login_at)
     VALUES($1,$2,$3,$4,$5,true,now())
     RETURNING id,username,email,display_name,password_hash,active,locked_until`,
    [branch.rows[0].id, username, email, name, passwordHash],
  );
  const user = inserted.rows[0];
  const role = await client.query<{ id: string }>(
    `INSERT INTO roles(code,name,description)
     VALUES($1,$2,'No permissions until explicitly granted by an administrator') RETURNING id`,
    [`USER_${user.id}`, `Permissions: ${user.display_name}`],
  );
  await client.query('INSERT INTO user_roles(user_id,role_id) VALUES($1,$2)', [user.id, role.rows[0].id]);
  await client.query(
    `INSERT INTO audit_logs(user_id,action,entity_type,entity_id)
     VALUES($1,'USER_REGISTERED','user',$1)`, [user.id],
  );
  return user;
}

async function isAdministrator(userId: string): Promise<boolean> {
  return (await effectiveUserPermissionCodes(userId)).includes('system.admin');
}

function assertAuthUserEligible(user: AuthUser): void {
  if (!user.active || (user.locked_until && new Date(user.locked_until).getTime() > Date.now())) {
    throw new AuthenticationError('تعذر تسجيل الدخول بهذا الحساب.');
  }
}

async function authResult(user: AuthUser, registered: boolean, isSystemAdmin = false, deviceFingerprint?: string): Promise<AuthSuccessResult> {
  assertAuthUserEligible(user);
  const session = await issueAuthSession(user.id, user.password_hash, deviceFingerprint);
  return {
    ok: true, registered, isSystemAdmin, session,
    user: { id: user.id, username: user.username, displayName: user.display_name, email: user.email },
  };
}

export async function authenticateGoogleUser(payload: GoogleAuthPayload): Promise<AuthSuccessResult> {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) throw new AuthorizationError('تسجيل الدخول عبر Google غير مهيأ على هذا الخادم.');
  const identity = await verifyGoogleIdToken(payload.credential, clientId);
  const fingerprint = deviceFingerprintValue(payload.deviceFingerprint);
  const linked = await query<AuthUser>(
    `SELECT u.id,u.username,u.email,u.display_name,u.password_hash,u.active,u.locked_until
     FROM oauth_identities i JOIN users u ON u.id=i.user_id WHERE i.provider='google' AND i.subject=$1`,
    [identity.subject],
  );
  let user = linked.rows[0];
  // Reject an existing identity before any successful-login updates can clear
  // its lockout. The same policy applies when linking an existing email below.
  if (user) assertAuthUserEligible(user);
  let registered = false;
  if (!user) {
    // Google currently controls Gmail/Workspace addresses. A third-party
    // account's email_verified claim alone cannot establish account ownership.
    if (!identity.authoritativeEmail) throw new AuthenticationError('اربط حساب Google من حساب موثق أولاً، أو استخدم كلمة المرور.');
    const existing = await query<AuthUser>(
      'SELECT id,username,email,display_name,password_hash,active,locked_until FROM users WHERE lower(email)=$1 LIMIT 1',
      [identity.email],
    );
    user = existing.rows[0];
    if (!user) {
      await assertPublicRegistrationEnabled();
      await enforceStaffLicense();
      await assertApprovedAuthDevice(fingerprint);
      const passwordHash = await hashPassword(randomBytes(32).toString('base64url'));
      user = await transaction(async client => {
        const created = await createUnprivilegedUser(client, identity.name || identity.email.split('@')[0], identity.email, passwordHash);
        await client.query("INSERT INTO oauth_identities(provider,subject,user_id) VALUES('google',$1,$2)", [identity.subject, created.id]);
        return created;
      });
      registered = true;
    } else {
      assertAuthUserEligible(user);
      await query("INSERT INTO oauth_identities(provider,subject,user_id) VALUES('google',$1,$2) ON CONFLICT DO NOTHING", [identity.subject, user.id]);
      const binding = await query<{ user_id: string }>("SELECT user_id FROM oauth_identities WHERE provider='google' AND subject=$1", [identity.subject]);
      if (binding.rows[0]?.user_id !== user.id) throw new AuthenticationError('تعذر ربط حساب Google.');
    }
  }
  const isSystemAdmin = await isAdministrator(user.id);
  if (!isSystemAdmin) {
    await enforceStaffLicense();
    await assertApprovedAuthDevice(fingerprint, user);
  } else if (fingerprint) {
    await ensureAdminDeviceActive(fingerprint, user);
  }
  await query('UPDATE users SET failed_login_count=0,locked_until=NULL,last_login_at=now() WHERE id=$1', [user.id]);
  await query(
    `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data)
     VALUES($1,'LOGIN_SUCCEEDED','user',$1,$2::jsonb)`,
    [user.id, JSON.stringify({ provider: 'google', registered })],
  );
  return authResult(user, registered, isSystemAdmin, fingerprint);
}

export async function registerWithEmailPassword(payload: RegisterUserPayload): Promise<AuthSuccessResult> {
  await assertPublicRegistrationEnabled();
  const name = authString(payload.name, 'Name', 100);
  if (name.length < 2) throw new Error('VALIDATION:Name must contain at least two characters.');
  const email = authEmail(payload.email);
  const password = newPasswordValue(payload.password);
  const fingerprint = deviceFingerprintValue(payload.deviceFingerprint);
  await enforceStaffLicense();
  await assertApprovedAuthDevice(fingerprint);
  const passwordHash = await hashPassword(password);
  const user = await transaction(client => createUnprivilegedUser(client, name, email, passwordHash));
  return authResult(user, true, false, fingerprint);
}
