'use client';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, RefreshCw, Users, UtensilsCrossed, X } from 'lucide-react';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import { hasPermission, type Lang, type RestaurantOrder, type RestaurantStatus, type RestaurantTable } from './types';
import RestaurantOrderBoard from './order-board';
import { useRestaurantOrders } from './use-restaurant-orders';

type Props = {
  lang: Lang;
  tables: RestaurantTable[];
  orders: RestaurantOrder[];
  permissions: string[];
  busy: boolean;
  ordersError: string;
  onRelease: (table: RestaurantTable) => void;
  onNewOrderForTable?: (table: RestaurantTable) => void;
  onTransition: (order: RestaurantOrder, status: RestaurantStatus) => void;
  onSettle: (order: RestaurantOrder) => void;
  onInvoice: (saleId: string) => void;
};

const tableStatusLabels: Record<string, [string, string]> = {
  AVAILABLE: ['متاحة', 'Available'],
  OCCUPIED: ['مشغولة', 'Occupied'],
  RESERVED: ['محجوزة', 'Reserved'],
  OUT_OF_SERVICE: ['خارج الخدمة', 'Out of service'],
};

function TableOrdersModal({
  table,
  lang,
  permissions,
  busy,
  onClose,
  onRelease,
  onNewOrderForTable,
  onTransition,
  onSettle,
  onInvoice,
}: Omit<Props, 'tables' | 'orders' | 'ordersError'> & { table: RestaurantTable; onClose: () => void }) {
  const ar = lang === 'ar';
  const canCreate = hasPermission(permissions, 'restaurant.orders');
  const { orders, loading, error, refresh } = useRestaurantOrders(true, table.id);
  const dialogRef = useDialogAccessibility<HTMLElement>(true, () => { if (!busy) onClose(); }, { initialFocus: 'h2' });
  const openCount = orders.filter(order => !['COMPLETED', 'CANCELLED'].includes(order.status)).length;
  const awaitingSettlementCount = orders.filter(order => order.status === 'COMPLETED' && !order.saleId).length;
  const statusTone = (table.status || 'AVAILABLE').toLowerCase();

  const modal = (
    <div
      className="invoice-modal-backdrop restaurant-table-modal-backdrop"
      style={{ zIndex: 11900 }}
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="card server-record-form restaurant-table-modal"
        role="dialog"
        aria-modal="true"
        aria-label={table.name}
        aria-busy={busy || loading}
        dir={ar ? 'rtl' : 'ltr'}
      >
        <header className="restaurant-table-modal-head">
          <div>
            <div className="restaurant-table-title-row">
              <h2 tabIndex={-1}>{table.name}</h2>
              <span className={`table-status-badge status-${statusTone}`}>
                {tableStatusLabels[table.status]?.[ar ? 0 : 1] || table.status}
              </span>
            </div>
            <div className="restaurant-table-modal-meta">
              {table.seats !== undefined && (
                <span><Users size={14} aria-hidden="true" /> {ar ? 'المقاعد' : 'Seats'}: <b>{table.seats}</b></span>
              )}
              <span><UtensilsCrossed size={14} aria-hidden="true" /> {ar ? 'طلبات مفتوحة' : 'Open orders'}: <b>{loading ? '…' : openCount}</b></span>
              {awaitingSettlementCount > 0 && (
                <span className="table-awaiting-pill">
                  {ar ? 'بانتظار التحصيل' : 'Awaiting payment'}: <b>{awaitingSettlementCount}</b>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="restaurant-modal-close"
            disabled={busy}
            aria-label={ar ? 'إغلاق النافذة' : 'Close dialog'}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="restaurant-table-modal-toolbar">
          <div className="page-actions">
            {canCreate && onNewOrderForTable && ['AVAILABLE', 'OCCUPIED'].includes(table.status) && (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => onNewOrderForTable(table)}
              >
                <Plus size={15} />
                {ar ? 'طلب جديد لهذه الطاولة' : 'New order for table'}
              </button>
            )}
            <button type="button" disabled={busy || loading} onClick={() => void refresh()}>
              <RefreshCw size={15} />
              {ar ? 'تحديث الطلبات' : 'Refresh orders'}
            </button>
            {table.status === 'OCCUPIED' && (
              <button
                type="button"
                disabled={busy || loading || Boolean(error) || openCount > 0}
                onClick={() => onRelease(table)}
              >
                {ar ? 'تحرير الطاولة' : 'Release table'}
              </button>
            )}
          </div>
          <small className="muted">
            {ar ? 'آخر 100 طلب لهذه الطاولة — يمكنك تغيير الحالة أو التحصيل وإصدار الفاتورة مباشرة.' : 'Latest 100 orders for this table — update status or collect & print invoice directly.'}
          </small>
        </div>

        <div className="restaurant-table-modal-body">
          <RestaurantOrderBoard
            lang={lang}
            orders={orders}
            loading={loading}
            error={error}
            permissions={permissions}
            busy={busy}
            kitchen={false}
            onRefresh={() => void refresh()}
            onTransition={onTransition}
            onSettle={onSettle}
            onInvoice={onInvoice}
          />
        </div>
      </section>
    </div>
  );

  return typeof document === 'undefined' ? modal : createPortal(modal, document.body);
}

export default function RestaurantFloor({
  lang,
  tables,
  orders,
  permissions,
  busy,
  ordersError,
  onRelease,
  onNewOrderForTable,
  onTransition,
  onSettle,
  onInvoice,
}: Props) {
  const ar = lang === 'ar';
  const [selectedId, setSelectedId] = useState('');
  const selected = tables.find(table => table.id === selectedId);
  if (!hasPermission(permissions, 'restaurant.tables')) return <p role="status">{ar ? 'تحتاج صلاحية إدارة الطاولات.' : 'Table access is required.'}</p>;
  if (!tables.length) return <p className="restaurant-orders-empty" role="status">{ar ? 'لا توجد طاولات محفوظة لهذا الفرع.' : 'No tables are saved for this branch.'}</p>;

  return (
    <>
      <section className="restaurant-order-grid restaurant-table-grid">
        {tables.map(table => {
          const tableOrders = orders.filter(order => order.tableId === table.id);
          const active = tableOrders.filter(order => !['COMPLETED', 'CANCELLED'].includes(order.status));
          const awaitingPayment = tableOrders.filter(order => order.status === 'COMPLETED' && !order.saleId);
          const statusTone = (table.status || 'AVAILABLE').toLowerCase();
          return (
            <article className={`restaurant-order-card restaurant-table-card status-${statusTone}`} key={table.id}>
              <header className="restaurant-table-card-head">
                <h2>{table.name}</h2>
                <span className={`table-status-badge status-${statusTone}`}>
                  {tableStatusLabels[table.status]?.[ar ? 0 : 1] || table.status}
                </span>
              </header>
              <div className="restaurant-table-card-stats">
                {table.seats !== undefined && (
                  <p><Users size={14} aria-hidden="true" /> {ar ? 'المقاعد' : 'Seats'}: <b>{table.seats}</b></p>
                )}
                <p>
                  <UtensilsCrossed size={14} aria-hidden="true" />{' '}
                  {ar ? 'الطلبات المفتوحة في البيانات المحملة' : 'Open orders in the loaded data'}:{' '}
                  <b>{ordersError ? '—' : active.length}</b>
                </p>
                {!ordersError && awaitingPayment.length > 0 && (
                  <p className="table-awaiting-pill">
                    {ar ? 'مكتمل بانتظار التحصيل' : 'Completed awaiting collection'}: <b>{awaitingPayment.length}</b>
                  </p>
                )}
              </div>
              <footer className="restaurant-table-card-actions">
                <button
                  type="button"
                  className="primary"
                  aria-haspopup="dialog"
                  aria-expanded={selected?.id === table.id}
                  onClick={() => setSelectedId(table.id)}
                >
                  {ar ? 'عرض طلبات الطاولة' : 'View table orders'}
                </button>
                {table.status === 'OCCUPIED' && (
                  <button
                    type="button"
                    disabled={busy || Boolean(ordersError) || active.length > 0}
                    onClick={() => onRelease(table)}
                  >
                    {ar ? 'تحرير الطاولة بعد إغلاق الطلبات' : 'Release table after closing orders'}
                  </button>
                )}
              </footer>
            </article>
          );
        })}
      </section>
      {selected && (
        <TableOrdersModal
          key={selected.id}
          table={selected}
          lang={lang}
          permissions={permissions}
          busy={busy}
          onClose={() => setSelectedId('')}
          onRelease={onRelease}
          onNewOrderForTable={onNewOrderForTable}
          onTransition={onTransition}
          onSettle={onSettle}
          onInvoice={onInvoice}
        />
      )}
    </>
  );
}
