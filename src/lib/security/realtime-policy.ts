import type { Actor } from '@/lib/server/auth';
import type { RealtimeEvent } from '@/lib/server/realtime-events';

const eventPermissions: Record<string, readonly string[]> = {
  'order:new': ['restaurant.orders','restaurant.kitchen','restaurant.tables','restaurant.delivery'],
  'kitchen:update': ['restaurant.orders','restaurant.kitchen','restaurant.tables','restaurant.delivery'],
  'shipping:status_changed': ['online.view','online.dispatch'],
  'payment:pending': ['cash.view','accounting.view','accounting.reconcile','online.finance'],
  'payment:confirmed': ['cash.view','accounting.view','accounting.reconcile','online.finance'],
  'payment:rejected': ['cash.view','accounting.view','accounting.reconcile','online.finance'],
  'payment:expired': ['cash.view','accounting.view','accounting.reconcile','online.finance'],
  'payment:cancelled': ['cash.view','accounting.view','accounting.reconcile','online.finance'],
  'shift:open': ['cash.view','shifts.open','shifts.close','sales.create'],
  'shift:cash': ['cash.view','shifts.open','shifts.close','sales.create'],
  'shift:close': ['cash.view','shifts.open','shifts.close','sales.create'],
  'sale:completed': ['cash.view','sales.view','reports.view','dashboard.view'],
};

export function canReceiveRealtimeEvent(actor: Actor, event: RealtimeEvent): boolean {
  const permissions = eventPermissions[event.type];
  const branchId = event.payload.branchId;
  if (!permissions || typeof branchId !== 'string' || !branchId) return false;
  if (actor.permissions.includes('system.admin')) return true;
  return (!actor.branchId || actor.branchId === branchId) && permissions.some(permission => actor.permissions.includes(permission));
}
