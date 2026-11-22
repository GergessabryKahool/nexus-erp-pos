import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { transaction, query } from '@/lib/server/db';
import { assertActorBranch, assertPermissionGrant, requireAnyPermission, requireBackendPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString } from '@/lib/server/http';
import { hashPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { permissionCatalog } from '@/lib/permissions';
import { optionalUuid } from '@/lib/domain/request-validation';
import { customerServicePermissions, supervisorPermissions, supportApproverPermissions, type UserRolePreset } from '@/lib/role-presets';
import { effectivePermissionCodesSql, permanentUserPermissionCodes } from '@/lib/server/effective-permissions';
import { authEmail, authString } from '@/lib/security/auth-input';

const rolePresets={SUPERVISOR:supervisorPermissions,CUSTOMER_SERVICE:customerServicePermissions,SUPPORT_APPROVER:supportApproverPermissions} satisfies Record<UserRolePreset,readonly string[]>;
const rolePresetNames:Record<UserRolePreset,string>={SUPERVISOR:'مشرف',CUSTOMER_SERVICE:'خدمة العملاء',SUPPORT_APPROVER:'مسؤول اعتماد الشكاوى'};

export async function GET() {
  try {
    const actor = await requireBackendPermission('backend.users');
    await requireAnyPermission('users.view', 'users.manage');
    const users = await query(`SELECT u.id, u.username, u.display_name AS "displayName", u.email, u.active, b.name AS "branchName",
      (SELECT string_agg(r.name,', ') FROM user_roles ur2 JOIN roles r ON r.id=ur2.role_id WHERE ur2.user_id=u.id) AS "roleName",
      COALESCE((SELECT array_agg(code ORDER BY code) FROM (
        SELECT DISTINCT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id
        JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=u.id
      ) permanent_permissions), '{}'::text[]) AS permissions,
      COALESCE((SELECT array_agg(code ORDER BY code) FROM (${effectivePermissionCodesSql('u.id')}) effective_permissions), '{}'::text[]) AS "effectivePermissions"
      FROM users u LEFT JOIN branches b ON b.id = u.branch_id
      WHERE ($1::uuid IS NULL OR u.branch_id = $1)
      ORDER BY u.created_at DESC`, [actor.branchId]);
    const permanentActorPermissions = await permanentUserPermissionCodes(actor.id);
    const isAdmin = permanentActorPermissions.includes('system.admin');
    return NextResponse.json({ users: users.rows.map(user => ({
      ...user,
      canManage: isAdmin || (actor.permissions.includes('users.manage') && user.effectivePermissions.every((permission: string) => permanentActorPermissions.includes(permission))),
    })), permissionCatalog: isAdmin ? permissionCatalog : permissionCatalog.filter(permission => permanentActorPermissions.includes(permission)) });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requireBackendPermission('backend.users');
    await requirePermission('users.manage');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const username = requiredString(body.username, 'Username').toLowerCase();
    if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw new Error('VALIDATION:Username must be 3–64 lowercase letters, digits, dots, underscores, or hyphens.');
    const displayName = authString(body.displayName, 'Display name', 150);
    const email = body.email === undefined || body.email === null || body.email === '' ? null : authEmail(body.email);
    const password = newPasswordValue(body.password);
    const rolePreset=body.rolePreset===undefined||body.rolePreset===''?null:body.rolePreset as UserRolePreset;
    if(rolePreset&&!Object.hasOwn(rolePresets,rolePreset))throw new Error('VALIDATION:Unknown role preset.');
    if (!rolePreset && (!Array.isArray(body.permissions) || body.permissions.some((value: unknown) => typeof value !== 'string'))) throw new Error('VALIDATION:Choose valid permissions for the user.');
    const requestedPermissions: unknown[] = rolePreset?rolePresets[rolePreset]:body.permissions as unknown[];
    const permissions = [...new Set(requestedPermissions.filter((value): value is string => typeof value === 'string'))];
    if (!permissions.length || permissions.some(permission => !permissionCatalog.includes(permission as typeof permissionCatalog[number]))) throw new Error('VALIDATION:Choose valid permissions for the user.');
    const permanentActorPermissions = await permanentUserPermissionCodes(actor.id);
    assertPermissionGrant({ ...actor, permissions: permanentActorPermissions }, permissions);
    const branchId = optionalUuid(body.branchId, 'Branch') || actor.branchId || null;
    if(rolePreset&&!branchId)throw new Error('VALIDATION:Role preset users must be assigned to a branch.');
    if (branchId) assertActorBranch(actor, branchId);
    const created = await transaction(async client => {
      const user = await client.query<{ id: string }>(`INSERT INTO users (branch_id, username, email, display_name, password_hash, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,now(),now()) RETURNING id`, [branchId, username, email, displayName, await hashPassword(password)]);
      const role = await client.query<{ id: string }>(`INSERT INTO roles (code, name, description) VALUES ($1,$2,$3) RETURNING id`, [`USER_${user.rows[0].id}`,rolePreset?rolePresetNames[rolePreset]:`Permissions: ${displayName}`, rolePreset?`Branch-scoped ${rolePreset} access`:'Per-user permission role']);
      const permissionRows = await client.query<{ id: string; code: string }>('SELECT id, code FROM permissions WHERE code = ANY($1::text[])', [permissions]);
      if (permissionRows.rowCount !== permissions.length) throw new Error('VALIDATION:Some permissions are not configured in the database.');
      for (const permission of permissionRows.rows) await client.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2)', [role.rows[0].id, permission.id]);
      await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)', [user.rows[0].id, role.rows[0].id]);
      await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data) VALUES ($1,'USER_CREATED','user',$2,$3)`, [actor.id, user.rows[0].id, JSON.stringify({ username, permissions })]);
      return user.rows[0];
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) { return jsonError(error); }
}
