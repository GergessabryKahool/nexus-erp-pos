'use client';

import { useEffect, useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { requestId } from "@/lib/client-request-id";
import { serverApi } from "@/lib/client-api";
import { CheckCircle2, Eye, Printer, RefreshCw, Search, X, Plus, Clock3, CheckCircle } from "lucide-react";
import type { Lang, ReturnRecord, ReturnSale } from '@/features/retail/models';
import { money } from '@/features/retail/utilities';
import { Field } from '@/features/retail/ui-states';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';

export function SalesReturnsPage({ lang, active = 'sales-return-new', branchId }: {
    lang: Lang;
    active?: string;
    branchId?: string;
}) {
    const ar = lang === 'ar';
    const [tab, setTab] = useState<'new' | 'review'>(() => active === 'sales-return-review' ? 'review' : 'new');
    useEffect(() => {
        if (active === 'sales-return-review')
            setTab('review');
        else if (active === 'sales-return-new' || active === 'pos-returns')
            setTab('new');
    }, [active]);
    // Review state
    const [returnsList, setReturnsList] = useState<ReturnRecord[]>([]);
    const [loadingReturns, setLoadingReturns] = useState(false);
    const [reviewError, setReviewError] = useState('');
    const [reviewMessage, setReviewMessage] = useState('');
    const [filterStatus, setFilterStatus] = useState<'all' | 'DRAFT' | 'COMPLETED' | 'VOID'>(() => active === 'sales-return-review' ? 'DRAFT' : 'all');
    const [searchReview, setSearchReview] = useState('');
    const [selectedReturn, setSelectedReturn] = useState<ReturnRecord | null>(null);
    const [printingReturn, setPrintingReturn] = useState<ReturnRecord | null>(null);
    const [actionBusyId, setActionBusyId] = useState<string | null>(null);
    const detailsDialogRef = useDialogAccessibility(Boolean(selectedReturn), () => { if (!actionBusyId) setSelectedReturn(null); });
    const receiptDialogRef = useDialogAccessibility(Boolean(printingReturn), () => setPrintingReturn(null));
    // New return state
    const [returnScans, setReturnScans] = useState<Record<string, string>>({});
    const [search, setSearch] = useState('');
    const [sale, setSale] = useState<ReturnSale | null>(null);
    const [refundMethod, setRefundMethod] = useState('CASH');
    const [notes, setNotes] = useState('');
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [conditions, setConditions] = useState<Record<string, 'RESELLABLE' | 'DAMAGED'>>({});
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [uncertain, setUncertain] = useState(false);
    const [uncertainMode, setUncertainMode] = useState<'draft' | 'complete' | null>(null);
    const returnKey = useRef(''), returnSubmission = useRef<string | null>(null), returnInFlight = useRef(false), draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => { if (draftTimerRef.current) clearTimeout(draftTimerRef.current); }, []);
    const fetchReturns = useCallback(async () => {
        setLoadingReturns(true);
        setReviewError('');
        try {
            const branchQuery = branchId ? `&branchId=${encodeURIComponent(branchId)}` : '';
            const payload = await serverApi<{
                returns: ReturnRecord[];
            }>(`/api/returns?mode=list${branchQuery}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
            if (Array.isArray(payload?.returns)) {
                setReturnsList(payload.returns);
            }
        }
        catch (cause) {
            setReviewError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل سجل المرتجعات.' : 'Failed to load returns.'));
        }
        finally {
            setLoadingReturns(false);
        }
    }, [ar, branchId]);
    useEffect(() => {
        if (tab === 'review') {
            void fetchReturns();
        }
    }, [tab, fetchReturns]);
    const handleReviewAction = async (retId: string, action: 'approve' | 'void') => {
        if (actionBusyId)
            return;
        const actionLabel = action === 'approve' ? (ar ? 'اعتماد هذا المرتجع' : 'approve this return') : (ar ? 'إلغاء هذا المرتجع' : 'void this return');
        if (!window.confirm(ar ? `هل أنت متأكد من ${actionLabel}؟` : `Are you sure you want to ${actionLabel}?`))
            return;
        setActionBusyId(retId);
        setReviewError('');
        setReviewMessage('');
        try {
            const payload = await serverApi<{
                returnNumber: string;
                status: string;
            }>(`/api/returns`, {
                method: 'PATCH',
                body: JSON.stringify({ returnId: retId, action }),
                signal: AbortSignal.timeout(30000)
            });
            setReviewMessage(action === 'approve' ? (ar ? `تم اعتماد المرتجع بنجاح (${payload.returnNumber}) وتحديث المخزون والحسابات.` : `Return ${payload.returnNumber} approved.`) : (ar ? `تم إلغاء المرتجع (${payload.returnNumber}).` : `Return ${payload.returnNumber} voided.`));
            if (selectedReturn?.id === retId) {
                setSelectedReturn(null);
            }
            await fetchReturns();
            window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
        }
        catch (cause) {
            setReviewError(cause instanceof Error ? cause.message : (ar ? 'تعذر تنفيذ العملية.' : 'Action failed.'));
        }
        finally {
            setActionBusyId(null);
        }
    };
    const findSale = async () => { if (loading || busy || uncertain)
        return; returnKey.current = ''; returnSubmission.current = null; setLoading(true); setError(''); setMessage(''); setSale(null); setQuantities({}); setConditions({}); setReturnScans({}); setNotes(''); try {
        const branchQuery = branchId ? `&branchId=${encodeURIComponent(branchId)}` : '';
        const payload = await serverApi<{
            sales: ReturnSale[];
        }>(`/api/returns?q=${encodeURIComponent(search.trim())}${branchQuery}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
        if (!Array.isArray(payload.sales))
            throw new Error(ar ? 'استجابة البحث عن الفاتورة غير صالحة.' : 'The invoice search response was invalid.');
        const match = payload.sales[0];
        if (!match)
            throw new Error(ar ? 'لم يتم العثور على فاتورة مكتملة بهذا الرقم.' : 'No completed sale matched this invoice number.');
        setSale(match);
    }
    catch (cause) {
        setError(cause instanceof Error ? cause.message : 'تعذر البحث عن الفاتورة.');
    }
    finally {
        setLoading(false);
    } };
    const selectedItems = sale?.items.filter(item => Number(quantities[item.saleItemId] || 0) > 0) || [];
    const refundTotal = selectedItems.reduce((sum, item) => sum + Number(item.lineTotal) * Number(quantities[item.saleItemId]) / Number(item.quantity), 0);
    const submit = async (asDraft: boolean = false) => {
        if (busy || loading || returnInFlight.current)
            return;
        if (!sale || !selectedItems.length) {
            setError(ar ? 'اختر كمية مرتجع واحدة على الأقل.' : 'Select at least one return quantity.');
            return;
        }
        const promptText = asDraft ? (ar ? `حفظ طلب مرتجع بقيمة ${money(refundTotal)} ج.م كطلب قيد المراجعة؟` : `Save return draft for ${money(refundTotal)} EGP?`) : (ar ? `تأكيد واعتماد فوري لمرتجع بقيمة ${money(refundTotal)} ج.م؟` : `Confirm immediate refund of ${money(refundTotal)} EGP?`);
        if (!returnSubmission.current && !window.confirm(promptText))
            return;
        returnInFlight.current = true;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            if (!returnKey.current)
                returnKey.current = requestId();
            if (!returnSubmission.current) {
                setUncertainMode(asDraft ? 'draft' : 'complete');
                returnSubmission.current = JSON.stringify({ saleId: sale.id, refundMethod, notes, asDraft, deviceScans: returnScans, items: selectedItems.map(item => ({ saleItemId: item.saleItemId, quantity: Number(quantities[item.saleItemId]), condition: conditions[item.saleItemId] || 'RESELLABLE' })), requestKey: returnKey.current });
            }
            const payload = await serverApi<{
                returnNumber: string;
                total: number | string;
                status?: string;
            }>('/api/returns', { method: 'POST', body: returnSubmission.current, signal: AbortSignal.timeout(30000) });
            if (!payload || typeof payload.returnNumber !== 'string' || !Number.isFinite(Number(payload.total)))
                throw new Error(ar ? 'تعذر تأكيد نتيجة المرتجع. أعد محاولة نفس الطلب.' : 'The return result could not be confirmed. Retry the same request.');
            returnSubmission.current = null;
            returnKey.current = '';
            setUncertain(false);
            setUncertainMode(null);
            if (asDraft || payload.status === 'DRAFT') {
                setMessage(`${ar ? 'تم حفظ طلب المرتجع بنجاح وهو الآن قيد المراجعة والاعتماد' : 'Return draft created, now under review'} — ${payload.returnNumber} — ${money(Number(payload.total))} ${ar ? 'ج.م' : 'EGP'}`);
            }
            else {
                setMessage(`${ar ? 'تم تسجيل المرتجع بنجاح واعتماده فوراً' : 'Return completed'} — ${payload.returnNumber} — ${money(Number(payload.total))} ${ar ? 'ج.م' : 'EGP'}`);
            }
            setSale(null);
            setSearch('');
            setQuantities({});
            setConditions({});
            setReturnScans({});
            setNotes('');
            window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
            if (asDraft) {
                if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
                draftTimerRef.current = setTimeout(() => { setTab('review'); void fetchReturns(); }, 1200);
            }
        }
        catch (cause) {
            const status = (cause as {
                status?: number;
            }).status;
            if (status && status >= 400 && status < 500) {
                returnSubmission.current = null;
                setUncertain(false);
                setUncertainMode(null);
            }
            else
                setUncertain(Boolean(returnSubmission.current));
            setError(cause instanceof Error ? cause.message : 'تعذر تسجيل المرتجع.');
        }
        finally {
            returnInFlight.current = false;
            setBusy(false);
        }
    };
    const draftCount = returnsList.filter(r => r.status === 'DRAFT').length;
    const completedCount = returnsList.filter(r => r.status === 'COMPLETED').length;
    const voidCount = returnsList.filter(r => r.status === 'VOID').length;
    const totalRefundsValue = returnsList.filter(r => r.status === 'COMPLETED').reduce((sum, r) => sum + Number(r.total || 0), 0);
    const filteredReturns = returnsList.filter(r => {
        const matchStatus = filterStatus === 'all' || r.status === filterStatus;
        const text = searchReview.toLowerCase().trim();
        const matchText = !text || [r.returnNumber, r.saleNumber, r.branch, r.cashier, r.notes || '', r.refundMethod].some(val => String(val || '').toLowerCase().includes(text));
        return matchStatus && matchText;
    });
    return (<div className="page">
   {/* Segmented Mode Tabs */}
   <div className="accounting-tabs" style={{ marginBottom: 18, display: 'flex', gap: 10, borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
    <button type="button" className={tab === 'review' ? 'selected' : ''} onClick={() => setTab('review')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, fontWeight: 700, border: tab === 'review' ? '2px solid var(--primary)' : '1px solid var(--line)', background: tab === 'review' ? 'var(--surface-soft, rgba(30,58,138,0.08))' : 'transparent', cursor: 'pointer' }}>
     <Clock3 size={17}/>
     <span>{ar ? 'مرتجعات قيد المراجعة والسجل' : 'Under Review & History'}</span>
     {draftCount > 0 && <span style={{ background: 'var(--state-warn-bg, rgba(245, 158, 11, 0.15))', color: 'var(--state-warn-text, #fbbf24)', padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 800 }}>{draftCount} {ar ? 'قيد المراجعة' : 'pending'}</span>}
    </button>
    <button type="button" className={tab === 'new' ? 'selected' : ''} onClick={() => setTab('new')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, fontWeight: 700, border: tab === 'new' ? '2px solid var(--primary)' : '1px solid var(--line)', background: tab === 'new' ? 'var(--surface-soft, rgba(30,58,138,0.08))' : 'transparent', cursor: 'pointer' }}>
     <Plus size={17}/>
     <span>{ar ? 'تسجيل مرتجع جديد' : 'New Sales Return'}</span>
    </button>
   </div>

   {tab === 'review' ? (<>
     {/* Review & Approval Page */}
     <div className="page-title">
      <div>
       <div className="trail">{ar ? 'المبيعات / مرتجعات المبيعات' : 'Sales / Returns'}</div>
       <h1>{ar ? 'مرتجعات قيد المراجعة والسجل' : 'Returns Under Review & History'}</h1>
       <p>{ar ? 'متابعة واعتماد طلبات المرتجعات، فحص الأصناف، استرداد المبالغ وسجل كافة العمليات.' : 'Monitor and approve sales returns, inspect returned items, and manage refund audits.'}</p>
      </div>
      <div className="page-actions">
       <button disabled={loadingReturns} onClick={() => void fetchReturns()}><RefreshCw size={15} className={loadingReturns ? 'spin' : ''}/>{loadingReturns ? (ar ? 'جارٍ التحميل…' : 'Loading…') : (ar ? 'تحديث البيانات' : 'Refresh')}</button>
       <button className="primary" onClick={() => setTab('new')}><Plus size={15}/>{ar ? 'تسجيل مرتجع جديد' : 'Create Return'}</button>
      </div>
     </div>

     {reviewError && <div className="server-error" role="alert">{reviewError}</div>}
     {reviewMessage && <div className="success-banner" role="status">{reviewMessage}</div>}

     {/* Stats KPI Cards */}
     <div className="report-kpis">
      <div className="card">
       <span>{ar ? 'طلبات قيد المراجعة والاعتماد' : 'Under Review / Pending'}</span>
       <strong style={{ color: '#d97706' }}>{draftCount}</strong>
      </div>
      <div className="card">
       <span>{ar ? 'مرتجعات معتمدة ومكتملة' : 'Completed Returns'}</span>
       <strong style={{ color: '#16a34a' }}>{completedCount}</strong>
      </div>
      <div className="card">
       <span>{ar ? 'إجمالي المبالغ المستردة' : 'Total Refunded Amount'}</span>
       <strong>{money(totalRefundsValue)} {ar ? 'ج.م' : 'EGP'}</strong>
      </div>
      <div className="card">
       <span>{ar ? 'مرتجعات ملغاة' : 'Voided / Rejected'}</span>
       <strong style={{ color: '#dc2626' }}>{voidCount}</strong>
      </div>
     </div>

     {/* Filters & Search Toolbar */}
     <div className="toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
       <button type="button" className={filterStatus === 'DRAFT' ? 'selected' : ''} onClick={() => setFilterStatus('DRAFT')} style={{ fontWeight: 700 }}>
        {ar ? 'قيد المراجعة' : 'Under Review'} {draftCount > 0 ? `(${draftCount})` : ''}
       </button>
       <button type="button" className={filterStatus === 'all' ? 'selected' : ''} onClick={() => setFilterStatus('all')}>
        {ar ? 'الكل' : 'All'} ({returnsList.length})
       </button>
       <button type="button" className={filterStatus === 'COMPLETED' ? 'selected' : ''} onClick={() => setFilterStatus('COMPLETED')}>
        {ar ? 'معتمدة ومكتملة' : 'Completed'} ({completedCount})
       </button>
       <button type="button" className={filterStatus === 'VOID' ? 'selected' : ''} onClick={() => setFilterStatus('VOID')}>
        {ar ? 'ملغاة' : 'Void'} ({voidCount})
       </button>
      </div>
      <div className="search-box" style={{ minWidth: 260 }}>
       <Search size={15}/>
       <input aria-label={ar ? 'بحث في سجل المرتجعات' : 'Search returns'} value={searchReview} onChange={e => setSearchReview(e.target.value)} placeholder={ar ? 'بحث برقم المرتجع، الفاتورة، الكاشير...' : 'Search return #, invoice #, cashier...'}/>
      </div>
     </div>

     {/* Returns Table */}
     <div className="card table-card">
      <div className="card-head">
       <h3>{ar ? 'سجل طلبات المرتجعات' : 'Returns Records'}</h3>
       <span>{loadingReturns ? (ar ? 'جارٍ التحميل…' : 'Loading…') : `${filteredReturns.length} ${ar ? 'سجل' : 'records'}`}</span>
      </div>
      {loadingReturns ? (<div className="empty-state">{ar ? 'جارٍ تحميل بيانات المرتجعات من الخادم…' : 'Loading returns from database…'}</div>) : !filteredReturns.length ? (<div className="empty-state" style={{ padding: '40px 20px', textAlign: 'center' }}>
        <Clock3 size={40} style={{ opacity: 0.35, marginBottom: 12 }}/>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>{filterStatus === 'DRAFT' ? (ar ? 'لا توجد طلبات مرتجعات قيد المراجعة حالياً.' : 'No returns currently under review.') : (ar ? 'لا توجد سجلات تطابق البحث.' : 'No return records match the criteria.')}</p>
        <button type="button" className="primary" style={{ marginTop: 14 }} onClick={() => setTab('new')}><Plus size={14}/> {ar ? 'تسجيل مرتجع جديد' : 'Create New Return'}</button>
       </div>) : (<div className="table-wrap">
        <table>
         <thead>
          <tr>
           <th>{ar ? 'رقم المرتجع' : 'Return #'}</th>
           <th>{ar ? 'الفاتورة الأصلية' : 'Invoice #'}</th>
           <th>{ar ? 'الفرع / المخزن' : 'Branch / Warehouse'}</th>
           <th>{ar ? 'المسؤول / الكاشير' : 'Cashier'}</th>
           <th>{ar ? 'المبلغ المسترد' : 'Refund Total'}</th>
           <th>{ar ? 'طريقة الرد' : 'Method'}</th>
           <th>{ar ? 'الحالة' : 'Status'}</th>
           <th>{ar ? 'التاريخ' : 'Date'}</th>
           <th>{ar ? 'إجراءات' : 'Actions'}</th>
          </tr>
         </thead>
         <tbody>
          {filteredReturns.map(ret => (<tr key={ret.id}>
            <td>
             <b>{ret.returnNumber}</b>
             {ret.items?.length > 0 && <small>{ret.items.length} {ar ? 'أصناف' : 'items'}</small>}
            </td>
            <td>
             <span>{ret.saleNumber}</span>
            </td>
            <td>
             <span>{ret.branch}</span>
             <small>{ret.warehouse}</small>
            </td>
            <td>{ret.cashier}</td>
            <td>
             <b style={{ color: 'var(--primary)' }}>{money(Number(ret.total))} {ar ? 'ج.م' : 'EGP'}</b>
            </td>
            <td>
             <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 6, fontSize: 12, background: 'var(--surface-soft, rgba(0,0,0,0.05))' }}>
              {ret.refundMethod === 'CASH' ? (ar ? 'نقدي' : 'Cash') : ret.refundMethod === 'WALLET' ? (ar ? 'محفظة' : 'Wallet') : ret.refundMethod === 'CARD' ? (ar ? 'بطاقة' : 'Card') : ret.refundMethod === 'BANK' ? (ar ? 'تحويل بنكي' : 'Bank') : ret.refundMethod}
             </span>
            </td>
            <td>
             {ret.status === 'DRAFT' ? (<span className="status warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
               <Clock3 size={13}/>
               {ar ? 'قيد المراجعة' : 'Under Review'}
              </span>) : ret.status === 'COMPLETED' ? (<span className="status ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
               <CheckCircle2 size={13}/>
               {ar ? 'معتمد ومكتمل' : 'Completed'}
              </span>) : (<span className="status danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
               <X size={13}/>
               {ar ? 'ملغي' : 'Void'}
              </span>)}
            </td>
            <td>
             <small>{new Date(ret.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-US')}</small>
            </td>
            <td>
             <div className="row-actions" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button type="button" className="icon-btn" title={ar ? 'عرض التفاصيل والأصناف' : 'View details'} onClick={() => setSelectedReturn(ret)}>
               <Eye size={15}/>
              </button>
              {ret.status === 'DRAFT' && (<>
                <button type="button" className="primary" disabled={actionBusyId === ret.id} style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }} title={ar ? 'اعتماد المرتجع وإعادة المخزون ورد المبلغ' : 'Approve return'} onClick={() => void handleReviewAction(ret.id, 'approve')}>
                 <CheckCircle size={13}/>
                 {actionBusyId === ret.id ? (ar ? 'جارٍ الاعتماد…' : 'Approving…') : (ar ? 'اعتماد' : 'Approve')}
                </button>
                <button type="button" disabled={actionBusyId === ret.id} style={{ padding: '4px 10px', fontSize: 12, color: '#dc2626', borderColor: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: 4 }} title={ar ? 'إلغاء ورفض طلب المرتجع' : 'Void / reject return'} onClick={() => void handleReviewAction(ret.id, 'void')}>
                 <X size={13}/>
                 {ar ? 'إلغاء' : 'Void'}
                </button>
               </>)}
              <button type="button" className="icon-btn" title={ar ? 'طباعة إيصال المرتجع' : 'Print receipt'} onClick={() => setPrintingReturn(ret)}>
               <Printer size={15}/>
              </button>
             </div>
            </td>
           </tr>))}
         </tbody>
        </table>
       </div>)}
     </div>
    </>) : (<>
     {/* New Return Form */}
     <div className="page-title">
      <div>
       <div className="trail">{ar ? 'المبيعات / مرتجعات المبيعات' : 'Sales / Returns'}</div>
       <h1>{ar ? 'تسجيل مرتجع بيع جديد' : 'Create sales return'}</h1>
       <p>{ar ? 'المرتجع مرتبط بفاتورة أصلية، ويعيد المخزون الصالح ويسجل رد النقدية مع الصلاحيات والتدقيق.' : 'Returns are tied to an original sale, restock resellable items, reconcile cash refunds and write to audit.'}</p>
      </div>
      <div className="page-actions">
       <button onClick={() => setTab('review')}><Clock3 size={15}/> {ar ? 'سجل المرتجعات وقيد المراجعة' : 'Returns Review & History'}</button>
      </div>
     </div>

     {error && <div className="server-error" role="alert">{error}</div>}
     {message && (<div className="success-banner" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
       <span>{message}</span>
       <button type="button" style={{ marginRight: 12, padding: '4px 10px', fontSize: 12 }} onClick={() => setTab('review')}>{ar ? 'عرض في قيد المراجعة' : 'View in Review'}</button>
      </div>)}
     {uncertain && <p className="product-help" role="status">{ar ? 'نتيجة الاتصال غير مؤكدة. أعد محاولة نفس المرتجع؛ الأصناف والمبلغ وطريقة الرد محفوظة كما أرسلتها لمنع تكرار رد المبلغ.' : 'Connection outcome is uncertain. Retry the same return; its items, amount and refund method are kept unchanged to prevent duplicate refunds.'}</p>}

     <div className="card">
      <div className="form-grid">
       <Field label={ar ? 'رقم الفاتورة الأصلية' : 'Original invoice number'}>
        <input disabled={loading || busy || uncertain} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') {
            event.preventDefault();
            void findSale();
        } }} placeholder="SAL-..."/>
       </Field>
       <div className="field">
        <span>&nbsp;</span>
        <button className="primary" onClick={() => void findSale()} disabled={loading || busy || uncertain || !search.trim()}>
         <Search size={15}/>
         {loading ? (ar ? 'جارٍ البحث…' : 'Searching…') : (ar ? 'بحث عن الفاتورة' : 'Find invoice')}
        </button>
       </div>
      </div>
     </div>

     {sale && (<>
       <div className="report-kpis">
        <div className="card"><span>{ar ? 'رقم الفاتورة' : 'Invoice'}</span><strong>{sale.saleNumber}</strong></div>
        <div className="card"><span>{ar ? 'الفرع' : 'Branch'}</span><strong>{sale.branch}</strong></div>
        <div className="card"><span>{ar ? 'إجمالي الفاتورة' : 'Sale total'}</span><strong>{money(Number(sale.total))} {ar ? 'ج.م' : 'EGP'}</strong></div>
       </div>

       <div className="card table-card">
        <div className="card-head"><h3>{ar ? 'حدد الأصناف والكميات' : 'Choose items and quantities'}</h3></div>
        <div className="table-wrap">
         <table>
          <thead>
           <tr>
            <th>{ar ? 'المنتج' : 'Product'}</th>
            <th>{ar ? 'المباع' : 'Sold'}</th>
            <th>{ar ? 'تم رده' : 'Already returned'}</th>
            <th>{ar ? 'كمية المرتجع' : 'Return quantity'}</th>
            <th>{ar ? 'حالة الصنف' : 'Condition'}</th>
           </tr>
          </thead>
          <tbody>
           {sale.items.map(item => {
                    const available = Math.max(0, Number(item.quantity) - Number(item.returnedQuantity));
                    return (<tr key={item.saleItemId}>
              <td>
               <b>{item.name}</b>
               <small>{item.code}</small>
               {item.bundleSnapshot && <small>{ar ? 'محتويات العرض' : 'Bundle contents'}: {item.bundleComponents?.map(component => component.name + ' × ' + component.quantity).join(' · ')}</small>}
               {item.identifiedDevice && <input disabled={busy || uncertain} aria-label={ar ? 'امسح سيريال الجهاز أو IMEI' : 'Scan device serial or IMEI'} placeholder="Serial / IMEI" value={returnScans[item.saleItemId] || ''} onChange={e => setReturnScans({ ...returnScans, [item.saleItemId]: e.target.value })}/>}
              </td>
              <td>{available + Number(item.returnedQuantity)}</td>
              <td>{Number(item.returnedQuantity)}</td>
              <td>
               <input aria-label={ar ? `كمية مرتجع ${item.name}` : `Return quantity for ${item.name}`} type="number" min="0" max={available} step="0.001" disabled={!available || busy || uncertain} value={quantities[item.saleItemId] || ''} onChange={event => setQuantities(current => ({ ...current, [item.saleItemId]: event.target.value }))}/>
              </td>
              <td>
               <select disabled={busy || uncertain} aria-label={ar ? `حالة مرتجع ${item.name}` : `Return condition for ${item.name}`} value={conditions[item.saleItemId] || 'RESELLABLE'} onChange={event => setConditions(current => ({ ...current, [item.saleItemId]: event.target.value as 'RESELLABLE' | 'DAMAGED' }))}>
                <option value="RESELLABLE">{ar ? 'صالح للبيع — يعاد للمخزون' : 'Resellable — restock'}</option>
                <option value="DAMAGED">{ar ? 'تالف — لا يعاد للمخزون' : 'Damaged — do not restock'}</option>
               </select>
              </td>
             </tr>);
                })}
          </tbody>
         </table>
        </div>
       </div>

       <div className="card">
        <div className="form-grid">
         <Field label={ar ? 'طريقة رد المبلغ' : 'Refund method'}>
          <select disabled={busy || uncertain} value={refundMethod} onChange={event => setRefundMethod(event.target.value)}>
           <option value="CASH">{ar ? 'نقدي' : 'Cash'}</option>
           <option value="CARD">{ar ? 'بطاقة' : 'Card'}</option>
           <option value="BANK">{ar ? 'تحويل بنكي' : 'Bank transfer'}</option>
           <option value="WALLET">{ar ? 'محفظة إلكترونية' : 'Wallet'}</option>
          </select>
         </Field>
         <Field label={ar ? 'سبب/ملاحظات' : 'Reason / notes'}>
          <input disabled={busy || uncertain} value={notes} maxLength={500} onChange={event => setNotes(event.target.value)}/>
         </Field>
        </div>
        <div className="page-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
         <strong>{ar ? 'المبلغ المتوقع رده' : 'Refund total'}: {money(refundTotal)} {ar ? 'ج.م' : 'EGP'}</strong>
         <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button type="button" disabled={busy || !selectedItems.length || (uncertain && uncertainMode === 'complete')} style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => void submit(true)}>
           <Clock3 size={15}/>
           {busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ كطلب قيد المراجعة' : 'Save as Under Review')}
          </button>
          <button type="button" className="primary" disabled={busy || !selectedItems.length || (uncertain && uncertainMode === 'draft')} style={{ padding: '10px 18px', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => void submit(false)}>
           <CheckCircle2 size={15}/>
           {busy ? (ar ? 'جارٍ التسجيل…' : 'Saving…') : uncertain ? (ar ? 'إعادة محاولة نفس المرتجع' : 'Retry the same return') : (ar ? 'تأكيد واعتماد فوري' : 'Complete immediately')}
          </button>
         </div>
        </div>
       </div>
      </>)}
    </>)}

   {/* Details Modal */}
   {selectedReturn && typeof document !== 'undefined' && createPortal(<div className="overlay" dir={ar ? 'rtl' : 'ltr'} onClick={() => { if (!actionBusyId) setSelectedReturn(null); }}>
     <div ref={detailsDialogRef} className="modal wide" role="dialog" aria-modal="true" aria-labelledby="return-details-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
      <div className="modal-head">
       <h3 id="return-details-title">{ar ? 'تفاصيل طلب المرتجع' : 'Return Details'} — {selectedReturn.returnNumber}</h3>
       <button type="button" disabled={Boolean(actionBusyId)} aria-label={ar ? 'إغلاق تفاصيل المرتجع' : 'Close return details'} onClick={() => setSelectedReturn(null)}><X /></button>
      </div>
      <div className="modal-body" style={{ padding: '20px' }}>
       <div className="report-kpis" style={{ marginBottom: 18 }}>
        <div className="card"><span>{ar ? 'الفاتورة الأصلية' : 'Original Sale'}</span><strong>{selectedReturn.saleNumber}</strong></div>
        <div className="card"><span>{ar ? 'الفرع' : 'Branch'}</span><strong>{selectedReturn.branch}</strong></div>
        <div className="card"><span>{ar ? 'المبلغ المسترد' : 'Refund Total'}</span><strong style={{ color: 'var(--primary)' }}>{money(Number(selectedReturn.total))} {ar ? 'ج.م' : 'EGP'}</strong></div>
        <div className="card"><span>{ar ? 'الحالة' : 'Status'}</span><strong>{selectedReturn.status === 'DRAFT' ? (ar ? 'قيد المراجعة' : 'Under Review') : selectedReturn.status === 'COMPLETED' ? (ar ? 'معتمد ومكتمل' : 'Completed') : (ar ? 'ملغي' : 'Void')}</strong></div>
       </div>

       <div className="card table-card" style={{ margin: '14px 0' }}>
        <div className="card-head"><h3>{ar ? 'الأصناف المرتجعة' : 'Returned Items'}</h3></div>
        <div className="table-wrap">
         <table>
          <thead>
           <tr>
            <th>{ar ? 'المنتج' : 'Product'}</th>
            <th>{ar ? 'الكود' : 'SKU'}</th>
            <th>{ar ? 'الكمية المرتجعة' : 'Quantity'}</th>
            <th>{ar ? 'القيمة' : 'Amount'}</th>
            <th>{ar ? 'حالة الصنف' : 'Condition'}</th>
           </tr>
          </thead>
          <tbody>
           {selectedReturn.items?.map((item, idx) => (<tr key={item.id || idx}>
             <td><b>{item.productName}</b></td>
             <td><small>{item.code}</small></td>
             <td><b>{item.quantity}</b></td>
             <td>{money(Number(item.amount))} {ar ? 'ج.م' : 'EGP'}</td>
             <td>
              <span style={{ fontSize: 12, padding: '3px 8px', borderRadius: 6, background: item.condition === 'RESELLABLE' ? 'var(--state-ok-bg,#dcfce7)' : 'var(--state-error-bg,#fee2e2)', color: item.condition === 'RESELLABLE' ? '#16a34a' : '#dc2626' }}>
               {item.condition === 'RESELLABLE' ? (ar ? 'صالح للبيع — يعاد للمخزون' : 'Resellable — Restocked') : (ar ? 'تالف — لا يعاد للمخزون' : 'Damaged')}
              </span>
             </td>
            </tr>))}
          </tbody>
         </table>
        </div>
       </div>

       <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12, padding: '12px', background: 'var(--surface-soft, rgba(0,0,0,0.03))', borderRadius: 12 }}>
        <div><small style={{ color: 'var(--muted)' }}>{ar ? 'المسؤول / الكاشير' : 'Cashier'}</small><div><b>{selectedReturn.cashier}</b></div></div>
        <div><small style={{ color: 'var(--muted)' }}>{ar ? 'طريقة رد المبلغ' : 'Refund Method'}</small><div><b>{selectedReturn.refundMethod}</b></div></div>
        <div><small style={{ color: 'var(--muted)' }}>{ar ? 'تاريخ التسجيل' : 'Created At'}</small><div><b>{new Date(selectedReturn.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-US')}</b></div></div>
        {selectedReturn.notes && <div style={{ gridColumn: '1/-1' }}><small style={{ color: 'var(--muted)' }}>{ar ? 'سبب المرتجع / ملاحظات' : 'Notes'}</small><div>{selectedReturn.notes}</div></div>}
       </div>
      </div>
      <div className="modal-foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
       <div style={{ display: 'flex', gap: 8 }}>
        {selectedReturn.status === 'DRAFT' && (<>
          <button type="button" className="primary" disabled={actionBusyId === selectedReturn.id} onClick={() => void handleReviewAction(selectedReturn.id, 'approve')}>
           <CheckCircle size={15}/>
           {actionBusyId === selectedReturn.id ? (ar ? 'جارٍ الاعتماد…' : 'Approving…') : (ar ? 'اعتماد المرتجع الآن' : 'Approve Return')}
          </button>
          <button type="button" disabled={actionBusyId === selectedReturn.id} style={{ color: '#dc2626', borderColor: '#fca5a5' }} onClick={() => void handleReviewAction(selectedReturn.id, 'void')}>
           <X size={15}/>
           {ar ? 'إلغاء الطلب' : 'Void Request'}
          </button>
         </>)}
       </div>
       <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setPrintingReturn(selectedReturn)}><Printer size={15}/> {ar ? 'طباعة الإيصال' : 'Print Receipt'}</button>
        <button type="button" disabled={Boolean(actionBusyId)} onClick={() => setSelectedReturn(null)}>{ar ? 'إغلاق' : 'Close'}</button>
       </div>
      </div>
     </div>
    </div>, document.body)}

   {/* Printing Return Receipt Modal */}
   {printingReturn && typeof document !== 'undefined' && createPortal(<div className="overlay" dir={ar ? 'rtl' : 'ltr'} onClick={() => setPrintingReturn(null)}>
     <div ref={receiptDialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="return-receipt-title" tabIndex={-1} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
      <div className="modal-head">
       <h3 id="return-receipt-title">{ar ? 'إيصال مرتجع مبيعات' : 'Return Receipt'}</h3>
       <button type="button" aria-label={ar ? 'إغلاق إيصال المرتجع' : 'Close return receipt'} onClick={() => setPrintingReturn(null)}><X /></button>
      </div>
      <div className="modal-body" style={{ padding: '20px', fontFamily: 'monospace' }}>
       <div style={{ textAlign: 'center', borderBottom: '1px dashed var(--line)', paddingBottom: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{ar ? 'إشعار مرتجع مبيعات' : 'Sales return receipt'}</h2>
        <small>{printingReturn.branch} — {printingReturn.warehouse}</small>
        <div style={{ marginTop: 6 }}><b>{printingReturn.returnNumber}</b></div>
        <div><small>{new Date(printingReturn.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-US')}</small></div>
       </div>

       <div style={{ fontSize: 13, display: 'grid', gap: 4, marginBottom: 12 }}>
        <div>{ar ? 'الفاتورة الأصلية:' : 'Original invoice:'} <b>{printingReturn.saleNumber}</b></div>
        <div>{ar ? 'الكاشير:' : 'Cashier:'} <b>{printingReturn.cashier}</b></div>
        <div>{ar ? 'طريقة الرد:' : 'Refund method:'} <b>{printingReturn.refundMethod}</b></div>
        <div>{ar ? 'الحالة:' : 'Status:'} <b>{printingReturn.status === 'DRAFT' ? (ar ? 'قيد المراجعة' : 'Under review') : printingReturn.status === 'COMPLETED' ? (ar ? 'معتمد ومكتمل' : 'Completed') : (ar ? 'ملغي' : 'Void')}</b></div>
       </div>

       <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginBottom: 12 }}>
        <thead>
         <tr style={{ borderBottom: '1px solid var(--line)' }}>
          <th style={{ textAlign: 'start', padding: '4px' }}>{ar ? 'الصنف' : 'Product'}</th>
          <th style={{ textAlign: 'center', padding: '4px' }}>{ar ? 'الكمية' : 'Quantity'}</th>
          <th style={{ textAlign: 'end', padding: '4px' }}>{ar ? 'القيمة' : 'Amount'}</th>
         </tr>
        </thead>
        <tbody>
         {printingReturn.items?.map((item, i) => (<tr key={i} style={{ borderBottom: '1px dotted var(--line)' }}>
           <td style={{ padding: '4px' }}>{item.productName}</td>
           <td style={{ textAlign: 'center', padding: '4px' }}>{item.quantity}</td>
           <td style={{ textAlign: 'end', padding: '4px' }}>{money(Number(item.amount))}</td>
          </tr>))}
        </tbody>
       </table>

       <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 15 }}>
        <b>{ar ? 'إجمالي المبلغ المسترد:' : 'Total refund:'}</b>
        <b style={{ color: 'var(--primary)' }}>{money(Number(printingReturn.total))} {ar ? 'ج.م' : 'EGP'}</b>
       </div>
       {printingReturn.notes && <div style={{ fontSize: 11, marginTop: 8, color: 'var(--muted)' }}>{ar ? 'ملاحظات:' : 'Notes:'} {printingReturn.notes}</div>}
      </div>
      <div className="modal-foot">
       <button type="button" onClick={() => setPrintingReturn(null)}>{ar ? 'إغلاق' : 'Close'}</button>
       <button type="button" className="primary" onClick={() => window.print()}><Printer size={15}/> {ar ? 'طباعة' : 'Print'}</button>
      </div>
     </div>
    </div>, document.body)}
  </div>);
}
