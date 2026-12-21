'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChefHat, Plus, RefreshCw } from 'lucide-react';
import { requestId } from '@/lib/client-request-id';
import { ServerApiError } from '@/lib/client-api';
import { changeRestaurantStatus, createRestaurantTicket, releaseRestaurantTable, settleRestaurantTicket } from './api';
import { useRestaurantOrders } from './use-restaurant-orders';
import RestaurantOrderBoard from './order-board';
import RestaurantFloor from './floor';
import { CreateOrderDialog, RetryCreateOrderDialog, SettleOrderDialog } from './order-dialogs';
import { hasPermission, summarizeOrders, tabForNode, typeLabels, type Lang, type RestaurantBootstrap, type RestaurantCreateRequest, type RestaurantOrder, type RestaurantOrderType, type RestaurantSettleRequest, type RestaurantStatus, type RestaurantTab, type RestaurantTable } from './types';

const loading = () => <p role="status">Loading…</p>;
const ServerInventory = dynamic(() => import('@/components/server-inventory'), { loading });
const ServerPurchases = dynamic(() => import('@/components/server-purchases'), { loading });
const ServerResourcePage = dynamic(() => import('@/components/server-workspace').then(module => module.ServerResourcePage), { loading });
const ServerInvoice = dynamic(() => import('@/components/server-invoice'), { loading });

