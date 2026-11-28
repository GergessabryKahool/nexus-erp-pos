import { strictFields } from '@/lib/domain/request-validation';
import { permissionCatalog } from '@/lib/permissions';
import { newPasswordValue } from '@/lib/security/password-policy';
import { assertPermissionGrant, AuthorizationError, type Actor } from '@/lib/server/auth';

export type ParsedUserUpdate = {
  active?: boolean;
  password?: string;
  permissions: string[] | null;
};

/** Validates PATCH /api/users/[id] with an explicit field allow-list and permanent permissions. */
export function parseUserUpdateRequest(
  body: Record<string, unknown>,
  actorId: string,
  targetId: string,
  permanentActor: Actor,
): ParsedUserUpdate {
  strictFields(body, ['active', 'password', 'permissions']);
  if (body.active !== undefined && typeof body.active !== 'boolean') {
    throw new Error('VALIDATION:Invalid active status flag.');
  }
  const changingPassword = Object.prototype.hasOwnProperty.call(body, 'password');
  if (changingPassword && !permanentActor.permissions.includes('system.admin')) {
    throw new AuthorizationError('Only permanent administrators can reset user passwords.');
  }
  const password = changingPassword ? newPasswordValue(body.password) : undefined;
  if ('permissions' in body && (!Array.isArray(body.permissions) || body.permissions.some((value: unknown) => typeof value !== 'string'))) {
    throw new Error('VALIDATION:Choose valid permissions for the user.');
  }
  const requestedPermissions: unknown[] | null = Array.isArray(body.permissions) ? body.permissions : null;
  const permissions = requestedPermissions ? [...new Set(requestedPermissions as string[])] : null;
  if (permissions && (!permissions.length || permissions.some(permission => !permissionCatalog.includes(permission as typeof permissionCatalog[number])))) {
    throw new Error('VALIDATION:Choose valid permissions for the user.');
  }
  if (permissions) assertPermissionGrant(permanentActor, permissions);
  if (targetId === actorId && body.active === false) {
    throw new Error('VALIDATION:You cannot disable your own account.');
  }
  if (targetId === actorId && permissions && !permanentActor.permissions.includes('system.admin')) {
    throw new AuthorizationError('You cannot modify your own permissions.');
  }
  return {
    active: typeof body.active === 'boolean' ? body.active : undefined,
    password,
    permissions,
  };
}
