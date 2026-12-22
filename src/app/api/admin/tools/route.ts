import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { AuthorizationError, invalidateActorCache, requirePermission } from '@/lib/server/auth';
import { authSessionTokenHash } from '@/lib/server/auth-sessions';
import { getPublicBrandingSafe } from '@/lib/server/branding';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { memoryCache } from '@/lib/server/memory-cache';
import { SESSION_COOKIE } from '@/lib/security/session';

const DEFAULT_MAINTENANCE_MESSAGE = 'الموقع تحت الصيانة مؤقتًا. سنعود للعمل قريبًا.';

export async function GET() {
  try {
    const actor = await requirePermission('system.admin');
    if (actor.branchId) throw new AuthorizationError('Only global administrators can access system tools.');

    const [stats, dbInfo, maintenanceRow, branding] = await Promise.all([
      query<{
        activeSessions: string;
        lockedUsers: string;
        activeUsers: string;
        totalUsers: string;
        branchesCount: string;
      }>(`
        SELECT
          (SELECT count(*)::text FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > now()) AS "activeSessions",
          (SELECT count(*)::text FROM users WHERE locked_until IS NOT NULL AND locked_until > now()) AS "lockedUsers",
          (SELECT count(*)::text FROM users WHERE active = true) AS "activeUsers",
          (SELECT count(*)::text FROM users) AS "totalUsers",
          (SELECT count(*)::text FROM branches WHERE active = true) AS "branchesCount"
      `),
      query<{ name: string; size: string; version: string }>(`
        SELECT
          current_database() AS name,
          pg_size_pretty(pg_database_size(current_database())) AS size,
          current_setting('server_version') AS version
      `),
      query<{ value: { enabled?: boolean; message?: string } }>(
        "SELECT value FROM settings WHERE branch_id IS NULL AND key = 'maintenance_mode' LIMIT 1",
      ),
      getPublicBrandingSafe(),
    ]);

    const row = stats.rows[0];
    const maintenance = {
      enabled: maintenanceRow.rows[0]?.value?.enabled === true,
      message: (maintenanceRow.rows[0]?.value?.message || DEFAULT_MAINTENANCE_MESSAGE).trim(),
    };

    return NextResponse.json(
      {
        stats: {
          activeSessions: Number(row?.activeSessions ?? 0),
          lockedUsers: Number(row?.lockedUsers ?? 0),
          activeUsers: Number(row?.activeUsers ?? 0),
          totalUsers: Number(row?.totalUsers ?? 0),
          branchesCount: Number(row?.branchesCount ?? 0),
        },
        database: dbInfo.rows[0] ?? { name: 'unknown', size: '—', version: '—' },
        maintenance,
        branding: {
          hasCustomLogo: branding.hasCustomLogo,
          hasCustomFavicon: branding.hasCustomFavicon,
          logoUrl: branding.logoUrl,
          faviconUrl: branding.faviconUrl,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('system.admin');
    if (actor.branchId) throw new AuthorizationError('Only global administrators can run system tools.');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'clear_cache') {
      for (const tag of ['settings', 'system', 'branches', 'warehouses', 'units', 'actor']) {
        memoryCache.invalidateTag(tag);
      }
      await query(
        "INSERT INTO audit_logs(user_id, action, entity_type, after_data) VALUES($1, 'ADMIN_CACHE_CLEARED', 'system', $2::jsonb)",
        [actor.id, JSON.stringify({ tags: ['settings', 'system', 'branches', 'warehouses', 'units', 'actor'] })],
      );
      return NextResponse.json({ ok: true, action }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'revoke_other_sessions') {
      const store = await cookies();
      const currentToken = store.get(SESSION_COOKIE)?.value;
      const currentHash = currentToken ? authSessionTokenHash(currentToken) : '';
      let revokedCount = 0;

      await transaction(async client => {
        const result = await client.query(
          `UPDATE auth_sessions
           SET revoked_at = now()
           WHERE revoked_at IS NULL AND expires_at > now() AND ($1 = '' OR token_hash <> $1)`,
          [currentHash],
        );
        revokedCount = result.rowCount ?? 0;
        await client.query(
          "INSERT INTO audit_logs(user_id, action, entity_type, after_data) VALUES($1, 'ADMIN_SESSIONS_REVOKED', 'system', $2::jsonb)",
          [actor.id, JSON.stringify({ revokedCount })],
        );
      });
      invalidateActorCache();

      return NextResponse.json({ ok: true, action, revokedCount }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'unlock_locked_users') {
      let unlockedCount = 0;
      await transaction(async client => {
        const result = await client.query(
          `UPDATE users
           SET failed_login_count = 0, locked_until = NULL, updated_at = now()
           WHERE (locked_until IS NOT NULL AND locked_until > now()) OR failed_login_count > 0`,
        );
        unlockedCount = result.rowCount ?? 0;
        await client.query(
          "INSERT INTO audit_logs(user_id, action, entity_type, after_data) VALUES($1, 'ADMIN_UNLOCKED_ACCOUNTS', 'system', $2::jsonb)",
          [actor.id, JSON.stringify({ unlockedCount })],
        );
      });

      return NextResponse.json({ ok: true, action, unlockedCount }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'toggle_maintenance') {
      const enabled = body.enabled === true;
      const message = typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 240)
        : DEFAULT_MAINTENANCE_MESSAGE;

      await transaction(async client => {
        await client.query(
          `INSERT INTO settings(branch_id, key, value, updated_by, updated_at)
           VALUES(NULL, 'maintenance_mode', $1::jsonb, $2, now())
           ON CONFLICT(branch_id, key) DO UPDATE
           SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [JSON.stringify({ enabled, message }), actor.id],
        );
        await client.query(
          "INSERT INTO audit_logs(user_id, action, entity_type, after_data) VALUES($1, 'MAINTENANCE_MODE_UPDATED', 'system', $2::jsonb)",
          [actor.id, JSON.stringify({ enabled, message })],
        );
      });
      memoryCache.invalidateTag('system');

      return NextResponse.json(
        { ok: true, action, maintenance: { enabled, message } },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    throw new Error('VALIDATION:Unsupported admin tool action.');
  } catch (error) {
    return jsonError(error);
  }
}
