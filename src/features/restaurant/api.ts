import { serverApi } from '@/lib/client-api';
import { statusLabels, typeLabels, type RestaurantOrder, type RestaurantBootstrap, type RestaurantCreateRequest, type RestaurantModifier, type RestaurantSale, type RestaurantSettleRequest, type RestaurantStatus } from './types';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function object(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid restaurant response.'); return value as Record<string, unknown>; }
function text(value: unknown): string { if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid restaurant response.'); return value; }
function optionalText(value: unknown): string | null { return value == null ? null : text(value); }
function id(value: unknown): string { const result = text(value); if (!uuid.test(result)) throw new Error('Invalid restaurant record reference.'); return result; }
function optionalId(value: unknown): string | null { return value == null ? null : id(value); }
function number(value: unknown): number { if (!['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0) throw new Error('Invalid restaurant amount.'); return Number(value); }

export function parseRestaurantOrders(value: unknown): RestaurantOrder[] {
  const response = object(value);
  if (!Array.isArray(response.orders) || response.orders.length > 100) throw new Error('Invalid restaurant orders response.');
  return response.orders.map(value => {
    const row = object(value), status = text(row.status), orderType = text(row.orderType);
    if (!Object.hasOwn(statusLabels, status) || !Object.hasOwn(typeLabels, orderType) || !Array.isArray(row.items)) throw new Error('Invalid restaurant order.');
    return { id: id(row.id), branchId: id(row.branchId), orderNumber: text(row.orderNumber), status: status as RestaurantOrder['status'], orderType: orderType as RestaurantOrder['orderType'], total: number(row.total), tableId: optionalId(row.tableId), tableName: optionalText(row.tableName), customerId: optionalId(row.customerId), saleId: optionalId(row.saleId), saleNumber: optionalText(row.saleNumber), createdAt: optionalText(row.createdAt), items: row.items.map(value => { const item = object(value); return { name: text(item.name), quantity: number(item.quantity), modifiers: Array.isArray(item.modifiers) ? item.modifiers.map(value => ({ name: text(object(value).name) })) : [] }; }) };
  });
}
export async function loadRestaurantOrders(signal?: AbortSignal, tableId?: string) {
  const path = '/api/restaurant/orders' + (tableId ? '?tableId=' + encodeURIComponent(id(tableId)) : '');
  return parseRestaurantOrders(await serverApi<unknown>(path, { signal }));
}
export async function loadRestaurantCatalog(branchId: string, signal?: AbortSignal): Promise<RestaurantBootstrap['products']> {
  const branch = id(branchId);
  const response = object(await serverApi<unknown>('/api/bootstrap?branchId=' + encodeURIComponent(branch) + '&catalog=full', { signal }));
  if (response.catalogLoaded !== true || response.selectedBranchId !== branch || !Array.isArray(response.products)) throw new Error('The selected branch catalog could not be verified.');
  return response.products.map(value => {
    const product = object(value);
    if (typeof product.hasPrice !== 'boolean') throw new Error('Invalid restaurant product price.');
    return { id: id(product.id), name: text(product.name), inventoryUnitId: id(product.inventoryUnitId), purchaseUnitId: optionalId(product.purchaseUnitId) ?? undefined, hasPrice: product.hasPrice, price: number(product.price) };
  });
}
export async function loadRestaurantModifiers(productId: string, signal?: AbortSignal): Promise<RestaurantModifier[]> {
  const response = object(await serverApi<unknown>('/api/restaurant/modifiers?productId=' + encodeURIComponent(id(productId)), { signal }));
  if (!Array.isArray(response.modifiers)) throw new Error('Invalid restaurant modifiers response.');
  return response.modifiers.map(value => { const row = object(value); return { id: id(row.id), name: text(row.name), priceDelta: Number(row.priceDelta) }; });
}
export async function createRestaurantTicket(input: RestaurantCreateRequest, signal?: AbortSignal) {
  const response = object(await serverApi<unknown>('/api/restaurant/orders', { method: 'POST', signal, body: JSON.stringify({ requestKey: input.requestKey, branchId: input.branchId, warehouseId: input.warehouseId, tableId: input.tableId, customerId: input.customerId, orderType: input.orderType, items: input.items.map(item => ({ productId: item.productId, quantity: item.quantity, modifierIds: item.modifierIds })) }) }));
  return { id: id(response.id), orderNumber: text(response.orderNumber ?? response.order_number) };
}
export async function changeRestaurantStatus(orderId: string, status: RestaurantStatus, signal?: AbortSignal) {
  const response = object(await serverApi<unknown>(`/api/restaurant/orders/${id(orderId)}/status`, { method: 'POST', signal, body: JSON.stringify({ status }) }));
  if (response.status !== status || id(response.id) !== orderId) throw new Error('Order status could not be verified. Refresh the board.');
  return status;
}
export async function settleRestaurantTicket(orderId: string, input: RestaurantSettleRequest, signal?: AbortSignal): Promise<RestaurantSale> {
  const response = object(await serverApi<unknown>(`/api/restaurant/orders/${id(orderId)}/settle`, { method: 'POST', signal, body: JSON.stringify(input) }));
  return { id: id(response.id), saleNumber: text(response.saleNumber), total: number(response.total) };
}
export async function releaseRestaurantTable(tableId: string, signal?: AbortSignal) {
  const response = object(await serverApi<unknown>(`/api/restaurant/tables/${id(tableId)}/status`, { method: 'POST', signal, body: JSON.stringify({ status: 'AVAILABLE' }) }));
  if (response.status !== 'AVAILABLE' || id(response.id) !== tableId) throw new Error('Table status could not be verified. Refresh the floor.');
}
