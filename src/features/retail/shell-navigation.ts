export type ShellShortcut = { id: string; destination: string; ar: string; en: string };
export type ShellMode = 'retail' | 'restaurant' | 'hybrid';

/** Shell shortcuts use existing destinations; server permissions remain authoritative. */
export function shellShortcuts(permissions: readonly string[], mode: ShellMode = 'hybrid'): ShellShortcut[] {
  const can = (...required: string[]) => permissions.includes('system.admin') || required.some(permission => permissions.includes(permission));
  const restaurant = mode !== 'retail' && can('restaurant.orders', 'restaurant.kitchen', 'restaurant.tables', 'restaurant.delivery');
  const items: ShellShortcut[] = [];
  if (can('dashboard.view') || restaurant) items.push({ id: 'overview', destination: can('dashboard.view') ? 'dashboard' : 'restaurant', ar: 'نظرة عامة', en: 'Overview' });
  if (restaurant || can('sales.view', 'sales.create')) items.push({ id: 'orders', destination: restaurant ? 'restaurant-orders' : can('sales.view') ? 'sales-invoices' : 'pos-new', ar: 'الطلبات', en: 'Orders' });
  if (mode !== 'retail' && can('restaurant.tables')) {
    items.push({ id: 'floor', destination: 'restaurant-floor', ar: 'الصالة', en: 'Floor' });
    items.push({ id: 'reservations', destination: 'restaurant-reservations', ar: 'الحجوزات', en: 'Reservations' });
  }
  if (can('products.view')) items.push({ id: 'menu', destination: restaurant ? 'restaurant-menu-items' : 'products-list', ar: restaurant ? 'القائمة' : 'الأصناف', en: restaurant ? 'Menu' : 'Products' });
  if (can('inventory.view')) items.push({ id: 'inventory', destination: 'inventory-control', ar: 'المخزون', en: 'Inventory' });
  if (can('hr.view')) items.push({ id: 'staff', destination: 'hr-employees', ar: 'الفريق', en: 'Staff' });
  else if (can('backend.users') && can('users.view', 'users.manage')) items.push({ id: 'staff', destination: 'settings-users', ar: 'الفريق', en: 'Staff' });
  if (can('reports.view')) items.push({ id: 'reports', destination: 'report-daily', ar: 'التقارير', en: 'Reports' });
  return items;
}

export function shellHomeDestination(permissions: readonly string[], mode: ShellMode = 'hybrid'): string {
  if (permissions.includes('system.admin') || permissions.includes('dashboard.view')) return 'dashboard';
  if (permissions.includes('online.view')) return 'online-dashboard';
  return shellShortcuts(permissions, mode)[0]?.destination || 'profile';
}

export function activeShellShortcut(active: string): string {
  if (active === 'dashboard' || active === 'restaurant') return 'overview';
  if (/^restaurant-(?:floor|tables|table-orders)$/.test(active)) return 'floor';
  if (active === 'restaurant-reservations') return 'reservations';
  if (/^(?:restaurant-(?:menu|categories|modifiers)|products|product-|category-)/.test(active)) return 'menu';
  if (/^(?:inventory|stock-|main-|warehouse-|transfer|branch-)/.test(active)) return 'inventory';
  if (/^(?:hr(?:-|$)|users$|settings-users$)/.test(active)) return 'staff';
  if (/^reports?$|^report-/.test(active)) return 'reports';
  if (/^(?:restaurant-|pos(?:-|$)|sales(?:-|$)|online(?:-|$))/.test(active)) return 'orders';
  return '';
}
