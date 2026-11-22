import { AuthorizationError, type Actor } from '@/lib/server/auth';

export const supportPermissions = ['support.view','support.create','support.reply','support.manage','support.approve','support.assign'] as const;

export function hasPermission(actor: Actor, permission: string) {
  return actor.permissions.includes('system.admin') || actor.permissions.includes(permission);
}

export function canViewAllSupportTickets(actor: Actor) {
  return ['support.view','support.manage','support.approve','support.assign'].some(permission => hasPermission(actor, permission));
}

export function assertCanViewSupportTicket(actor: Actor, ticket: { branchId: string; createdBy: string }) {
  if (actor.branchId && actor.branchId !== ticket.branchId) throw new AuthorizationError('You do not have access to this branch.');
  if (!canViewAllSupportTickets(actor) && ticket.createdBy !== actor.id) {
    throw new AuthorizationError('You do not have access to this ticket.');
  }
}

