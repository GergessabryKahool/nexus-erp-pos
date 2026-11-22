import { createHash } from 'node:crypto';
import { actions } from '@/lib/server/actions';
import { AuthorizationError, type Actor } from '@/lib/server/auth';
import { transaction } from '@/lib/server/db';
import { ConflictError } from '@/lib/server/errors';
import { runExtendedAction } from '@/lib/server/extended-action-service';
import { parseActionInput, type ActionResult } from '@/lib/domain/action-input';
import { actionAudit, actionLookups, lockActionRequest, priorActionRequest, saveActionRequest } from '@/lib/server/action-repository';
import { runInventoryAction } from '@/lib/server/action-inventory-repository';
import { runReservationAction } from '@/lib/server/action-reservations-repository';
import { runPeopleAction } from '@/lib/server/action-people-repository';
import { runFinanceAction } from '@/lib/server/action-finance-repository';
import { readIdempotencyResult } from '@/lib/security/idempotency-result';

export function actionForActor(key: string, actor: Actor) {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(key) || !Object.hasOwn(actions, key)) throw new Error('VALIDATION:Unknown action.');
  const config = actions[key];
  if (!actor.permissions.includes('system.admin') && !actor.permissions.includes(config.permission)) throw new AuthorizationError('You do not have permission for this operation.');
  return config;
}

export async function actionData(action: string, actor: Actor) {
  const config = actionForActor(action, actor);
  return { ...config, lookups: await actionLookups(config.fields.flatMap(field => field.reference ? [field.reference] : []), actor) };
}

function savedResult(value: unknown): ActionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Saved operation result is invalid.');
  const result = value as Record<string, unknown>;
  if (typeof result.id !== 'string') throw new Error('Saved operation result is invalid.');
  return { ...result, id: result.id };
}

export async function executeAction(action: string, value: unknown, actor: Actor): Promise<ActionResult> {
  const config = actionForActor(action, actor);
  const body = parseActionInput(config.fields, value);
  const requestKey = body.requestKey;
  const requestHash = createHash('sha256').update(JSON.stringify(body.values)).digest('hex');
  return transaction(async client => {
    await lockActionRequest(client, actor.id, requestKey);
    const previous = await priorActionRequest(client, actor.id, requestKey);
    if (previous) {
      if (previous.operation !== action || previous.request_hash !== requestHash) throw new ConflictError('This request key was already used for a different operation.');
      return savedResult(readIdempotencyResult(previous.result, { actorId: actor.id, requestKey, operation: action }));
    }
    let result: ActionResult;
    if (['stock-count', 'stock-reserve', 'stock-release'].includes(action)) result = await runInventoryAction(client, action, body, actor);
    else if (['reservation-create', 'reservation-cancel'].includes(action)) result = await runReservationAction(client, action, body, actor);
    else if (['hr-checkin', 'hr-checkout', 'leave-request', 'payroll-run', 'leave-decision', 'payroll-approve'].includes(action)) result = await runPeopleAction(client, action, body, actor);
    else if (['journal', 'expense', 'income', 'supplier-invoice', 'customer-payment', 'supplier-payment'].includes(action)) result = await runFinanceAction(client, action, body, actor);
    else result = await runExtendedAction(client, action, body, actor);
    await actionAudit(client, actor.id, action, config.history, result.id, body.values);
    await saveActionRequest(client, actor.id, requestKey, action, requestHash, result);
    return result;
  });
}
