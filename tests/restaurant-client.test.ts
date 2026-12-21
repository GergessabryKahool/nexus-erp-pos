import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadRestaurantCatalog, loadRestaurantOrders } from '../src/features/restaurant/api';
import { CreateOrderDialog, RetryCreateOrderDialog, SettleOrderDialog } from '../src/features/restaurant/order-dialogs';
import RestaurantFloor from '../src/features/restaurant/floor';
import type { RestaurantBootstrap, RestaurantOrder } from '../src/features/restaurant/types';

const tableId = '11111111-1111-4111-8111-111111111111';
const customerId = '22222222-2222-4222-8222-222222222222';
const order: RestaurantOrder = { id: tableId, branchId: tableId, orderNumber: 'TABLE-OLD-OPEN', orderType: 'DINE_IN', status: 'COMPLETED', total: 20, tableId, tableName: 'Table 1', customerId, saleId: null, saleNumber: null, createdAt: null, items: [] };

test('table order reads use the server table filter rather than the global latest-order window', async () => {
  const previous = global.fetch;
  const paths: string[] = [];
  global.fetch = async (input) => {
    paths.push(String(input));
    return Response.json({ orders: String(input).includes('?tableId=') ? [order] : [] });
  };
  try {
    assert.deepEqual(await loadRestaurantOrders(), []);
    assert.equal((await loadRestaurantOrders(undefined, tableId))[0].orderNumber, 'TABLE-OLD-OPEN');
    assert.deepEqual(paths, ['/api/restaurant/orders', '/api/restaurant/orders?tableId=' + tableId]);
    await assert.rejects(loadRestaurantOrders(undefined, 'invalid'), /reference/);
    assert.equal(paths.length, 2);
  } finally { global.fetch = previous; }
});

test('restaurant menu loads prices for the requested branch and forwards cancellation', async () => {
  const previous = global.fetch;
  const controller = new AbortController();
  const calls: { path: string; signal: AbortSignal | null | undefined }[] = [];
  global.fetch = async (input, init) => {
    calls.push({ path: String(input), signal: init?.signal });
    const branchId = new URL(String(input), 'http://localhost').searchParams.get('branchId');
    return Response.json({ catalogLoaded: true, selectedBranchId: branchId, products: [{ id: tableId, name: branchId === tableId ? 'Branch A menu' : 'Branch B menu', inventoryUnitId: tableId, purchaseUnitId: null, hasPrice: true, price: branchId === tableId ? '20' : '35' }] });
  };
  try {
    const first = await loadRestaurantCatalog(tableId, controller.signal);
    const second = await loadRestaurantCatalog(customerId);
    assert.equal(first[0].name, 'Branch A menu');
    assert.equal(second[0].name, 'Branch B menu');
    assert.equal(second[0].price, 35);
    assert.deepEqual(calls.map(call => call.path), ['/api/bootstrap?branchId=' + tableId + '&catalog=full', '/api/bootstrap?branchId=' + customerId + '&catalog=full']);
    assert.equal(calls[0].signal, controller.signal);
  } finally { global.fetch = previous; }
});

test('restaurant menu rejects a different branch, an unloaded catalog and invalid prices', async () => {
  const previous = global.fetch;
  const product = { id: tableId, name: 'Menu item', inventoryUnitId: tableId, hasPrice: true, price: 20 };
  try {
    for (const payload of [
      { catalogLoaded: true, selectedBranchId: customerId, products: [product] },
      { catalogLoaded: false, selectedBranchId: tableId, products: [] },
      { catalogLoaded: true, selectedBranchId: tableId, products: [{ ...product, price: 'invalid' }] },
    ]) {
      global.fetch = async () => Response.json(payload);
      await assert.rejects(loadRestaurantCatalog(tableId));
    }
  } finally { global.fetch = previous; }
});

