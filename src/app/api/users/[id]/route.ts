import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { transaction } from '@/lib/server/db';
import { assertActorBranch, assertPermissionGrant, AuthorizationError, requireBackendPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';
import { hashPassword } from '@/lib/security/passwords';
import { newPasswordValue } from '@/lib/security/password-policy';
import { permissionCatalog } from '@/lib/permissions';
import { effectiveUserPermissionCodes, permanentUserPermissionCodes } from '@/lib/server/effective-permissions';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireBackendPermission('backend.users');
    await requirePermission('users.manage');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid user update.');
    const changingPassword = Object.prototype.hasOwnProperty.call(body, 'password');
    if (changingPassword && !actor.permissions.includes('system.admin')) throw new AuthorizationError('Only administrators can reset user passwords.');
    const password = changingPassword ? newPasswordValue(body.password) : undefined;
    const { id } = await context.params;
    requiredUuid(id, 'User');
    if ('permissions' in body && (!Array.isArray(body.permissions) || body.permissions.some((value: unknown) => typeof value !== 'string'))) throw new Error('VALIDATION:Choose valid permissions for the user.');
    const requestedPermissions: unknown[] | null = Array.isArray(body.permissions) ? body.permissions : null;
    const permissions = requestedPermissions ? [...new Set(requestedPermissions as string[])] : null;
    if (permissions && (!permissions.length || permissions.some(permission => !permissionCatalog.includes(permission as typeof permissionCatalog[number])))) throw new Error('VALIDATION:Choose valid permissions for the user.');
    const permanentActorPermissions = await permanentUserPermissionCodes(actor.id);
    const permanentActor = { ...actor, permissions: permanentActorPermissions };
    if (permissions) assertPermissionGrant(permanentActor, permissions);
    if (id === actor.id && body.active === false) throw new Error('VALIDATION:You cannot disable your own account.');
    if (id === actor.id && permissions && !permanentActorPermissions.includes('system.admin')) {
      throw new AuthorizationError('You cannot modify your own permissions.');
    }
    await transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(72341021)');
      const target = await client.query<{ id: string; branch_id: string | null }>('SELECT id, branch_id FROM users WHERE id = $1 FOR UPDATE', [id]);
      if (!target.rows[0]) throw new Error('VALIDATION:User was not found.');
      if (actor.branchId && !target.rows[0].branch_id) throw new AuthorizationError('You cannot manage a global account.');
      if (target.rows[0].branch_id) assertActorBranch(actor, target.rows[0].branch_id);
      const targetPermissions = await effectiveUserPermissionCodes(id, client);
      assertPermissionGrant(permanentActor, targetPermissions);
      if ((body.active === false || (permissions && !permissions.includes('system.admin'))) && targetPermissions.includes('system.admin')) {
        const others = await client.query(`SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN role_permissions rp ON rp.role_id = ur.role_id JOIN permissions p ON p.id = rp.permission_id WHERE u.active AND u.id <> $1 AND p.code = 'system.admin' LIMIT 1`, [id]);
        if (!others.rowCount) throw new Error('VALIDATION:Keep at least one active administrator.');
      }
      if (typeof body.active === 'boolean') {
        await client.query('UPDATE users SET active = $2, updated_at = now() WHERE id = $1', [id, body.active]);
        if (body.active === false) {
          await client.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        }
      }
      if (password !== undefined) {
        await client.query('UPDATE users SET password_hash = $2, failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = $1', [id, await hashPassword(password)]);
        await client.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        await client.query('UPDATE password_reset_requests SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [id]);
        await client.query('UPDATE password_reset_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [id]);
        await client.query("INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1,'USER_PASSWORD_RESET','user',$2)", [actor.id, id]);
      }
      if (permissions) {
        // Replace this user's effective permissions without editing a shared role.
        const role = await client.query<{ id: string }>(`SELECT r.id FROM roles r JOIN user_roles ur ON ur.role_id = r.id
          WHERE ur.user_id = $1 AND r.description = 'Per-user permission role' AND NOT r.is_system
            AND NOT EXISTS (SELECT 1 FROM user_roles other WHERE other.role_id=r.id AND other.user_id<>$1)
          ORDER BY r.id LIMIT 1 FOR UPDATE OF r`, [id]);
        const roleId = role.rows[0]?.id ?? (await client.query<{ id: string }>(
          `INSERT INTO roles (code,name,description) VALUES ($1,$2,'Per-user permission role') RETURNING id`,
          [`USER_${id}_${randomUUID()}`, `Permissions: ${id}`]
        )).rows[0].id;
        await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
        const rows = await client.query<{ id: string }>('SELECT id FROM permissions WHERE code = ANY($1::text[])', [permissions]);
        if (rows.rowCount !== permissions.length) throw new Error('VALIDATION:Some permissions are not configured in the database.');
        for (const permission of rows.rows) await client.query('INSERT INTO role_permissions (role_id, permission_id) VALUES ($1,$2)', [roleId, permission.id]);
        await client.query('DELETE FROM user_roles WHERE user_id=$1', [id]);
        await client.query('INSERT INTO user_roles (user_id,role_id) VALUES ($1,$2)', [id, roleId]);
      }
      if (permissions || typeof body.active === 'boolean') await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data) VALUES ($1,'USER_PERMISSIONS_UPDATED','user',$2,$3)`, [actor.id, id, JSON.stringify({ active: body.active, permissions })]);
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
