import type { Actor } from '@/lib/server/auth';

/**
 * RBAC Permission Helpers for AI Assistant
 */
export function canViewSales(actor?: Actor | null): boolean {
  if (!actor) return false;
  return actor.permissions.includes('system.admin') ||
         actor.permissions.includes('sales.view') ||
         actor.permissions.includes('reports.view');
}

export function canViewInventory(actor?: Actor | null): boolean {
  if (!actor) return false;
  return actor.permissions.includes('system.admin') ||
         actor.permissions.includes('inventory.view') ||
         actor.permissions.includes('products.view');
}

export function canViewShifts(actor?: Actor | null): boolean {
  if (!actor) return false;
  return actor.permissions.includes('system.admin') ||
         actor.permissions.includes('cash.view') ||
         actor.permissions.includes('reports.view');
}

