import assert from 'node:assert/strict';
import test from 'node:test';
import { activeShellShortcut, shellHomeDestination, shellShortcuts } from '../src/features/retail/shell-navigation';

test('shell offers existing complete restaurant destinations to an administrator', () => {
  const items = shellShortcuts(['system.admin']);
  assert.deepEqual(items.map(item => item.id), ['overview', 'orders', 'floor', 'reservations', 'menu', 'inventory', 'staff', 'reports']);
  assert.equal(items.find(item => item.id === 'orders')?.destination, 'restaurant-orders');
  assert.equal(items.find(item => item.id === 'menu')?.destination, 'restaurant-menu-items');
});

test('shell shortcuts honor staff permissions and retail sales do not open restaurant orders', () => {
  assert.deepEqual(shellShortcuts(['sales.create']).map(item => item.destination), ['pos-new']);
  assert.deepEqual(shellShortcuts(['reports.view']).map(item => item.destination), ['report-daily']);
  assert.equal(shellShortcuts(['users.view']).length, 0);
  assert.equal(shellShortcuts(['backend.users', 'users.view'])[0].destination, 'settings-users');
  assert.equal(shellHomeDestination(['online.view']), 'online-dashboard');
  assert.equal(shellHomeDestination([]), 'profile');
});

test('shell active states distinguish restaurant floor, menu, reservations and order screens', () => {
  for (const [destination, expected] of [['restaurant-floor', 'floor'], ['restaurant-table-orders', 'floor'], ['restaurant-reservations', 'reservations'], ['restaurant-menu-items', 'menu'], ['restaurant-kitchen-board', 'orders'], ['inventory-control', 'inventory'], ['hr-employees', 'staff'], ['report-daily', 'reports'], ['profile', '']]) assert.equal(activeShellShortcut(destination), expected);
});

test('retail mode keeps restaurant destinations out of shell shortcuts', () => {
  const destinations = shellShortcuts(['system.admin'], 'retail').map(item => item.destination);
  assert.equal(destinations.includes('sales-invoices'), true);
  assert.equal(destinations.includes('products-list'), true);
  assert.equal(destinations.some(destination => destination.startsWith('restaurant')), false);
  assert.equal(shellHomeDestination(['restaurant.orders'], 'retail'), 'profile');
});
