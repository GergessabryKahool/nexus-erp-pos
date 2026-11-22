'use client';
import React from 'react';
import { ChefHat, RefreshCw } from 'lucide-react';
import { allowedTransitions, hasPermission, statusLabels, typeLabels, type Lang, type RestaurantOrder, type RestaurantStatus } from './types';

type Props = {
  lang: Lang; orders: RestaurantOrder[]; permissions: string[]; loading: boolean; error: string; busy: boolean;
  kitchen: boolean; onRefresh: () => void; onTransition: (order: RestaurantOrder, status: RestaurantStatus) => void;
  onSettle: (order: RestaurantOrder) => void; onInvoice: (saleId: string) => void;
};

export function RestaurantOrderCard({ order, lang, permissions, busy, onTransition, onSettle, onInvoice }: Pick<Props, 'lang' | 'permissions' | 'busy' | 'onTransition' | 'onSettle' | 'onInvoice'> & { order: RestaurantOrder }) {
  const ar = lang === 'ar', locale = ar ? 'ar-EG' : 'en-EG';
  const canSettle = hasPermission(permissions, 'restaurant.orders') && hasPermission(permissions, 'sales.create');
  const canInvoice = hasPermission(permissions, 'sales.view');
  return <article className={`restaurant-order-card tavola-ticket-card status-${order.status.toLowerCase()}`}>
    <header className="restaurant-order-card-head"><div className="restaurant-order-identity"><strong>{order.orderNumber}</strong><span className={`restaurant-order-status status-tone-${order.status.toLowerCase()}`}>{statusLabels[order.status][ar ? 0 : 1]}</span></div><span className="restaurant-order-kind">{typeLabels[order.orderType][ar ? 0 : 1]}</span></header>
    <div className="restaurant-order-context"><span>{order.tableName || (ar ? 'بدون طاولة' : 'No table')}</span>{order.createdAt && <span>{new Date(order.createdAt).toLocaleString(locale, { timeZone: 'Africa/Cairo' })}</span>}</div>
    <ul className="restaurant-order-items">{order.items.map((item, index) => <li key={index}><span>{item.name}{item.modifiers.length > 0 && <small>{item.modifiers.map(modifier => modifier.name).join(' · ')}</small>}</span><b>× {item.quantity}</b></li>)}</ul>
    <footer className="restaurant-order-card-footer"><strong className="restaurant-order-total">{order.total.toLocaleString(locale, { style: 'currency', currency: 'EGP' })}</strong><div className="restaurant-order-actions">
      {allowedTransitions(order, permissions).map(status => <button type="button" key={status} disabled={busy} className={status === 'CANCELLED' ? 'restaurant-cancel-action' : 'primary'} onClick={() => onTransition(order, status)}>{statusLabels[status][ar ? 0 : 1]}</button>)}
      {order.status === 'COMPLETED' && !order.saleId && canSettle && <button type="button" disabled={busy} onClick={() => onSettle(order)}>{ar ? 'تحصيل وإصدار فاتورة' : 'Collect and invoice'}</button>}
      {order.saleId && canInvoice && <button type="button" onClick={() => onInvoice(order.saleId!)}>{order.saleNumber || (ar ? 'عرض الفاتورة' : 'View invoice')}</button>}
    </div></footer>
    {order.status === 'COMPLETED' && !order.saleId && <small className="restaurant-payment-pending">{ar ? 'بانتظار التحصيل' : 'Awaiting collection'}</small>}
  </article>;
}

export default function RestaurantOrderBoard(props: Props) {
  const { lang, orders, loading, error, busy, kitchen, onRefresh } = props;
  const ar = lang === 'ar';
  if (error) return <section className="state-panel server-error" role="alert"><p>{error}</p><button type="button" disabled={busy || loading} onClick={onRefresh}><RefreshCw size={16}/>{ar ? 'إعادة المحاولة' : 'Retry'}</button></section>;
  if (loading) return <p role="status">{ar ? 'جارٍ تحميل الطلبات من الخادم…' : 'Loading orders from the server…'}</p>;
  if (!orders.length) return <section className="restaurant-orders-empty" role="status"><ChefHat size={26}/><strong>{ar ? 'لا توجد طلبات مطابقة.' : 'No matching orders.'}</strong><p>{ar ? 'ستظهر الطلبات المحفوظة على الخادم هنا.' : 'Orders saved on the server will appear here.'}</p></section>;
  const card = (order: RestaurantOrder) => <RestaurantOrderCard key={order.id} order={order} {...props}/>;
  if (!kitchen) return <div className="restaurant-order-grid">{orders.map(card)}</div>;
  const groups: { title: [string, string]; statuses: RestaurantStatus[] }[] = [
    { title: ['طلبات جديدة', 'New orders'], statuses: ['NEW', 'CONFIRMED'] },
    { title: ['قيد التحضير', 'Preparing'], statuses: ['PREPARING'] },
    { title: ['جاهز / تم التقديم', 'Ready / served'], statuses: ['READY', 'SERVED', 'OUT_FOR_DELIVERY'] },
    { title: ['مكتمل / ملغي', 'Completed / cancelled'], statuses: ['COMPLETED', 'CANCELLED'] },
  ];
  return <div className="restaurant-kitchen-board">{groups.map(group => {
    const rows = orders.filter(order => group.statuses.includes(order.status));
    return <section className="restaurant-kitchen-column" key={group.title[1]}><header><h2>{group.title[ar ? 0 : 1]}</h2><span>{rows.length}</span></header><div className="restaurant-kitchen-tickets">{rows.length ? rows.map(card) : <p className="restaurant-stage-empty">{ar ? 'لا توجد طلبات في هذه المرحلة.' : 'No orders at this stage.'}</p>}</div></section>;
  })}</div>;
}
