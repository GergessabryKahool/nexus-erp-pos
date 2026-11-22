export type Lang = 'ar' | 'en';
export type RestaurantStatus = 'NEW' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'SERVED' | 'OUT_FOR_DELIVERY' | 'COMPLETED' | 'CANCELLED';
export type RestaurantOrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type RestaurantTab = 'overview' | 'orders' | 'floor' | 'stock' | 'purchases' | 'reservations';
export type RestaurantTable = { id: string; branchId: string; name: string; status: string; seats?: number };
export type RestaurantBootstrap = {
  actor: { id: string; branchId?: string | null; permissions: string[] };
  selectedBranchId?: string | null;
  branches: { id: string; name: string }[];
  warehouses: { id: string; branchId: string; name: string }[];
  units: { id: string; name: string }[];
  products: { id: string; name: string; inventoryUnitId: string; purchaseUnitId?: string; hasPrice: boolean; price?: number }[];
  tables: RestaurantTable[];
  customers?: { id: string; name: string }[];
};
export type RestaurantOrder = {
  id: string; branchId: string; orderNumber: string; orderType: RestaurantOrderType; status: RestaurantStatus; total: number;
  tableName: string | null; tableId: string | null; customerId: string | null; saleId: string | null; saleNumber: string | null; createdAt: string | null;
  items: { name: string; quantity: number; modifiers: { name: string }[] }[];
};
export type RestaurantLine = { productId: string; name: string; quantity: number; modifierIds: string[]; modifierNames: string[] };
export type RestaurantModifier = { id: string; name: string; priceDelta: number };
export type RestaurantCreateRequest = {
  requestKey: string; branchId: string; warehouseId?: string; tableId: string | null; customerId: string | null;
  orderType: RestaurantOrderType; items: { productId: string; quantity: number; modifierIds: string[] }[];
};
export type RestaurantSettleRequest = {
  requestKey: string; customerId: string | null; tipTotal: number;
  payments: { method: 'CASH' | 'CARD' | 'BANK' | 'CREDIT'; amount: number; reference?: string }[];
};
export type RestaurantSale = { id: string; saleNumber: string; total: number };

export const statusLabels: Record<RestaurantStatus, [string, string]> = {
  NEW: ['جديد', 'New'], CONFIRMED: ['مؤكد', 'Confirmed'], PREPARING: ['قيد التحضير', 'Preparing'], READY: ['جاهز', 'Ready'],
  SERVED: ['تم التقديم', 'Served'], OUT_FOR_DELIVERY: ['في التوصيل', 'Out for delivery'], COMPLETED: ['مكتمل', 'Completed'], CANCELLED: ['ملغي', 'Cancelled'],
};
export const typeLabels: Record<RestaurantOrderType, [string, string]> = { DINE_IN: ['داخل المطعم', 'Dine in'], TAKEAWAY: ['تيك أواي', 'Takeaway'], DELIVERY: ['دليفري', 'Delivery'] };
export function hasPermission(permissions: readonly string[], permission: string) { return permissions.includes('system.admin') || permissions.includes(permission); }
export function allowedTransitions(order: RestaurantOrder, permissions: readonly string[]): RestaurantStatus[] {
  const stages: Record<RestaurantStatus, RestaurantStatus[]> = { NEW: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PREPARING', 'CANCELLED'], PREPARING: ['READY', 'CANCELLED'], READY: [order.orderType === 'DINE_IN' ? 'SERVED' : order.orderType === 'DELIVERY' ? 'OUT_FOR_DELIVERY' : 'COMPLETED'], SERVED: ['COMPLETED'], OUT_FOR_DELIVERY: ['COMPLETED', 'CANCELLED'], COMPLETED: [], CANCELLED: [] };
  return stages[order.status].filter(status => hasPermission(permissions, 'restaurant.orders') || (['PREPARING', 'READY'].includes(status) && hasPermission(permissions, 'restaurant.kitchen')) || (status === 'OUT_FOR_DELIVERY' && hasPermission(permissions, 'restaurant.delivery')));
}
export function summarizeOrders(orders: readonly RestaurantOrder[]) {
  return { loaded: orders.length, active: orders.filter(order => !['COMPLETED', 'CANCELLED'].includes(order.status)).length, awaitingPayment: orders.filter(order => order.status === 'COMPLETED' && !order.saleId).length, orderValue: orders.filter(order => order.status !== 'CANCELLED').reduce((sum, order) => sum + order.total, 0) };
}
export function tabForNode(nodeId: string): RestaurantTab { return nodeId === 'restaurant' ? 'overview' : nodeId === 'restaurant-floor' ? 'floor' : nodeId === 'restaurant-reservations' ? 'reservations' : 'orders'; }
