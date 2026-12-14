'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Smartphone, CheckCircle, XCircle, RefreshCw, AlertTriangle, Send } from 'lucide-react';
import { DEFAULT_MERCHANT_PHONE } from '@/lib/wallet-constants';
import { serverApi } from '@/lib/client-api';
import { useRealtimeRefresh } from '@/lib/client/use-realtime-refresh';
import { useRequestController } from '@/lib/client/use-request-controller';

interface WalletTransfer {
  id: string;
  provider: string;
  merchant_phone: string;
  sender_phone: string | null;
  amount: number | string;
  reference_number: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';
  online_order_number?: string | null;
  pos_sale_number?: string | null;
  verified_at?: string | null;
  verified_by_name?: string | null;
  created_at: string;
}

export default function WalletPaymentsPanel({ lang, permissions = [] }: { lang: 'ar' | 'en'; permissions?: readonly string[] }) {
  const ar = lang === 'ar';
  const canView = permissions.includes('system.admin') || ['cash.view', 'accounting.view', 'accounting.reconcile', 'online.finance'].some(permission => permissions.includes(permission));
  const canManage = permissions.includes('system.admin') || ['accounting.reconcile', 'online.finance'].some(permission => permissions.includes(permission));
  const [transfers, setTransfers] = useState<WalletTransfer[]>([]);
  const [merchantPhone, setMerchantPhone] = useState(DEFAULT_MERCHANT_PHONE);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [smsInput, setSmsInput] = useState('');
  const [matchingSms, setMatchingSms] = useState(false);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const inFlight = useRef(false);
  const startRequest = useRequestController();

  const loadTransfers = useCallback(async () => {
    if (!canView) { setTransfers([]); setNextOffset(null); setLoading(false); return; }
    const controller = startRequest();
    setLoading(true);
    setError('');
    try {
      const data = await serverApi<{ transfers: WalletTransfer[]; nextOffset: number | null; merchantPhone?: string }>(`/api/payments/wallet?limit=50&offset=${offset}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setTransfers(data.transfers); setNextOffset(data.nextOffset);
      if (data.merchantPhone) setMerchantPhone(data.merchantPhone);
    } catch (err) {
      if (controller.signal.aborted) return;
      setTransfers([]); setNextOffset(null);
      setError(err instanceof Error ? err.message : 'تعذر تحميل العمليات.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [canView, offset, startRequest]);

  useEffect(() => {
    void loadTransfers();
  }, [loadTransfers]);

  useRealtimeRefresh(canView && !loading && !busy && !matchingSms, /^(payment:|wallet:|sale:|online:)/, () => {
    void loadTransfers();
  }, 60_000);

  const handleManualAction = async (transferId: string, action: 'CONFIRM' | 'REJECT') => {
    if (!canManage || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await serverApi('/api/payments/wallet', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transferId, action })
      });
      setNotice(action === 'CONFIRM' ? (ar ? 'تم تأكيد استلام التحويل بنجاح.' : 'Transfer confirmed.') : (ar ? 'تم رفض العملية.' : 'Transfer rejected.'));
      await loadTransfers();
      window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشلت العملية.');
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };

  const handleSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !smsInput.trim() || smsInput.trim().length > 2000 || inFlight.current) return;
    inFlight.current = true;
    setMatchingSms(true);
    setError('');
    setNotice('');
    try {
      const data = await serverApi<{ ok: boolean; matched: boolean; extracted?: { amount?: number | null } }>('/api/payments/wallet/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: smsInput.trim()
        })
      });
      if (data.matched) {
        setNotice(ar ? `تمت مطابقة وتأكيد التحويل. المبلغ: ${data.extracted?.amount || ''} ج.م` : `Transfer matched and confirmed. Amount: ${data.extracted?.amount || ''} EGP`);
      } else {
        setNotice(ar ? 'لا يوجد تحويل معلق مطابق. راجع المبلغ ومرجع العملية.' : 'No matching pending transfer. Check the amount and reference.');
      }
      if (data.matched) setSmsInput('');
      await loadTransfers();
      window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
    } catch (err) {
      setError(err instanceof Error ? err.message : (ar ? 'فشلت معالجة رسالة التحويل.' : 'Failed to process transfer message.'));
    } finally {
      setMatchingSms(false);
      inFlight.current = false;
    }
  };

  const pendingCount = transfers.filter(t => t.status === 'PENDING').length;

  return (
    <div className="page" dir={ar ? 'rtl' : 'ltr'}>
      <div className="page-title">
        <div>
          <h1>{ar ? 'مدفوعات فودافون كاش وإنستاباي' : 'Vodafone Cash & InstaPay Transfers'}</h1>
          <p>{ar ? `مطابقة وتأكيد التحويلات المستلمة على رقم الإدارة (${merchantPhone})` : `Verify and match incoming transfers to (${merchantPhone})`}</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => void loadTransfers()} disabled={!canView || loading || busy || matchingSms}>
            <RefreshCw size={16} />
            <span>{ar ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {notice && <div className="server-success" role="status"><CheckCircle size={16} /><span>{notice}</span></div>}

      {!canView && <p role="status">{ar ? 'لا تملك صلاحية عرض تحويلات المحافظ.' : 'You do not have access to wallet transfers.'}</p>}
      {canView && canManage && <section className="card" style={{ padding: 16, marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Smartphone size={18} color="#f4b620" />
          <span>{ar ? 'إدخال أو لصق رسالة التحويل للمطابقة الفورية' : 'Paste Incoming SMS for Instant Match'}</span>
        </h3>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 12px' }}>
          {ar
            ? `الصق رسالة التحويل المستلمة على ${merchantPhone}. تتطلب المطابقة مبلغاً ومرجعاً مطابقين لتحويل معلق.`
            : `Paste the transfer message received on ${merchantPhone}. Matching requires the amount and reference of a pending transfer.`}
        </p>
        <form onSubmit={handleSms} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            style={{ flex: '1 1 220px', minWidth: 0, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
            placeholder={ar ? 'مثال: تم استلام مبلغ 350.00 ج.م من رقم 01012345678 كود العملية 98214' : 'Paste SMS text here...'}
            value={smsInput}
            maxLength={2000}
            aria-label={ar ? 'نص رسالة التحويل' : 'Transfer message'}
            disabled={busy || matchingSms}
            onChange={e => setSmsInput(e.target.value)}
          />
          <button
            type="submit"
            className="primary"
            disabled={!smsInput.trim() || busy || matchingSms}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Send size={15} />
            <span>{matchingSms ? (ar ? 'جارٍ التحقق…' : 'Verifying…') : (ar ? 'مطابقة وتأكيد' : 'Match & Confirm')}</span>
          </button>
        </form>
      </section>}

      {/* Transfers Table */}
      {canView && <section className="card server-records">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>
            {ar ? 'سجل التحويلات والعمليات' : 'Transfer Logs'}
            {pendingCount > 0 && (
              <span style={{ marginInlineStart: 8, background: '#b91c1c', color: '#fff', padding: '2px 8px', borderRadius: 12, fontSize: 12 }}>
                {pendingCount} {ar ? 'بانتظار التأكيد' : 'Pending'}
              </span>
            )}
          </h3>
        </div>

        {loading ? (
          <p>{ar ? 'جارٍ تحميل السجلات…' : 'Loading transfers…'}</p>
        ) : transfers.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>{ar ? 'لا توجد تحويلات مسجلة حتى الآن.' : 'No transfers recorded yet.'}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{ar ? 'المحفظة / البنك' : 'Provider'}</th>
                  <th>{ar ? 'رقم المحول' : 'Sender Phone'}</th>
                  <th>{ar ? 'المبلغ' : 'Amount'}</th>
                  <th>{ar ? 'كود المرجع' : 'Reference'}</th>
                  <th>{ar ? 'الطلب / الفاتورة' : 'Order / Invoice'}</th>
                  <th>{ar ? 'الحالة' : 'Status'}</th>
                  <th>{ar ? 'التاريخ' : 'Date'}</th>
                  {canManage && <th>{ar ? 'الإجراء' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody>
                {transfers.map(t => (
                  <tr key={t.id}>
                    <td>
                      <b>{t.provider === 'VODAFONE_CASH' ? 'فودافون كاش' : t.provider === 'INSTAPAY' ? 'إنستاباي' : t.provider}</b>
                    </td>
                    <td>{t.sender_phone || '—'}</td>
                    <td><b style={{ color: 'var(--primary, #104b60)' }}>{Number(t.amount).toFixed(2)} {ar ? 'ج.م' : 'EGP'}</b></td>
                    <td><code>{t.reference_number || '—'}</code></td>
                    <td>
                      {t.online_order_number ? (
                        <span style={{ color: 'var(--accent, #1f647a)' }}>أونلاين: {t.online_order_number}</span>
                      ) : t.pos_sale_number ? (
                        <span>كاشير: {t.pos_sale_number}</span>
                      ) : '—'}
                    </td>
                    <td>
                      {t.status === 'CONFIRMED' ? (
                        <span style={{ color: 'var(--state-success-text, #2b8a3e)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 'bold' }}>
                          <CheckCircle size={14} />
                          <span>{ar ? 'مؤكد' : 'Confirmed'}</span>
                        </span>
                      ) : t.status === 'REJECTED' ? (
                        <span style={{ color: 'var(--state-error-text, #c92a2a)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <XCircle size={14} />
                          <span>{ar ? 'مرفوض' : 'Rejected'}</span>
                        </span>
                      ) : t.status === 'EXPIRED' ? (
                        <span>{ar ? 'منتهي' : 'Expired'}</span>
                      ) : (
                        <span style={{ color: 'var(--state-warning-text, #e67700)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 'bold' }}>
                          <AlertTriangle size={14} />
                          <span>{ar ? 'بانتظار التأكيد' : 'Pending'}</span>
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>{new Date(t.created_at).toLocaleString(ar ? 'ar-EG' : 'en-US')}</td>
                    {canManage && <td>
                      {t.status === 'PENDING' ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="primary"
                            style={{ padding: '3px 8px', fontSize: 12, backgroundColor: '#2b8a3e' }}
                            disabled={busy || matchingSms}
                            onClick={() => void handleManualAction(t.id, 'CONFIRM')}
                          >
                            {ar ? 'تأكيد' : 'Confirm'}
                          </button>
                          <button
                            style={{ padding: '3px 8px', fontSize: 12, color: 'var(--state-error-text, #c92a2a)', borderColor: 'var(--state-error-text, #c92a2a)' }}
                            disabled={busy || matchingSms}
                            onClick={() => void handleManualAction(t.id, 'REJECT')}
                          >
                            {ar ? 'رفض' : 'Reject'}
                          </button>
                        </div>
                      ) : (
                        <small style={{ color: 'var(--muted, #868e96)' }}>{t.verified_by_name || '—'}</small>
                      )}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="page-actions"><button disabled={loading || busy || matchingSms || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 50))}>{ar ? 'السابق' : 'Previous'}</button><span>{offset / 50 + 1}</span><button disabled={loading || busy || matchingSms || nextOffset === null} onClick={() => { if (nextOffset !== null) setOffset(nextOffset); }}>{ar ? 'التالي' : 'Next'}</button></div>
      </section>}
    </div>
  );
}
