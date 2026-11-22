import type { PoolClient } from 'pg';
import { query } from '@/lib/server/db';

/** Server-owned references only: never interpolate a request value as SQL. */
export function permanentPermissionCodesSql(userReference: '$1' | 'u.id') {
  if (userReference !== '$1' && userReference !== 'u.id') throw new Error('Invalid permission user reference.');
  return `
    SELECT DISTINCT p.code FROM user_roles ur
    JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id
    WHERE ur.user_id=${userReference}`;
}

export function effectivePermissionCodesSql(userReference: '$1' | 'u.id') {
  if (userReference !== '$1' && userReference !== 'u.id') throw new Error('Invalid permission user reference.');
  return `
    ${permanentPermissionCodesSql(userReference)}
    UNION
    SELECT DISTINCT p.code FROM user_permission_grants g JOIN permissions p ON p.id=g.permission_id
    WHERE g.user_id=${userReference} AND g.revoked_at IS NULL AND g.starts_at<=now() AND g.expires_at>now()`;
}

export async function permanentUserPermissionCodes(userId: string, client?: PoolClient): Promise<string[]> {
  const sql = permanentPermissionCodesSql('$1');
  const result = client
    ? await client.query<{ code: string }>(sql, [userId])
    : await query<{ code: string }>(sql, [userId]);
  return result.rows.map(row => row.code);
}

export async function effectiveUserPermissionCodes(userId: string, client?: PoolClient): Promise<string[]> {
  const sql = effectivePermissionCodesSql('$1');
  const result = client
    ? await client.query<{ code: string }>(sql, [userId])
    : await query<{ code: string }>(sql, [userId]);
  return result.rows.map(row => row.code);
}
