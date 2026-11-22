import { cookies } from 'next/headers';
import { query } from '@/lib/server/db';
import { type Permission } from '@/lib/permissions';
import { credentialVersion, readSession, SESSION_COOKIE } from '@/lib/security/session';
import { authSessionTokenHash } from '@/lib/server/auth-sessions';
import { BACKEND_ACCESS_COOKIE, backendCredentialVersion, readBackendAccessSession } from '@/lib/security/backend-access';
import { enforceApplicationLicense } from '@/lib/security/license';
import { memoryCache } from '@/lib/server/memory-cache';
import { effectivePermissionCodesSql } from '@/lib/server/effective-permissions';

export type Actor = { id: string; username: string; displayName: string; branchId: string | null; permissions: string[] };

export class AuthenticationError extends Error {}
export class AuthorizationError extends Error {}

type BackendAccessSettings = { enabled: boolean; passwordHash: string | null; sessionDurationMinutes: number };

export function invalidateActorCache(userId?: string): void {
  if (userId) {
    memoryCache.invalidateTag(`actor:${userId}`);
  } else {
    memoryCache.invalidateTag('actor');
  }
}

async function readBackendAccessSettings(): Promise<BackendAccessSettings> {
    const result = await query<{ enabled: boolean; passwordHash: string | null; sessionDurationMinutes: number }>(
      `SELECT enabled,password_hash AS "passwordHash",session_duration_minutes AS "sessionDurationMinutes"
       FROM backend_access_settings WHERE singleton=true LIMIT 1`
    );
    return result.rows[0] ?? { enabled: false, passwordHash: null, sessionDurationMinutes: 30 };
}

export async function currentActor(): Promise<Actor | null> {
  const store = await cookies();
  return actorForSessionToken(store.get(SESSION_COOKIE)?.value);
}

/** Preserve the authenticated device when a profile/password save rotates its cookie. */
export async function currentSessionDeviceFingerprint(actor: Pick<Actor, 'id'>): Promise<string | undefined> {
  const store = await cookies();
  const session = readSession(store.get(SESSION_COOKIE)?.value);
  if (!session || session.sub !== actor.id) throw new AuthenticationError('Authentication required.');
  return session.deviceFingerprint;
}

/** Explicit token input also supports revalidating long-lived streams. */
export async function actorForSessionToken(token: string | undefined): Promise<Actor | null> {
  const session = readSession(token);
  if (!session) return null;

  // Authorization is live database state: a process-local TTL would delay logout,
  // password changes, branch changes and permission revocation on other instances.
    const result = await query<Actor & { passwordHash: string }>(`
      SELECT u.id,u.username,u.display_name AS "displayName",u.branch_id AS "branchId",u.password_hash AS "passwordHash",
        COALESCE((SELECT array_agg(code ORDER BY code) FROM (
          ${effectivePermissionCodesSql('u.id')}
        ) effective_permissions), '{}'::text[]) AS permissions
      FROM users u JOIN auth_sessions s ON s.user_id=u.id AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>now()
      WHERE u.id=$1 AND u.active=true`, [session.sub, authSessionTokenHash(token!)]);
    const row = result.rows[0];
    if (!row || session.credentialVersion !== credentialVersion(row.passwordHash)) return null;
    if (!row.permissions.includes('system.admin')) {
      const device = await query<{ allowed: boolean }>(`
        SELECT CASE WHEN device_enforcement='off' THEN true ELSE EXISTS (
          SELECT 1 FROM authorized_devices WHERE device_fingerprint=$1 AND status='active'
            AND (expires_at IS NULL OR expires_at>now())
        ) END AS allowed FROM app_license_state WHERE singleton=true`, [session.deviceFingerprint ?? null]);
      if (!device.rows[0]?.allowed) return null;
    } else if (session.deviceFingerprint) {
      const blocked = await query<{ blocked: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM authorized_devices WHERE device_fingerprint=$1 AND status='blocked'
         ) AS blocked`,
        [session.deviceFingerprint],
      );
      if (blocked.rows[0]?.blocked) return null;
    }
    const { passwordHash: _private, ...actor } = row;
    return { ...actor, branchId: actor.permissions.includes('system.admin') ? null : actor.branchId };
}

export async function requireActor(options: { allowUnlicensed?: boolean } = {}): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) throw new AuthenticationError('Authentication required.');
  if (!options.allowUnlicensed) await enforceApplicationLicense();
  return actor;
}

export async function requirePermission(permission: Permission): Promise<Actor> {
  const actor = await requireActor({ allowUnlicensed: permission === 'backend.view' });
  assertActorPermission(actor,permission);
  return actor;
}

export function assertActorPermission(actor:Actor,permission:Permission):void {
  if (!actor.permissions.includes('system.admin') && !actor.permissions.includes(permission)) {
    throw new AuthorizationError('You do not have permission for this operation.');
  }
}

export async function requireAnyPermission(...permissions: Permission[]): Promise<Actor> {
  const actor = await requireActor();
  if (!actor.permissions.includes('system.admin') && !permissions.some(permission => actor.permissions.includes(permission))) throw new AuthorizationError('You do not have permission for this operation.');
  return actor;
}

export async function backendAccessState(actor: Actor) {
  const settings = await readBackendAccessSettings();
  if (!settings.enabled || !settings.passwordHash) return { enabled: false, unlocked: true, sessionDurationMinutes: settings.sessionDurationMinutes };
  const store = await cookies();
  const session = readBackendAccessSession(store.get(BACKEND_ACCESS_COOKIE)?.value);
  const unlocked = Boolean(session && session.sub === actor.id && session.credentialVersion === backendCredentialVersion(settings.passwordHash));
  return { enabled: true, unlocked, sessionDurationMinutes: settings.sessionDurationMinutes };
}

export async function requireBackendPermission(permission: Permission): Promise<Actor> {
  const actor = await requirePermission(permission);
  const access = await backendAccessState(actor);
  if (!access.unlocked) throw new AuthorizationError('Backend access password is required.');
  return actor;
}

export function assertActorBranch(actor: Actor, branchId: string) {
  if (actor.branchId && actor.branchId !== branchId) {
    throw new AuthorizationError('You do not have access to this branch.');
  }
}

export async function assertWarehouseAccess(actor: Actor, warehouseId: string) {
  const result = await query<{ branch_id: string }>('SELECT branch_id FROM warehouses WHERE id = $1 AND active = true', [warehouseId]);
  const warehouse = result.rows[0];
  if (!warehouse) throw new Error('VALIDATION:Warehouse was not found or is inactive.');
  assertActorBranch(actor, warehouse.branch_id);
}

export function assertPermissionGrant(actor: Actor, permissions: string[]) {
  if (!actor.permissions.includes('system.admin') && permissions.some(permission => !actor.permissions.includes(permission))) {
    throw new AuthorizationError('You cannot grant permissions you do not hold.');
  }
}
