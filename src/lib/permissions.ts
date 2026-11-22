import { onlinePermissions } from '@/lib/online-config';

export const permissionCatalog = [
  'salesportal.access',
  'devices.inspect','devices.service','online.shipping','online.commissions',
  ...onlinePermissions,
  'backend.view', 'backend.manage', 'backend.maintenance', 'backend.users', 'backend.backup', 'backend.audit',
  'system.admin', 'dashboard.view', 'products.view', 'products.create', 'products.edit', 'products.archive',
  'inventory.view', 'inventory.receive', 'inventory.issue', 'inventory.adjust', 'inventory.count', 'inventory.transfer',
  'transfers.create', 'transfers.approve', 'transfers.dispatch', 'transfers.receive',
  'purchases.view', 'purchases.create', 'purchases.approve', 'purchases.receive', 'purchases.pay',
  'sales.view', 'sales.create', 'sales.return', 'sales.discount', 'sales.void',
  'customers.view', 'customers.manage', 'suppliers.view', 'suppliers.manage',
  'cash.view', 'cash.move', 'shifts.open', 'shifts.close',
  'accounting.view', 'accounting.journal', 'accounting.reconcile',
  'reports.view', 'users.view', 'users.manage', 'roles.manage', 'settings.manage',
  'settings.identity', 'settings.tax', 'settings.sales', 'settings.receipts', 'settings.operations', 'settings.inventory', 'audit.view',
  'restaurant.tables', 'restaurant.orders', 'restaurant.kitchen', 'restaurant.recipes', 'restaurant.delivery',
  'hr.view', 'hr.manage', 'notifications.view',
  'support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'
] as const;

export type Permission = typeof permissionCatalog[number];
