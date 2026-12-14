import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { currentSessionDeviceFingerprint, requireActor } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredString } from '@/lib/server/http';
import { hashPassword, verifyPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { SESSION_COOKIE } from '@/lib/security/session';
import { issueAuthSession, revokeAuthSession } from '@/lib/server/auth-sessions';
import { authCookieOptions } from '@/lib/security/cookies';
import { currentLicenseState } from '@/lib/security/license';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { strictFields } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    const extended = new URL(request.url).searchParams.get('extended') === '1';

    const userRes = await query<{
      username: string;
      displayName: string;
      email: string | null;
      branchId: string | null;
      createdAt: Date;
    }>(
      'SELECT username, display_name AS "displayName", email, branch_id AS "branchId", created_at AS "createdAt" FROM users WHERE id=$1 AND active=true',
      [actor.id]
    );
    const user = userRes.rows[0];
    if (!user) throw new Error('User not found.');
    if (!extended) {
      return NextResponse.json(
        { username: user.username, displayName: user.displayName, email: user.email },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const deviceFingerprint = await currentSessionDeviceFingerprint(actor);

    let roleTitle = 'موظف (Staff)';
    let roleCode = 'STAFF';

    if (actor.permissions.includes('system.admin')) {
      roleTitle = 'مدير النظام (System Administrator)';
      roleCode = 'SYSTEM_ADMIN';
    } else {
      const roleRes = await query<{ name: string; code: string }>(
        `SELECT r.name, r.code
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = $1
           AND r.code NOT LIKE 'USER\\_%' ESCAPE '\\'
           AND COALESCE(r.description, '') NOT IN ('Per-user permission role', 'No permissions until explicitly granted by an administrator')
         ORDER BY r.code
         LIMIT 1`,
        [actor.id]
      );
      if (roleRes.rows[0]?.name) {
        const rawName = roleRes.rows[0].name.replace(/^TEST\s*—\s*/, '').replace(/^Permissions:\s*/, '').trim();
        roleTitle = rawName || 'عضو بالفريق';
        roleCode = roleRes.rows[0].code;
      } else if (actor.permissions.includes('accounting.view')) {
        roleTitle = 'محاسب مالي (Accountant)';
        roleCode = 'ACCOUNTANT';
      } else if (actor.permissions.includes('inventory.view')) {
        roleTitle = 'مسؤول المخزون (Inventory)';
        roleCode = 'INVENTORY_MANAGER';
      } else if (actor.permissions.includes('cash.view') || actor.permissions.includes('sales.create')) {
        roleTitle = 'كاشير (POS Cashier)';
        roleCode = 'CASHIER';
      } else if (actor.permissions.length > 10) {
        roleTitle = 'مشرف تشغيل (Supervisor / Moderator)';
        roleCode = 'SUPERVISOR';
      }
    }

    let branchName = 'كل الفروع';
    if (user.branchId) {
      const bRes = await query<{ name: string }>('SELECT name FROM branches WHERE id = $1', [user.branchId]);
      if (bRes.rows[0]?.name) branchName = bRes.rows[0].name;
    }

    let deviceSubscription = null;
    let dev = null;
    if (deviceFingerprint) {
      const devRes = await query<{
        device_fingerprint: string;
        device_name: string;
        browser: string | null;
        os: string | null;
        ip_address: string | null;
        status: string;
        duration_days: number;
        activated_at: Date | null;
        expires_at: Date | null;
      }>(
        'SELECT device_fingerprint, device_name, browser, os, ip_address, status, duration_days, activated_at, expires_at FROM authorized_devices WHERE device_fingerprint = $1',
        [deviceFingerprint.trim()]
      );
      dev = devRes.rows[0];
    }
    if (!dev && user.username) {
      const fallbackDevRes = await query<{
        device_fingerprint: string;
        device_name: string;
        browser: string | null;
        os: string | null;
        ip_address: string | null;
        status: string;
        duration_days: number;
        activated_at: Date | null;
        expires_at: Date | null;
      }>(
        'SELECT device_fingerprint, device_name, browser, os, ip_address, status, duration_days, activated_at, expires_at FROM authorized_devices WHERE last_user_username = $1 ORDER BY last_seen_at DESC LIMIT 1',
        [user.username]
      );
      dev = fallbackDevRes.rows[0];
    }
    if (dev) {
      const isLifetime = !dev.expires_at && dev.status === 'active';
      const msLeft = dev.expires_at ? new Date(dev.expires_at).getTime() - Date.now() : null;
      const daysRemaining = msLeft !== null ? Math.max(0, Math.ceil(msLeft / 86_400_000)) : null;
      const isExpired = msLeft !== null ? msLeft <= 0 : false;
      deviceSubscription = {
        deviceFingerprint: dev.device_fingerprint,
        deviceName: dev.device_name,
        browser: dev.browser,
        os: dev.os,
        ipAddress: dev.ip_address,
        status: dev.status === 'active' && isExpired ? 'expired' : dev.status,
        durationDays: dev.duration_days,
        activatedAt: dev.activated_at ? new Date(dev.activated_at).toISOString() : null,
        expiresAt: dev.expires_at ? new Date(dev.expires_at).toISOString() : null,
        isLifetime,
        daysRemaining,
      };
    }

    const licenseState = await currentLicenseState();
    const systemLicense = {
      status: licenseState.status,
      enforcement: licenseState.enforcement,
      expiresAt: licenseState.license?.expiresAt ? new Date(licenseState.license.expiresAt * 1000).toISOString() : null,
      isLifetime: Boolean(
        licenseState.license?.expiresAt &&
        licenseState.license?.issuedAt &&
        (licenseState.license.expiresAt - licenseState.license.issuedAt) >= 99 * 365 * 86_400
      ),
    };

    return NextResponse.json(
      {
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        roleTitle,
        roleCode,
        branchName,
        isSystemAdmin: actor.permissions.includes('system.admin'),
        permissions: actor.permissions,
        deviceSubscription,
        systemLicense,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('account.update', actor.id, 20, 15 * 60_000);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'Too many account update attempts. Try again later.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
    }
    const body = await readJsonObject(request);
    strictFields(body, ['username', 'displayName', 'email', 'currentPassword', 'newPassword', 'confirmPassword']);
    const deviceFingerprint = await currentSessionDeviceFingerprint(actor);
    const previousSessionToken = (await cookies()).get(SESSION_COOKIE)?.value;
    const displayName = requiredString(body.displayName, 'Name');
    if (displayName.length > 150 || /[\u0000-\u001F\u007F]/u.test(displayName)) throw new Error('VALIDATION:Name is invalid or too long.');
    const email = requiredString(body.email, 'Email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || /[\u0000-\u001F\u007F]/u.test(email)) throw new Error('VALIDATION:Invalid email.');
    if (body.newPassword !== undefined && typeof body.newPassword !== 'string') throw new Error('VALIDATION:كلمة المرور الجديدة غير صحيحة.');
    const password = body.newPassword ? newPasswordValue(body.newPassword) : '';
    if (password && body.confirmPassword !== undefined && body.confirmPassword !== password) throw new Error('VALIDATION:تأكيد كلمة المرور غير مطابق.');
    const newHash = password ? await hashPassword(password) : null;
    const saved = await transaction(async client => {
      const user = (await client.query('SELECT password_hash,email FROM users WHERE id=$1 AND active=true FOR UPDATE', [actor.id])).rows[0];
      if (!user) throw new Error('VALIDATION:Account unavailable.');
      const emailChanged = email !== String(user.email || '').toLowerCase();
      if ((password || emailChanged) && (typeof body.currentPassword !== 'string' || !(await verifyPassword(body.currentPassword, user.password_hash)))) throw new Error('VALIDATION:كلمة المرور الحالية غير صحيحة.');
      const account = (await client.query('UPDATE users SET display_name=$2,email=$3,password_hash=COALESCE($4,password_hash),failed_login_count=CASE WHEN $4::text IS NOT NULL THEN 0 ELSE failed_login_count END,locked_until=CASE WHEN $4::text IS NOT NULL THEN NULL ELSE locked_until END,updated_at=now() WHERE id=$1 RETURNING username,display_name AS "displayName",email', [actor.id, displayName, email, newHash])).rows[0];
      if (newHash || emailChanged) {
        await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [actor.id]);
        await client.query('UPDATE password_reset_requests SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [actor.id]);
        await client.query('UPDATE password_reset_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [actor.id]);
      }
      await client.query("INSERT INTO audit_logs (user_id,action,entity_type,entity_id,after_data) VALUES ($1,'ACCOUNT_UPDATED','user',$1,$2)", [actor.id, JSON.stringify({ displayName, email, passwordChanged: Boolean(password), emailChanged })]);
      return { credential: newHash || user.password_hash, account, rotateSession: Boolean(newHash || emailChanged) };
    });
    const response = NextResponse.json({ ok: true, account: saved.account }, { headers: { 'Cache-Control': 'no-store' } });
    if (saved.rotateSession || !previousSessionToken) {
      if (!saved.rotateSession && previousSessionToken) await revokeAuthSession(previousSessionToken);
      const session = await issueAuthSession(actor.id, saved.credential, deviceFingerprint);
      response.cookies.set(SESSION_COOKIE, session.token, authCookieOptions(request, session.maxAge));
    }
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
