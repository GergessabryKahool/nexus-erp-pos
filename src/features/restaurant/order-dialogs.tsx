'use client';
import React, { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import { loadRestaurantCatalog, loadRestaurantModifiers } from './api';
import { typeLabels, type Lang, type RestaurantBootstrap, type RestaurantCreateRequest, type RestaurantLine, type RestaurantModifier, type RestaurantOrder, type RestaurantOrderType, type RestaurantSettleRequest } from './types';

type DialogProps = { lang: Lang; busy: boolean; error?: string; onClose: () => void };
function Dialog({ lang, title, children, busy, error, onClose }: DialogProps & { title: string; children: React.ReactNode }) {
  const dialogRef = useDialogAccessibility<HTMLElement>(true, () => { if (!busy) onClose(); }, { initialFocus: 'h2' });
  const content = <div className="invoice-modal-backdrop" style={{ zIndex: 12100 }} onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><section ref={dialogRef} tabIndex={-1} className="card server-record-form" role="dialog" aria-modal="true" aria-label={title} aria-busy={busy} dir={lang==='ar'?'rtl':'ltr'} style={{ maxWidth: 780, width: 'min(95vw,780px)', maxHeight: '90vh', overflowY: 'auto' }}><div className="page-title"><h2 tabIndex={-1}>{title}</h2><button type="button" disabled={busy} aria-label={lang==='ar'?'إغلاق النافذة':'Close dialog'} onClick={onClose}>×</button></div>{error && <p className="server-error" role="alert">{error}</p>}{children}</section></div>;
  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}

export function CreateOrderDialog({ lang, bootstrap, initialBranchId, initialOrderType, initialTableId, requestKey, busy, error, onClose, onCreate }: DialogProps & { bootstrap: RestaurantBootstrap; initialBranchId: string; initialOrderType?: RestaurantOrderType; initialTableId?: string; requestKey: string; onCreate: (input: RestaurantCreateRequest) => Promise<boolean> }) {
  const ar = lang === 'ar';
  const [branchId, setBranchId] = useState(initialBranchId || bootstrap.branches[0]?.id || '');
  const [warehouseId, setWarehouseId] = useState('');
  const [tableId, setTableId] = useState(initialTableId || '');
  const [customerId, setCustomerId] = useState('');
  const [orderType, setOrderType] = useState<RestaurantOrderType>(initialOrderType || (initialTableId ? 'DINE_IN' : 'TAKEAWAY'));
  const [productId, setProductId] = useState('');
  const [catalog, setCatalog] = useState<{ branchId: string; products: RestaurantBootstrap['products'] } | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [retryCatalog, setRetryCatalog] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [lines, setLines] = useState<RestaurantLine[]>([]);
  const [modifiers, setModifiers] = useState<RestaurantModifier[]>([]);
  const [selectedModifiers, setSelectedModifiers] = useState<string[]>([]);
  const [modifiersLoading, setModifiersLoading] = useState(false);
  const [modifiersError, setModifiersError] = useState('');
  const [retryModifiers, setRetryModifiers] = useState(0);
  const [formError, setFormError] = useState('');
  const products = catalog?.branchId === branchId ? catalog.products : [];
  const catalogReady = catalog?.branchId === branchId && !catalogLoading && !catalogError;
  useEffect(() => {
    setWarehouseId(bootstrap.warehouses.find(warehouse => warehouse.branchId === branchId)?.id || '');
    setTableId(current => (initialTableId && branchId === (initialBranchId || bootstrap.branches[0]?.id || '') && (!current || current === initialTableId)) ? initialTableId : '');
  }, [branchId, bootstrap.warehouses, initialBranchId, initialTableId, bootstrap.branches]);
  useEffect(() => { setLines([]); setFormError(''); }, [branchId]);
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setCatalog(null); setProductId(''); setCatalogError(''); setCatalogLoading(Boolean(branchId));
    if (!branchId) return () => controller.abort();
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (current) { setCatalogLoading(false); setCatalogError('The selected branch catalog did not respond. Retry loading it.'); }
    }, 15_000);
    void loadRestaurantCatalog(branchId, controller.signal).then(rows => {
      if (current && !controller.signal.aborted) { setCatalog({ branchId, products: rows }); setProductId(rows.find(product => product.hasPrice)?.id || ''); }
    }).catch(cause => {
      if (current && !controller.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : 'The branch catalog could not be loaded.');
    }).finally(() => { window.clearTimeout(timeout); if (current) setCatalogLoading(false); });
    return () => { current = false; window.clearTimeout(timeout); controller.abort(); };
  }, [branchId, retryCatalog]);
  useEffect(() => {
    const controller = new AbortController();
    setSelectedModifiers([]); setModifiers([]); setModifiersError(''); setModifiersLoading(Boolean(productId));
    if (!productId) return () => controller.abort();
    void loadRestaurantModifiers(productId, controller.signal).then(rows => { if (!controller.signal.aborted) setModifiers(rows); }).catch(cause => { if (!controller.signal.aborted) setModifiersError(cause instanceof Error ? cause.message : 'Modifiers could not be loaded.'); }).finally(() => { if (!controller.signal.aborted) setModifiersLoading(false); });
    return () => controller.abort();
  }, [productId, retryModifiers]);
  function addLine() {
    const product = products.find(row => row.id === productId && row.hasPrice);
    if (!product || !Number.isFinite(quantity) || quantity <= 0 || lines.length >= 100) { setFormError(ar ? 'اختر منتجاً وكمية صحيحة. الحد الأقصى 100 سطر.' : 'Select a product and a positive quantity. Maximum 100 lines.'); return; }
    setLines(rows => [...rows, { productId, name: product.name, quantity, modifierIds: [...selectedModifiers], modifierNames: modifiers.filter(row => selectedModifiers.includes(row.id)).map(row => row.name) }]);
    setSelectedModifiers([]); setFormError('');
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !catalogReady || !lines.length || !branchId || !warehouseId || (orderType === 'DINE_IN' && !tableId)) return;
    await onCreate({ requestKey, branchId, warehouseId, tableId: orderType === 'DINE_IN' ? tableId : null, customerId: customerId || null, orderType, items: lines.map(({ productId, quantity, modifierIds }) => ({ productId, quantity, modifierIds })) });
  }
  return <Dialog lang={lang} title={ar ? 'طلب مطعم جديد' : 'New restaurant order'} busy={busy} error={error} onClose={onClose}><form onSubmit={submit}>
    {formError && <p className="server-error" role="alert">{formError}</p>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0 }}><div className="form-grid">
      <label className="field"><span>{ar ? 'الفرع' : 'Branch'}</span><select required value={branchId} onChange={event => setBranchId(event.target.value)}>{bootstrap.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
      <label className="field"><span>{ar ? 'المخزن' : 'Warehouse'}</span><select required value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">{ar ? 'اختر المخزن' : 'Choose warehouse'}</option>{bootstrap.warehouses.filter(warehouse => warehouse.branchId === branchId).map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label>
      <label className="field"><span>{ar ? 'نوع الطلب' : 'Order type'}</span><select value={orderType} onChange={event => setOrderType(event.target.value as RestaurantOrderType)}>{Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label[ar ? 0 : 1]}</option>)}</select></label>
      {orderType === 'DINE_IN' && <label className="field"><span>{ar ? 'الطاولة' : 'Table'}</span><select required value={tableId} onChange={event => setTableId(event.target.value)}><option value="">{ar ? 'اختر الطاولة' : 'Choose table'}</option>{bootstrap.tables.filter(table => table.branchId === branchId && ['AVAILABLE', 'OCCUPIED'].includes(table.status)).map(table => <option key={table.id} value={table.id}>{table.name}</option>)}</select></label>}
      <label className="field"><span>{ar ? 'العميل (اختياري)' : 'Customer (optional)'}</span><select value={customerId} onChange={event => setCustomerId(event.target.value)}><option value="">{ar ? 'بدون عميل' : 'No customer'}</option>{bootstrap.customers?.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    </div><hr/>{catalogLoading && <p role="status">{ar ? 'جارٍ تحميل أصناف الفرع المختار…' : 'Loading the selected branch menu…'}</p>}{catalogError && <div role="alert" className="server-error">{catalogError}<button type="button" onClick={() => setRetryCatalog(value => value + 1)}>{ar ? 'إعادة تحميل الأصناف' : 'Reload menu'}</button></div>}<div className="form-grid"><label className="field"><span>{ar ? 'الصنف' : 'Product'}</span><select disabled={!catalogReady} value={productId} onChange={event => setProductId(event.target.value)}><option value="">{ar ? 'اختر صنفاً' : 'Choose product'}</option>{products.filter(product => product.hasPrice).map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label><label className="field"><span>{ar ? 'الكمية' : 'Quantity'}</span><input type="number" min="0.001" step="0.001" value={quantity} onChange={event => setQuantity(Number(event.target.value))}/></label></div>
    {modifiersLoading && <p role="status">{ar ? 'جارٍ تحميل الإضافات…' : 'Loading modifiers…'}</p>}
    {modifiersError && <div role="alert" className="server-error">{modifiersError}<button type="button" onClick={() => setRetryModifiers(value => value + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</button></div>}
    {modifiers.map(modifier => <label key={modifier.id} className="field"><span><input type="checkbox" checked={selectedModifiers.includes(modifier.id)} onChange={event => setSelectedModifiers(current => event.target.checked ? [...current, modifier.id] : current.filter(id => id !== modifier.id))}/>{modifier.name} ({modifier.priceDelta.toLocaleString(ar ? 'ar-EG' : 'en-EG', { style: 'currency', currency: 'EGP' })})</span></label>)}
    <button type="button" disabled={!catalogReady || !productId || modifiersLoading || Boolean(modifiersError) || lines.length >= 100} onClick={addLine}>{ar ? 'إضافة للطلب' : 'Add to order'}</button>
    <ul>{lines.map((item, index) => <li key={index}>{item.name} × {item.quantity} {item.modifierNames.join(' · ')} <button type="button" onClick={() => setLines(rows => rows.filter((_, line) => line !== index))}>{ar ? 'حذف' : 'Remove'}</button></li>)}</ul>
    <p>{ar ? 'يحسب الخادم السعر والضريبة ويحفظ الطلب عند الإرسال.' : 'The server calculates prices and tax when the order is saved.'}</p>
    <div className="page-actions"><button type="submit" className="primary" disabled={!catalogReady || !lines.length || !warehouseId}>{ar ? 'إرسال للمطبخ' : 'Send to kitchen'}</button><button type="button" onClick={onClose}>{ar ? 'إلغاء' : 'Cancel'}</button></div></fieldset>
  </form></Dialog>;
}

export function RetryCreateOrderDialog({ lang, bootstrap, request, busy, error, onClose, onCreate }: DialogProps & { bootstrap: RestaurantBootstrap; request: RestaurantCreateRequest; onCreate: (input: RestaurantCreateRequest) => Promise<boolean> }) {
  const ar = lang === 'ar';
  return <Dialog lang={lang} title={ar ? 'التحقق من الطلب السابق' : 'Resolve the previous order'} busy={busy} error={error} onClose={onClose}>
    <p>{ar ? 'لم تتأكد نتيجة الطلب السابق. إعادة المحاولة ترسل نفس الطلب ومفتاحه حتى لا يُحفظ مرتين. يمكنك إغلاق النافذة ومراجعة سجل الطلبات.' : 'The previous order result was not confirmed. Retry sends the same order and request key to avoid creating it twice. You can close this dialog and review the order board.'}</p>
    <p>{bootstrap.branches.find(branch => branch.id === request.branchId)?.name || request.branchId} · {typeLabels[request.orderType][ar ? 0 : 1]}</p>
    <ul>{request.items.map((item, index) => <li key={index}>{bootstrap.products.find(product => product.id === item.productId)?.name || item.productId} × {item.quantity}</li>)}</ul>
    <div className="page-actions"><button type="button" className="primary" disabled={busy} onClick={() => void onCreate(request)}>{ar ? 'إعادة التحقق بنفس الطلب' : 'Retry the same order'}</button><button type="button" disabled={busy} onClick={onClose}>{ar ? 'إغلاق ومراجعة الطلبات' : 'Close and review orders'}</button></div>
  </Dialog>;
}

export function SettleOrderDialog({ lang, order, customers, requestKey, busy, error, onClose, onSettle }: DialogProps & { order: RestaurantOrder; customers: RestaurantBootstrap['customers']; requestKey: string; onSettle: (input: RestaurantSettleRequest) => Promise<boolean> }) {
  const ar = lang === 'ar';
  const [method, setMethod] = useState<RestaurantSettleRequest['payments'][number]['method']>('CASH');
  const [customerId, setCustomerId] = useState(order.customerId || '');
  const [reference, setReference] = useState('');
  const [tipTotal, setTipTotal] = useState(0);
  const total = Number((order.total + tipTotal).toFixed(4));
  async function submit(event: FormEvent) { event.preventDefault(); if (busy || !Number.isFinite(tipTotal) || tipTotal < 0 || (method === 'CREDIT' && !customerId)) return; await onSettle({ requestKey, customerId: customerId || null, tipTotal, payments: total > 0 ? [{ method, amount: total, reference: reference.trim() || undefined }] : [] }); }
  return <Dialog lang={lang} title={`${ar ? 'تحصيل الطلب' : 'Collect order'} ${order.orderNumber}`} busy={busy} error={error} onClose={onClose}><form onSubmit={submit}><fieldset disabled={busy} style={{ border: 0, padding: 0 }}><div className="form-grid"><label className="field"><span>{ar ? 'طريقة الدفع' : 'Payment method'}</span><select value={method} onChange={event => setMethod(event.target.value as typeof method)}><option value="CASH">{ar ? 'نقدي' : 'Cash'}</option><option value="CARD">{ar ? 'بطاقة' : 'Card'}</option><option value="BANK">{ar ? 'تحويل بنكي' : 'Bank'}</option><option value="CREDIT">{ar ? 'آجل' : 'Credit'}</option></select></label><label className="field"><span>{ar ? 'العميل' : 'Customer'}</span><select disabled={Boolean(order.customerId)} required={method === 'CREDIT'} value={customerId} onChange={event => setCustomerId(event.target.value)}><option value="">{ar ? 'بدون عميل' : 'No customer'}</option>{customers?.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label><label className="field"><span>{ar ? 'مرجع الدفع' : 'Payment reference'}</span><input maxLength={256} value={reference} onChange={event => setReference(event.target.value)}/></label><label className="field"><span>{ar ? 'إكرامية' : 'Tip'}</span><input type="number" min="0" step="0.0001" value={tipTotal} onChange={event => setTipTotal(Number(event.target.value))}/></label></div><p className="restaurant-settlement-total">{total.toLocaleString(ar ? 'ar-EG' : 'en-EG', { style: 'currency', currency: 'EGP' })}</p><div className="page-actions"><button type="submit" className="primary">{ar ? 'تحصيل وإصدار فاتورة' : 'Collect and issue invoice'}</button><button type="button" onClick={onClose}>{ar ? 'إلغاء' : 'Cancel'}</button></div></fieldset></form></Dialog>;
}
