'use client';
import React, { useState } from 'react';
import { hasPermission, type Lang, type RestaurantOrder, type RestaurantStatus, type RestaurantTable } from './types';
import RestaurantOrderBoard from './order-board';
import { useRestaurantOrders } from './use-restaurant-orders';

type Props = { lang: Lang; tables: RestaurantTable[]; orders: RestaurantOrder[]; permissions: string[]; busy: boolean; ordersError: string; onRelease: (table: RestaurantTable) => void;
  onTransition: (order: RestaurantOrder, status: RestaurantStatus) => void; onSettle: (order: RestaurantOrder) => void; onInvoice: (saleId: string) => void };

function TableOrders({ table, lang, permissions, busy, onTransition, onSettle, onInvoice }: Omit<Props, 'tables' | 'orders' | 'ordersError' | 'onRelease'> & { table: RestaurantTable }) {
  const { orders, loading, error, refresh } = useRestaurantOrders(true, table.id);
  return <section aria-label={table.name}><h2>{table.name}</h2><p>{lang === 'ar' ? 'آخر 100 طلب لهذه الطاولة، مع تقديم الطلبات المفتوحة.' : 'Latest 100 orders for this table, with open orders first.'}</p><RestaurantOrderBoard lang={lang} orders={orders} loading={loading} error={error} permissions={permissions} busy={busy} kitchen={false} onRefresh={() => void refresh()} onTransition={onTransition} onSettle={onSettle} onInvoice={onInvoice}/></section>;
}

export default function RestaurantFloor({ lang, tables, orders, permissions, busy, ordersError, onRelease, onTransition, onSettle, onInvoice }: Props) {
  const ar = lang === 'ar';
  const [selectedId, setSelectedId] = useState('');
  const selected = tables.find(table => table.id === selectedId);
  const labels: Record<string, [string, string]> = { AVAILABLE: ['متاحة', 'Available'], OCCUPIED: ['مشغولة', 'Occupied'], RESERVED: ['محجوزة', 'Reserved'], OUT_OF_SERVICE: ['خارج الخدمة', 'Out of service'] };
  if (!hasPermission(permissions, 'restaurant.tables')) return <p role="status">{ar ? 'تحتاج صلاحية إدارة الطاولات.' : 'Table access is required.'}</p>;
  if (!tables.length) return <p className="restaurant-orders-empty" role="status">{ar ? 'لا توجد طاولات محفوظة لهذا الفرع.' : 'No tables are saved for this branch.'}</p>;
  return <><section className="restaurant-order-grid">{tables.map(table => {
    const active = orders.filter(order => order.tableId === table.id && !['COMPLETED', 'CANCELLED'].includes(order.status));
    return <article className="restaurant-order-card" key={table.id}><h2>{table.name}</h2><p>{labels[table.status]?.[ar ? 0 : 1] || table.status}</p>{table.seats !== undefined && <p>{ar ? 'المقاعد' : 'Seats'}: {table.seats}</p>}<p>{ar ? 'الطلبات المفتوحة في البيانات المحملة' : 'Open orders in the loaded data'}: {ordersError ? '—' : active.length}</p><button type="button" aria-pressed={selected?.id === table.id} onClick={() => setSelectedId(table.id)}>{ar ? 'عرض طلبات الطاولة' : 'View table orders'}</button>{table.status === 'OCCUPIED' && <button type="button" disabled={busy || Boolean(ordersError) || active.length > 0} onClick={() => onRelease(table)}>{ar ? 'تحرير الطاولة بعد إغلاق الطلبات' : 'Release table after closing orders'}</button>}</article>;
  })}</section>{selected && <TableOrders key={selected.id} table={selected} lang={lang} permissions={permissions} busy={busy} onTransition={onTransition} onSettle={onSettle} onInvoice={onInvoice}/>}</>;
}