export default function RestaurantWorkspace({ lang, bootstrap, nodeId }: { lang: Lang; bootstrap: RestaurantBootstrap; nodeId: string }) {
  const ar = lang === 'ar', permissions = bootstrap.actor.permissions;
  const can = (permission: string) => hasPermission(permissions, permission);
  const canReadOrders = ['restaurant.orders', 'restaurant.kitchen', 'restaurant.tables', 'restaurant.delivery'].some(can);
  const canCreate = can('restaurant.orders'), canSettle = canCreate && can('sales.create');
  const { orders, loading: ordersLoading, error: ordersError, live, refresh } = useRestaurantOrders(canReadOrders);
  const [tab, setTab] = useState<RestaurantTab>(tabForNode(nodeId));
  const [branchId, setBranchId] = useState(bootstrap.selectedBranchId || bootstrap.actor.branchId || '');
  const [search, setSearch] = useState('');
  const [orderType, setOrderType] = useState<RestaurantOrderType | ''>(nodeId === 'restaurant-delivery' ? 'DELIVERY' : nodeId === 'restaurant-takeaway' ? 'TAKEAWAY' : '');
  const [kitchen, setKitchen] = useState(nodeId.includes('kitchen'));
  const [creating, setCreating] = useState(false);
  const [presetTable, setPresetTable] = useState<RestaurantTable | null>(null);
  const [pendingCreate, setPendingCreate] = useState<RestaurantCreateRequest | null>(null);
  const [settling, setSettling] = useState<RestaurantOrder | null>(null);
  const [receiptId, setReceiptId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const createKey = useRef('');
  const settleKeys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; mutation.current?.abort(); }; }, []);
  useEffect(() => {
    setTab(tabForNode(nodeId)); setKitchen(nodeId.includes('kitchen'));
    setOrderType(nodeId === 'restaurant-delivery' ? 'DELIVERY' : nodeId === 'restaurant-takeaway' ? 'TAKEAWAY' : '');
    if (canCreate && ['restaurant-order-new', 'restaurant-pos'].includes(nodeId)) { if (!createKey.current) createKey.current = requestId(); setCreating(true); }
  }, [nodeId, canCreate]);
  useEffect(() => { if (bootstrap.selectedBranchId !== undefined) setBranchId(bootstrap.selectedBranchId || bootstrap.actor.branchId || ''); }, [bootstrap.selectedBranchId, bootstrap.actor.branchId]);
  const branchOrders = useMemo(() => orders.filter(order => !branchId || order.branchId === branchId), [orders, branchId]);
  const filteredOrders = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return branchOrders.filter(order => (!orderType || order.orderType === orderType) && (!query || [order.orderNumber, order.tableName || '', ...order.items.map(item => item.name)].some(value => value.toLocaleLowerCase().includes(query))));
  }, [branchOrders, orderType, search]);
  const tables = bootstrap.tables.filter(table => !branchId || table.branchId === branchId);
  const summary = summarizeOrders(branchOrders);
  const tabs: { id: RestaurantTab; ar: string; en: string; allowed: boolean }[] = [
    { id: 'overview', ar: 'نظرة عامة', en: 'Overview', allowed: canReadOrders }, { id: 'orders', ar: 'الطلبات والمطبخ', en: 'Orders and kitchen', allowed: canReadOrders },
    { id: 'floor', ar: 'الطاولات', en: 'Tables', allowed: can('restaurant.tables') }, { id: 'stock', ar: 'المخزون', en: 'Inventory', allowed: can('inventory.view') },
    { id: 'purchases', ar: 'المشتريات', en: 'Purchases', allowed: can('purchases.view') }, { id: 'reservations', ar: 'الحجوزات', en: 'Reservations', allowed: can('restaurant.tables') },
  ];
  async function run<T>(operation: (signal: AbortSignal) => Promise<T>, success: (result: T) => string, failure?: (cause: unknown) => void): Promise<T | null> {
    if (inFlight.current) return null;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    const controller = new AbortController(); mutation.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const result = await operation(controller.signal);
      if (controller.signal.aborted || !mounted.current) return null;
      setNotice(success(result));
      window.dispatchEvent(new Event('gerges-restaurant-refresh')); 
      window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
      return result;
    } catch (cause) {
      if (mounted.current) { failure?.(cause); setError(controller.signal.aborted ? (ar ? 'تعذر تأكيد نتيجة العملية. أعد المحاولة بنفس الطلب بعد التحقق من حالته.' : 'The operation result was not confirmed. Check its state and retry the same request.') : cause instanceof Error ? cause.message : (ar ? 'تعذر حفظ العملية.' : 'The operation could not be saved.')); }
      return null;
    } finally { window.clearTimeout(timeout); inFlight.current = false; if (mounted.current) setBusy(false); }
  }
  function openCreate() { if (!canCreate || busy) return; if (!createKey.current) createKey.current = requestId(); setPresetTable(null); setError(''); setCreating(true); }
  function openCreateForTable(table: RestaurantTable) { if (!canCreate || busy) return; if (!createKey.current) createKey.current = requestId(); setPresetTable(table); setError(''); setCreating(true); }
  async function create(input: RestaurantCreateRequest) {
    if (!canCreate) return false;
    const request = pendingCreate || { ...input, items: input.items.map(item => ({ ...item, modifierIds: [...item.modifierIds] })) };
    const result = await run(signal => createRestaurantTicket(request, signal), result => ar ? `تم حفظ الطلب ${result.orderNumber}.` : `Order ${result.orderNumber} saved.`, cause => {
      const rejected = cause instanceof ServerApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 409;
      if (pendingCreate || !rejected) setPendingCreate(request);
    });
    if (result && mounted.current) { createKey.current = ''; setPendingCreate(null); setCreating(false); return true; } return false;
  }
  function openSettle(order: RestaurantOrder) { if (!canSettle || busy || order.status !== 'COMPLETED' || order.saleId) return; if (!settleKeys.current.has(order.id)) settleKeys.current.set(order.id, requestId()); setError(''); setSettling(order); }
  async function settle(input: RestaurantSettleRequest) {
    if (!settling || !canSettle) return false;
    const orderId = settling.id;
    const result = await run(signal => settleRestaurantTicket(orderId, input, signal), result => ar ? `تم التحصيل وإصدار الفاتورة ${result.saleNumber}.` : `Collected — invoice ${result.saleNumber}.`);
    if (result && mounted.current) { settleKeys.current.delete(orderId); setSettling(null); if (can('sales.view')) setReceiptId(result.id); return true; } return false;
  }
  function transition(order: RestaurantOrder, status: RestaurantStatus) {
    if (status === 'CANCELLED' && !window.confirm(ar ? 'إلغاء هذا الطلب؟' : 'Cancel this order?')) return;
    void run(signal => changeRestaurantStatus(order.id, status, signal), () => ar ? 'تم حفظ حالة الطلب على الخادم.' : 'Order status saved on the server.');
  }
  function release(table: RestaurantTable) { if (can('restaurant.tables')) void run(signal => releaseRestaurantTable(table.id, signal), () => ar ? 'تم تحرير الطاولة على الخادم.' : 'Table released on the server.'); }
  const activeAllowed = tabs.some(item => item.id === tab && item.allowed);
  return <div className="page restaurant-page" dir={ar ? 'rtl' : 'ltr'}>
    <header className="page-title"><div><h1><ChefHat size={24}/> {ar ? 'إدارة المطعم' : 'Restaurant workspace'}</h1><p>{ar ? 'آخر 100 طلب متاح من الخادم. الأرقام تخص البيانات المحملة والفرع المختار.' : 'Latest 100 accessible server orders. Metrics cover the loaded data and selected branch.'}</p></div><div className="page-actions">{canReadOrders && <button type="button" disabled={busy || ordersLoading} onClick={() => { void refresh(); window.dispatchEvent(new Event('gerges-bootstrap-refresh')); }}><RefreshCw size={16}/>{ar ? 'تحديث' : 'Refresh'}</button>}{canCreate && <button type="button" className="primary" disabled={busy} onClick={openCreate}><Plus size={16}/>{ar ? 'طلب جديد' : 'New order'}</button>}</div></header>
    <nav className="toolbar accounting-tabs" aria-label={ar ? 'شاشات المطعم' : 'Restaurant views'}>{tabs.filter(item => item.allowed).map(item => <button type="button" key={item.id} className={tab === item.id ? 'selected' : ''} onClick={() => setTab(item.id)}>{ar ? item.ar : item.en}</button>)}</nav>
    {error && <div className="server-error" role="alert">{error}</div>}{notice && <div className="server-success" role="status">{notice}</div>}
    {['overview', 'orders', 'floor'].includes(tab) && <div className="toolbar"><label className="field"><span>{ar ? 'الفرع' : 'Branch'}</span><select value={branchId} disabled={Boolean(bootstrap.actor.branchId)} onChange={event => setBranchId(event.target.value)}><option value="">{ar ? 'الفروع المتاحة' : 'Accessible branches'}</option>{bootstrap.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>{canReadOrders && <small>{live ? (ar ? 'تحديث مباشر متصل' : 'Live updates connected') : (ar ? 'تحديث دوري كل 30 ثانية' : 'Refresh every 30 seconds')}</small>}</div>}
    {!activeAllowed ? <p role="status">{ar ? 'لا تملك صلاحية هذه الشاشة.' : 'You do not have access to this screen.'}</p> : <>
      {tab === 'overview' && <>{ordersError ? <p className="server-error" role="alert">{ordersError}</p> : <div className="kpi-grid restaurant-summary-grid">{[[ar ? 'الطلبات المحملة' : 'Loaded orders', summary.loaded], [ar ? 'طلبات مفتوحة' : 'Open orders', summary.active], [ar ? 'مكتمل بانتظار التحصيل' : 'Completed awaiting collection', summary.awaitingPayment], [ar ? 'قيمة الطلبات غير الملغاة' : 'Non-cancelled order value', summary.orderValue.toLocaleString(ar ? 'ar-EG' : 'en-EG', { style: 'currency', currency: 'EGP' })]].map(([label, value]) => <div className="kpi" key={label}><span>{label}</span><strong>{ordersLoading ? '—' : value}</strong></div>)}</div>}<RestaurantOrderBoard lang={lang} orders={branchOrders} permissions={permissions} loading={ordersLoading} error={ordersError} busy={busy} kitchen={false} onRefresh={() => void refresh()} onTransition={transition} onSettle={openSettle} onInvoice={setReceiptId}/></>}
      {tab === 'orders' && <><div className="toolbar"><label className="field"><span>{ar ? 'البحث' : 'Search'}</span><input value={search} onChange={event => setSearch(event.target.value)}/></label><label className="field"><span>{ar ? 'نوع الطلب' : 'Order type'}</span><select value={orderType} onChange={event => setOrderType(event.target.value as RestaurantOrderType | '')}><option value="">{ar ? 'الكل' : 'All'}</option>{Object.entries(typeLabels).map(([key, labels]) => <option value={key} key={key}>{labels[ar ? 0 : 1]}</option>)}</select></label><button type="button" aria-pressed={kitchen} onClick={() => setKitchen(current => !current)}>{ar ? 'تبديل عرض المطبخ' : 'Toggle kitchen board'}</button></div><RestaurantOrderBoard lang={lang} orders={filteredOrders} permissions={permissions} loading={ordersLoading} error={ordersError} busy={busy} kitchen={kitchen} onRefresh={() => void refresh()} onTransition={transition} onSettle={openSettle} onInvoice={setReceiptId}/></>}
      {tab === 'floor' && <RestaurantFloor lang={lang} tables={tables} orders={branchOrders} permissions={permissions} busy={busy || ordersLoading} ordersError={ordersError} onRelease={release} onNewOrderForTable={canCreate ? openCreateForTable : undefined} onTransition={transition} onSettle={openSettle} onInvoice={setReceiptId}/>}
      {tab === 'stock' && <ServerInventory lang={lang} nodeId="inventory-control" permissions={permissions}/>}
      {tab === 'purchases' && <ServerPurchases lang={lang} bootstrap={bootstrap}/>}
      {tab === 'reservations' && <ServerResourcePage lang={lang} resource="reservations"/>}
    </>}
    {creating && canCreate && (pendingCreate ? <RetryCreateOrderDialog lang={lang} bootstrap={bootstrap} request={pendingCreate} busy={busy} error={error} onClose={() => { setCreating(false); setPresetTable(null); }} onCreate={create}/> : <CreateOrderDialog lang={lang} bootstrap={bootstrap} initialBranchId={presetTable?.branchId || branchId} initialOrderType={presetTable ? 'DINE_IN' : undefined} initialTableId={presetTable?.id} requestKey={createKey.current} busy={busy} error={error} onClose={() => { setCreating(false); setPresetTable(null); }} onCreate={create}/>)}
    {settling && canSettle && <SettleOrderDialog lang={lang} order={settling} customers={bootstrap.customers} requestKey={settleKeys.current.get(settling.id) || ''} busy={busy} error={error} onClose={() => setSettling(null)} onSettle={settle}/>}
    {receiptId && <ServerInvoice saleId={receiptId} lang={lang} onClose={() => setReceiptId('')}/>}
  </div>;
}
