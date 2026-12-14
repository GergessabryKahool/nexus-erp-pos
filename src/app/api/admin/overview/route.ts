import { NextResponse } from "next/server";
import { query } from "@/lib/server/db";
import { requireBackendPermission } from "@/lib/server/auth";
import { permissionCatalog } from "@/lib/permissions";
import { jsonError } from "@/lib/server/http";
import { effectivePermissionCodesSql, permanentUserPermissionCodes } from "@/lib/server/effective-permissions";

export async function GET() {
  try {
    const actor = await requireBackendPermission("backend.view");
    const can = (permission: string) =>
      actor.permissions.includes("system.admin") ||
      actor.permissions.includes(permission);
    const permanentPermissions = can("backend.users") && !actor.permissions.includes("system.admin")
      ? await permanentUserPermissionCodes(actor.id)
      : actor.permissions;
    const canViewInfra = can("system.admin") || (!actor.branchId && can("backend.manage"));
    const [database, counts, users, maintenance, activity, applicationSettings, googleLinkedCount] = await Promise.all([
      canViewInfra
        ? query<{
            database: string;
            version: string;
            size: string;
            encoding: string;
          }>(`
            SELECT current_database() AS database,
              current_setting('server_version') AS version,
              pg_size_pretty(pg_database_size(current_database())) AS size,
              current_setting('server_encoding') AS encoding`)
        : query<{ database: string; version: string; size: string; encoding: string }>(
            `SELECT '—'::text AS database, '—'::text AS version, '—'::text AS size, '—'::text AS encoding`
          ),
      query<{
        users: string;
        branches: string;
        products: string;
        sales: string;
        auditLogs: string;
        notifications: string;
      }>(`
        SELECT
          (SELECT count(*)::text FROM users WHERE ($1::uuid IS NULL OR branch_id=$1)) AS users,
          (SELECT count(*)::text FROM branches WHERE active = true AND ($1::uuid IS NULL OR id=$1)) AS branches,
          (SELECT count(*)::text FROM products WHERE archived_at IS NULL) AS products,
          (SELECT count(*)::text FROM sales WHERE ($1::uuid IS NULL OR branch_id=$1)) AS sales,
          (SELECT count(*)::text FROM audit_logs a WHERE ($1::uuid IS NULL OR a.user_id IN (SELECT id FROM users WHERE branch_id=$1))) AS "auditLogs",
          (SELECT count(*)::text FROM notifications n
            LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = $2
            WHERE COALESCE(r.read_at, n.read_at) IS NULL
              AND ($1::uuid IS NULL OR n.user_id IS NULL OR n.user_id IN (SELECT id FROM users WHERE branch_id=$1))) AS notifications`, [actor.branchId, actor.id]),
      can("backend.users")
        ? query<{
            id: string;
            username: string;
            displayName: string;
            email: string | null;
            active: boolean;
            lastLoginAt: string | null;
            branchName: string | null;
            googleLinked: boolean;
            permissionCount: number;
            grants: unknown[];
          }>(
            `
        SELECT u.id,u.username,u.display_name AS "displayName",u.email,u.active,u.last_login_at AS "lastLoginAt",b.name AS "branchName",
          EXISTS(SELECT 1 FROM oauth_identities oi WHERE oi.user_id = u.id AND oi.provider = 'google') AS "googleLinked",
          (SELECT count(*)::int FROM (SELECT DISTINCT code FROM (${effectivePermissionCodesSql('u.id')}) ep_codes) ep_total) AS "permissionCount",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('id',g.id,'permission',p.code,'startsAt',g.starts_at,'expiresAt',g.expires_at,'note',g.note,'active',(g.starts_at<=now() AND g.expires_at>now())) ORDER BY g.expires_at)
            FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id WHERE g.user_id=u.id AND g.revoked_at IS NULL),'[]'::jsonb) AS grants
        FROM users u
        LEFT JOIN branches b ON b.id = u.branch_id
        WHERE ($1::uuid IS NULL OR u.branch_id=$1)
        ORDER BY u.created_at DESC LIMIT 100`,
            [actor.branchId]
          )
        : Promise.resolve({ rows: [] }),
      query<{ value: { enabled: boolean; message: string } }>(
        `SELECT value FROM settings WHERE branch_id IS NULL AND key = 'maintenance_mode' LIMIT 1`
      ),
      can("backend.audit")
        ? query<{
            action: string;
            entityType: string;
            username: string | null;
            createdAt: string;
          }>(`
        SELECT a.action, a.entity_type AS "entityType", u.username, a.created_at AS "createdAt"
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.user_id
        WHERE ($1::uuid IS NULL OR u.branch_id=$1)
        ORDER BY a.created_at DESC LIMIT 50`, [actor.branchId])
        : Promise.resolve({ rows: [] }),
      can("system.admin")
        ? query<{ value: Record<string, unknown> }>(
            `SELECT value FROM settings WHERE branch_id IS NULL AND key = 'application' LIMIT 1`
          )
        : Promise.resolve({ rows: [] }),
      query<{ count: string }>(
        `SELECT COUNT(DISTINCT oi.user_id)::text AS count
         FROM oauth_identities oi
         JOIN users u ON u.id = oi.user_id
         WHERE oi.provider = 'google' AND ($1::uuid IS NULL OR u.branch_id = $1)`,
        [actor.branchId]
      ),
    ]);

    const serverGoogleId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const publicGoogleId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim();
    const effectiveGoogleId = serverGoogleId || publicGoogleId;

    return NextResponse.json(
      {
        actor: { username: actor.username, displayName: actor.displayName },
        capabilities: {
          license: actor.permissions.includes('system.admin'),
          manage: !actor.branchId && can("backend.manage"),
          maintenance: !actor.branchId && can("backend.maintenance"),
          users: can("backend.users"),
          userManagement: can("backend.users") && can("users.manage"),
          applicationSettings: can("system.admin"),
          branchSettings: can("settings.manage") && can("dashboard.view"),
          backup: !actor.branchId && can("backend.backup"),
          audit: can("backend.audit"),
        },
        grantablePermissions: can("backend.users")
          ? actor.permissions.includes("system.admin")
            ? permissionCatalog
            : permissionCatalog.filter((permission) =>
                permanentPermissions.includes(permission)
              )
          : [],
        database: {
          status: "connected",
          name: database.rows[0]?.database ?? "unknown",
          version: database.rows[0]?.version ?? "unknown",
          size: database.rows[0]?.size ?? "unknown",
          encoding: database.rows[0]?.encoding ?? "unknown",
          checkedAt: new Date().toISOString(),
        },
        counts: counts.rows[0] ?? {
          users: "0",
          branches: "0",
          products: "0",
          sales: "0",
          auditLogs: "0",
          notifications: "0",
        },
        maintenance: maintenance.rows[0]?.value ?? {
          enabled: false,
          message: "الموقع تحت الصيانة مؤقتًا. سنعود للعمل قريبًا.",
        },
        activity: activity.rows,
        applicationSettings: can("system.admin") ? applicationSettings.rows[0]?.value ?? {
          company: "Nexus POS",
          systemMode: "hybrid",
          currency: "EGP",
          tax: 14,
          maxDiscount: 100,
          allowCredit: true,
          customerRequired: false,
          printAfterSale: false,
          holdSales: true,
          barcodeAutoFocus: true,
        } : null,
        googleAuth: {
          configured: Boolean(effectiveGoogleId),
          frontendConfigured: Boolean(publicGoogleId),
          backendConfigured: Boolean(serverGoogleId || publicGoogleId),
          idsMatch: Boolean(serverGoogleId && publicGoogleId && serverGoogleId === publicGoogleId),
          clientIdPreview: canViewInfra
            ? (effectiveGoogleId.length > 24
                ? `${effectiveGoogleId.slice(0, 14)}…${effectiveGoogleId.slice(-26)}`
                : effectiveGoogleId || null)
            : null,
          linkedUsersCount: Number(googleLinkedCount.rows[0]?.count ?? 0),
        },
        users: users.rows,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return jsonError(error);
  }
}
