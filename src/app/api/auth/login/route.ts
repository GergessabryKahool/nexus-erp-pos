import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { verifyPasswordOrDummy } from '@/lib/security/passwords';
import { authCookieOptions } from '@/lib/security/cookies';
import { assertAuthFields, authString, deviceFingerprintValue, loginPasswordValue } from '@/lib/security/auth-input';
import { SESSION_COOKIE } from '@/lib/security/session';
import { issueAuthSession } from '@/lib/server/auth-sessions';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { currentLicenseState } from '@/lib/security/license';
import { BACKEND_ACCESS_COOKIE, createBackendAccessSession } from '@/lib/security/backend-access';
import { effectiveUserPermissionCodes } from '@/lib/server/effective-permissions';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request, 16 * 1024);
    assertAuthFields(body, ['username', 'password', 'deviceFingerprint']);
    const username = authString(body.username, 'Username', 254).toLowerCase();
    const password = loginPasswordValue(body.password);
    const bodyFingerprint = deviceFingerprintValue(body.deviceFingerprint);
    const fingerprintHeader = request.headers.get('x-device-fingerprint');
    const headerFingerprint = fingerprintHeader === null ? undefined : deviceFingerprintValue(fingerprintHeader);
    if (bodyFingerprint && headerFingerprint && bodyFingerprint !== headerFingerprint) throw new Error('VALIDATION:Device fingerprints do not match.');
    const deviceFingerprint = headerFingerprint || bodyFingerprint;
    const clientAddress = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const attemptKey = clientAddress ? `${clientAddress}:${username}` : username;
    const userQuota = await consumeRequestQuota('login.user-address', attemptKey, 10, 15 * 60_000);
    const accountQuota = await consumeRequestQuota('login.account', username, 30, 15 * 60_000);
    const addressQuota = await consumeRequestQuota('login.address', clientAddress || 'unresolved', 120, 15 * 60_000);
    if (!userQuota.allowed || !accountQuota.allowed || !addressQuota.allowed) {
      return NextResponse.json({ error: 'Too many sign-in attempts. Please try again later.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
    }

    const result = await query<{ id: string; username: string; display_name: string | null; branch_id: string | null; password_hash: string; active: boolean; locked_until: Date | null }>(
      'SELECT id, username, display_name, branch_id, password_hash, active, locked_until FROM users WHERE lower(username) = $1 OR lower(email) = $1', [username]
    );
    const user = result.rows[0];

    const passwordValid = await verifyPasswordOrDummy(password, user?.password_hash);
    const locked = Boolean(user?.locked_until && new Date(user.locked_until).getTime() > Date.now());
    if (!user || !user.active || !passwordValid || locked) {
      if (user && !locked) {
        const securitySettings = await getApplicationSettingsSafe();
        const maxAttempts = Number.isInteger(securitySettings.maxFailedLoginAttempts)
          ? Math.min(20, Math.max(3, securitySettings.maxFailedLoginAttempts))
          : 5;
        const lockoutMinutes = Number.isInteger(securitySettings.lockoutDurationMinutes)
          ? Math.min(120, Math.max(5, securitySettings.lockoutDurationMinutes))
          : 15;
        await query(
          `UPDATE users SET
             failed_login_count = CASE WHEN locked_until IS NOT NULL AND locked_until<=now() THEN 1 ELSE LEAST(failed_login_count + 1, 1000) END,
             locked_until = CASE WHEN locked_until IS NOT NULL AND locked_until<=now() THEN NULL
               WHEN failed_login_count + 1 >= $2::int THEN now() + ($3::int * interval '1 minute') ELSE NULL END
           WHERE id = $1`,
          [user.id, maxAttempts, lockoutMinutes]
        );
      }
      await query(
        `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,ip,after_data)
         VALUES($1,'LOGIN_FAILED','user',$1,$2::inet,jsonb_build_object('identifier',$3::text,'locked',$4::boolean))`,
        [user?.id || null, clientAddress, String(username || ''), locked],
      ).catch(() => {});
      return NextResponse.json({ error: 'بيانات الدخول غير صحيحة.' }, { status: 401 });
    }

    // Check if user is a system administrator
    const displayName = user.display_name || user.username;
    const userPermissions = await effectiveUserPermissionCodes(user.id);
    const isSystemAdmin = userPermissions.includes('system.admin');

    // Check system license: allow system administrator to log in even if unlicensed so they can activate the system
    const license = await currentLicenseState();
    if (license.enforcement === 'required' && license.status !== 'active' && !isSystemAdmin) {
      return NextResponse.json(
        { error: 'يجب تفعيل ترخيص الموقع قبل تسجيل دخول الموظفين. تواصل مع مسؤول النظام للتفعيل.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const userRoleTitle = isSystemAdmin
      ? 'مدير النظام (System Administrator)'
      : userPermissions.includes('accounting.view')
      ? 'محاسب مالي (Accountant)'
      : userPermissions.includes('inventory.view')
      ? 'مسؤول المخزون (Inventory)'
      : userPermissions.includes('cash.view') || userPermissions.includes('sales.create')
      ? 'كاشير (POS Cashier)'
      : userPermissions.length > 10
      ? 'مشرف تشغيل (Supervisor / Moderator)'
      : 'موظف (Staff)';

    // Check device authorization if user is not system admin
    if (isSystemAdmin && deviceFingerprint) {
      const normalizedFingerprint = deviceFingerprint.trim();
      const priorDevice = (await query<{ id: string; status: string; expires_at: Date | null }>(
        'SELECT id, status, expires_at FROM authorized_devices WHERE device_fingerprint = $1',
        [normalizedFingerprint],
      )).rows[0];
      if (priorDevice?.status === 'blocked') {
        await query(
          `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,ip,after_data)
           VALUES($1,'DEVICE_BLOCKED_LOGIN_ATTEMPT','authorized_device',$2,$3::inet,jsonb_build_object('role','system.admin'))`,
          [user.id, priorDevice.id, clientAddress],
        ).catch(() => {});
        return NextResponse.json(
          { error: 'تم حظر هذا الجهاز من قِبل الإدارة. لا يمكن تسجيل الدخول منه حتى لو بحساب مدير.' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      const saved = (await query<{ id: string }>(
        `INSERT INTO authorized_devices (device_fingerprint, device_name, status, duration_days, activated_at, expires_at, last_seen_at, updated_at, last_user_username, last_user_display_name, last_user_role)
         VALUES ($1, $2, 'active', 0, now(), NULL, now(), now(), $3, $4, $5)
         ON CONFLICT (device_fingerprint)
         DO UPDATE SET 
           status = 'active',
           duration_days = 0,
           expires_at = NULL,
           activated_at = COALESCE(authorized_devices.activated_at, now()), 
           last_seen_at = now(), 
           updated_at = now(),
           last_user_username = EXCLUDED.last_user_username,
           last_user_display_name = EXCLUDED.last_user_display_name,
           last_user_role = EXCLUDED.last_user_role
         WHERE authorized_devices.status <> 'blocked'
         RETURNING id`,
        [normalizedFingerprint, `جهاز مسؤول (${displayName})`, user.username, displayName, userRoleTitle]
      )).rows[0];
      const priorExpired = Boolean(priorDevice?.expires_at && new Date(priorDevice.expires_at).getTime() <= Date.now());
      if (!priorDevice || priorDevice.status !== 'active' || priorExpired) {
        await query(
          `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,ip,after_data)
           VALUES($1,'DEVICE_AUTO_ACTIVATED','authorized_device',$2,$3::inet,jsonb_build_object('previousStatus',$4::text))`,
          [user.id, saved?.id || priorDevice?.id || null, clientAddress, priorExpired ? 'expired' : (priorDevice?.status || 'new')],
        ).catch(() => {});
      }
    } else if (!isSystemAdmin) {
      const stateRow = (await query<{ device_enforcement: string | null }>(
        'SELECT device_enforcement FROM app_license_state WHERE singleton=true'
      )).rows[0];
      const deviceEnforcement = stateRow?.device_enforcement ?? 'required';

      if (deviceEnforcement === 'required') {
        if (!deviceFingerprint) {
          return NextResponse.json(
            { error: 'هذا الجهاز / المتصفح غير معتمد. يرجى تفعيل الجهاز من لوحة الإدارة أولاً.' },
            { status: 403, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        const devCheck = await query<{ status: string; expires_at: Date | null }>(
          'SELECT status, expires_at FROM authorized_devices WHERE device_fingerprint = $1',
          [deviceFingerprint.trim()]
        );
        const dev = devCheck.rows[0];
        const isDeviceActive = dev?.status === 'active' && (!dev.expires_at || new Date(dev.expires_at).getTime() > Date.now());
        if (!isDeviceActive) {
          if (!dev) {
            await query(
              `INSERT INTO authorized_devices (device_fingerprint, device_name, status, duration_days, last_seen_at, last_user_username, last_user_display_name, last_user_role)
               VALUES ($1, $2, 'pending', 365, now(), $3, $4, $5)
               ON CONFLICT (device_fingerprint) DO UPDATE SET 
                 last_seen_at = now(),
                 last_user_username = EXCLUDED.last_user_username,
                 last_user_display_name = EXCLUDED.last_user_display_name,
                 last_user_role = EXCLUDED.last_user_role`,
              [deviceFingerprint.trim(), `جهاز (${displayName})`, user.username, displayName, userRoleTitle]
            );
          } else if (dev.status === 'pending') {
            await query(
              `UPDATE authorized_devices
               SET last_seen_at = now(),
                   updated_at = now(),
                   last_user_username = $2,
                   last_user_display_name = $3,
                   last_user_role = $4
               WHERE device_fingerprint = $1 AND status = 'pending'`,
              [deviceFingerprint.trim(), user.username, displayName, userRoleTitle]
            );
          }
          return NextResponse.json(
            { error: 'هذا الجهاز / المتصفح غير مصرح به أو بانتظار الاعتماد. تواصل مع مسؤول النظام لتفعيل جهازك.' },
            { status: 403, headers: { 'Cache-Control': 'no-store' } }
          );
        } else {
          await query(
            `UPDATE authorized_devices
             SET last_seen_at = now(),
                 updated_at = now(),
                 last_user_username = $2,
                 last_user_display_name = $3,
                 last_user_role = $4
             WHERE device_fingerprint = $1`,
            [deviceFingerprint.trim(), user.username, displayName, userRoleTitle]
          );
        }
      }
    }

    await query('UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [user.id]);
    await query(
      `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,ip,after_data)
       VALUES($1,'LOGIN_SUCCEEDED','user',$1,$2::inet,jsonb_build_object('isSystemAdmin',$3::boolean))`,
      [user.id, clientAddress, isSystemAdmin],
    ).catch(() => {});
    const session = await issueAuthSession(user.id, user.password_hash, deviceFingerprint);
    const actor = {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      branchId: isSystemAdmin ? null : user.branch_id,
      permissions: userPermissions,
    };
    const response = NextResponse.json({ ok: true, isSystemAdmin, actor });
    response.cookies.set(SESSION_COOKIE, session.token, authCookieOptions(request, session.maxAge));
    response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));

    if (isSystemAdmin) {
      const backendSettings = (await query<{ enabled: boolean; password_hash: string | null; session_duration_minutes: number }>(
        'SELECT enabled, password_hash, session_duration_minutes FROM backend_access_settings WHERE singleton=true'
      )).rows[0];
      if (backendSettings?.enabled && backendSettings.password_hash) {
        const matchesBackend = await verifyPasswordOrDummy(password, backendSettings.password_hash);
        if (matchesBackend) {
          const backendSession = createBackendAccessSession(user.id, backendSettings.password_hash, backendSettings.session_duration_minutes || 480);
          response.cookies.set(BACKEND_ACCESS_COOKIE, backendSession.token, authCookieOptions(request, backendSession.maxAge));
        }
      }
    }

    return response;
  } catch (error) {
    return jsonError(error);
  }
}