test('create and collect failures remain visible inside their active dialog', () => {
  const common = { lang: 'ar' as const, busy: false, error: 'تعذر حفظ العملية', requestKey: 'fixture-key', onClose() {} };
  const bootstrap: RestaurantBootstrap = { actor: { id: tableId, permissions: ['system.admin'] }, branches: [], warehouses: [], units: [], products: [], tables: [] };
  for (const element of [React.createElement(CreateOrderDialog, { ...common, bootstrap, initialBranchId: '', onCreate: async () => false }), React.createElement(SettleOrderDialog, { ...common, order, customers: [{ id: customerId, name: 'Customer 1' }], onSettle: async () => false })]) {
    const html = renderToStaticMarkup(element);
    assert.match(html, /role="dialog"[\s\S]*role="alert">تعذر حفظ العملية/);
  }
});

test('collection cannot offer to replace the customer already fixed on the server order', () => {
  const props = { lang: 'en' as const, busy: false, requestKey: 'fixture', customers: [{ id: customerId, name: 'Customer 1' }], onClose() {}, onSettle: async () => false };
  const linked = renderToStaticMarkup(React.createElement(SettleOrderDialog, { ...props, order }));
  assert.match(linked, /<select disabled=""[^>]*>[\s\S]*value="22222222-2222-4222-8222-222222222222" selected=""/);
  const unlinked = renderToStaticMarkup(React.createElement(SettleOrderDialog, { ...props, order: { ...order, customerId: null } }));
  assert.doesNotMatch(unlinked, /<select disabled=""/);
});

test('an uncertain create result offers the original request without editable order fields', () => {
  const bootstrap: RestaurantBootstrap = { actor: { id: tableId, permissions: ['system.admin'] }, branches: [{ id: tableId, name: 'Branch A' }], warehouses: [], units: [], products: [{ id: tableId, name: 'Original menu item', inventoryUnitId: tableId, hasPrice: true }], tables: [] };
  const html = renderToStaticMarkup(React.createElement(RetryCreateOrderDialog, { lang: 'en', bootstrap, request: { requestKey: customerId, branchId: tableId, tableId: null, customerId: null, orderType: 'TAKEAWAY', items: [{ productId: tableId, quantity: 2, modifierIds: [] }] }, busy: false, error: 'Connection lost', onClose() {}, onCreate: async () => false }));
  assert.match(html, /role="dialog"[\s\S]*Connection lost/);
  assert.match(html, /Original menu item/);
  assert.match(html, /Retry the same order/);
  assert.doesNotMatch(html, /<(?:input|select|form)\b/);
});

test('restaurant floor renders structured table cards with dialog trigger and CreateOrderDialog accepts preset table', () => {
  const floorHtml = renderToStaticMarkup(
    React.createElement(RestaurantFloor, {
      lang: 'ar',
      tables: [{ id: tableId, branchId: tableId, name: 'طاولة 1 — التراس', status: 'OCCUPIED', seats: 4 }],
      orders: [{ ...order, status: 'COMPLETED', saleId: null }],
      permissions: ['system.admin'],
      busy: false,
      ordersError: '',
      onRelease() {},
      onNewOrderForTable() {},
      onTransition() {},
      onSettle() {},
      onInvoice() {},
    }),
  );
  assert.match(floorHtml, /طاولة 1 — التراس/);
  assert.match(floorHtml, /aria-haspopup="dialog"/);
  assert.match(floorHtml, /مكتمل بانتظار التحصيل/);

  const bootstrap: RestaurantBootstrap = {
    actor: { id: tableId, permissions: ['system.admin'] },
    branches: [{ id: tableId, name: 'الفرع الرئيسي' }],
    warehouses: [{ id: customerId, branchId: tableId, name: 'المخزن الرئيسي' }],
    units: [],
    products: [],
    tables: [{ id: tableId, branchId: tableId, name: 'طاولة 1 — التراس', status: 'OCCUPIED', seats: 4 }],
  };
  const createHtml = renderToStaticMarkup(
    React.createElement(CreateOrderDialog, {
      lang: 'ar',
      bootstrap,
      initialBranchId: tableId,
      initialOrderType: 'DINE_IN',
      initialTableId: tableId,
      requestKey: 'fixture-key',
      busy: false,
      onClose() {},
      onCreate: async () => false,
    }),
  );
  assert.match(createHtml, /value="DINE_IN" selected=""/);
  assert.match(createHtml, /طاولة 1 — التراس/);
});
