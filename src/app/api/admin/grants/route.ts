import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, assertPermissionGrant, AuthorizationError, requireBackendPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { transaction } from '@/lib/server/db';
import { permissionCatalog } from '@/lib/permissions';
import { permanentUserPermissionCodes } from '@/lib/server/effective-permissions';

function date(value: unknown, label: string, fallback?: Date) {
  if ((value === undefined || value === null || value === '') && fallback) return fallback;
  if (typeof value !== 'string' || !value.trim()) throw new Error(`VALIDATION:${label} is required.`);
  const result = new Date(value);
  if (!Number.isFinite(result.getTime())) throw new Error(`VALIDATION:${label} is invalid.`);
  return result;
}
function note(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000) throw new Error(`VALIDATION:${label} must contain 1–1000 characters.`);
  return value.trim();
}
async function target(client: { query: Function }, userId: string, actor: Awaited<ReturnType<typeof requireBackendPermission>>) {
  const user = (await client.query('SELECT id,branch_id FROM users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
  if (!user) throw new Error('VALIDATION:User was not found.');
  if (actor.branchId && !user.branch_id) throw new AuthorizationError('You cannot manage a global account.');
  if (user.branch_id) assertActorBranch(actor, user.branch_id);
  return user;
}

export async function POST(request: Request) {
  try {
    const actor = await requireBackendPermission('backend.users');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid permission grant request.');
    const action = requiredString(body.action, 'Action');
    const permanentActor = { ...actor, permissions: await permanentUserPermissionCodes(actor.id) };
    if (action === 'grant') {
      const userId = requiredUuid(body.userId, 'User');
      if (userId === actor.id) throw new AuthorizationError('You cannot issue temporary permissions to yourself.');
      const permission = requiredString(body.permission, 'Permission');
      if (!permissionCatalog.includes(permission as typeof permissionCatalog[number])) throw new Error('VALIDATION:Permission is not configured.');
      assertPermissionGrant(permanentActor, [permission]);
      const startsAt = date(body.startsAt, 'Start time', new Date());
      const expiresAt = date(body.expiresAt, 'Expiry time');
      if (startsAt.getTime() < Date.now() - 5 * 60_000 || startsAt.getTime() > Date.now() + 366 * 24 * 60 * 60_000 || expiresAt.getTime() <= startsAt.getTime() || expiresAt.getTime() - startsAt.getTime() > 366 * 24 * 60 * 60_000) throw new Error('VALIDATION:Grant must start now or within one year and expire within one year.');
      const result = await transaction(async client => {
        await target(client, userId, actor);
        const permissionRow = (await client.query<{ id: string }>('SELECT id FROM permissions WHERE code=$1 FOR KEY SHARE', [permission])).rows[0];
        if (!permissionRow) throw new Error('VALIDATION:Permission is missing from the database.');
        await client.query(`UPDATE user_permission_grants SET revoked_at=now(),revoked_by=$2,revocation_reason='Replaced by a new temporary grant'
          WHERE user_id=$1 AND permission_id=$3 AND revoked_at IS NULL`, [userId, actor.id, permissionRow.id]);
        const grant = (await client.query(`INSERT INTO user_permission_grants(user_id,permission_id,starts_at,expires_at,note,created_by) VALUES($1,$2,$3,$4,$5,$6)
          RETURNING id,starts_at AS "startsAt",expires_at AS "expiresAt"`, [userId, permissionRow.id, startsAt.toISOString(), expiresAt.toISOString(), note(body.note, 'Grant note'), actor.id])).rows[0];
        await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'TEMP_PERMISSION_GRANTED','user_permission_grant',$2,$3::jsonb)`, [actor.id, grant.id, JSON.stringify({ userId, permission, startsAt: grant.startsAt, expiresAt: grant.expiresAt })]);
        return { ...grant, permission };
      });
      return NextResponse.json(result, { status: 201 });
    }
    if (action === 'revoke') {
      const grantId = requiredUuid(body.grantId, 'Grant');
      const result = await transaction(async client => {
        const grant = (await client.query(`SELECT g.*,p.code,u.branch_id FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id JOIN users u ON u.id=g.user_id WHERE g.id=$1 FOR UPDATE`, [grantId])).rows[0];
        if (!grant || grant.revoked_at) throw new Error('VALIDATION:Active temporary permission grant was not found.');
        if (actor.branchId && !grant.branch_id) throw new AuthorizationError('You cannot manage a global account.');
        if (grant.branch_id) assertActorBranch(actor, grant.branch_id);
        assertPermissionGrant(permanentActor, [grant.code]);
        const reason = note(body.reason, 'Revocation reason');
        await client.query('UPDATE user_permission_grants SET revoked_at=now(),revoked_by=$2,revocation_reason=$3 WHERE id=$1', [grantId, actor.id, reason]);
        await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'TEMP_PERMISSION_REVOKED','user_permission_grant',$2,$3::jsonb)`, [actor.id, grantId, JSON.stringify({ userId: grant.user_id, permission: grant.code, reason })]);
        return { id: grantId, revoked: true };
      });
      return NextResponse.json(result);
    }
    throw new Error('VALIDATION:Unknown grant action.');
  } catch (error) { return jsonError(error); }
}
