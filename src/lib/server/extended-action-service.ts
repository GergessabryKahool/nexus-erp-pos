import type { PoolClient } from 'pg';
import type { ActionInput, ActionResult } from '@/lib/domain/action-input';
import { extendedActions } from '@/lib/server/extended-actions';
import { AuthorizationError, type Actor } from '@/lib/server/auth';
import { executeExtendedAction } from '@/lib/server/extended-action-repository';

export async function runExtendedAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<ActionResult> {
  const config = Object.hasOwn(extendedActions, action) ? extendedActions[action] : null;
  if (!config) throw new Error('VALIDATION:Unknown extended action.');
  if (!actor.permissions.includes('system.admin') && !actor.permissions.includes(config.permission)) throw new AuthorizationError('You do not have permission for this operation.');
  return executeExtendedAction(client, action, body, actor);
}
