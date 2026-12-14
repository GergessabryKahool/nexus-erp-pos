'use client';

import { useEffect, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { serverApi } from '@/lib/client-api';
import type { ShiftClosureReport } from '@/lib/shift-report';

export default function ShiftReport({ shiftId, lang, autoPrint, onClose }: {
  shiftId: string; lang: 'ar' | 'en'; autoPrint: boolean; onClose: () => void;
}) {
  const ar = lang === 'ar';
  const t = (a: string, e: string) => ar ? a : e;
  const [report, setReport] = useState<ShiftClosureReport | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const printed = useRef('');
  const host = useRef<HTMLElement>(null);
  useEffect(() => {
    let alive = true;
    setReport(null); setError('');
    serverApi<ShiftClosureReport>(`/api/shifts/${shiftId}/report`)
      .then(data => { if (alive) { setReport(data); host.current?.scrollIntoView({ block: 'start' }); } })
      .catch(cause => { if (alive) setError(cause.message); });
    return () => { alive = false; };
  }, [shiftId, retry]);
  useEffect(() => {
    if (!report || !autoPrint || printed.current === report.id) return;
    const frame = requestAnimationFrame(() => { printed.current = report.id; window.print(); });
    return () => cancelAnimationFrame(frame);
  }, [report, autoPrint]);
  const money = (value: number) => Number(value).toLocaleString(ar ? 'ar-EG' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const date = (value: string) => new Date(value).toLocaleString(ar ? 'ar-EG' : 'en-GB');
  const paymentLabels: Record<string, string> = { CASH: t('نقدي', 'Cash'), CARD: t('بطاقة', 'Card'), BANK: t('تحويل بنكي', 'Bank'), WALLET: t('محفظة', 'Wallet'), CREDIT: t('آجل', 'Credit'), GIFT: t('بطاقة هدية', 'Gift card'), COURIER: t('عهدة مندوب', 'Courier') };
  const movementLabels: Record<string, string> = { SALE: t('مبيعات نقدية', 'Cash sales'), REFUND: t('مرتجعات نقدية', 'Cash refunds'), DEPOSIT: t('مقبوضات وإيداعات', 'Receipts / deposits'), WITHDRAWAL: t('مدفوعات ومسحوبات', 'Payments / withdrawals') };
  return <section ref={host} className="card invoice-print-host shift-report-preview" aria-label={t('تقرير إقفال الوردية', 'Shift closing report')}>
    <div className="no-print"><h2>{t('تقرير إقفال الوردية', 'Shift closing report')}</h2><button disabled={!report} onClick={() => window.print()}><Printer size={16}/>{t('طباعة / حفظ PDF', 'Print / save PDF')}</button><button onClick={onClose}><X size={16}/>{t('إخفاء التقرير', 'Hide report')}</button></div>
    {error && <div className="no-print server-error" role="alert">{error}<button onClick={() => setRetry(v => v + 1)}>{t('إعادة تحميل التقرير', 'Reload report')}</button></div>}
    {!report && !error && <p role="status">{t('جارٍ تحميل التقرير المحفوظ…', 'Loading saved report…')}</p>}
    {report && <article className="invoice-print" dir={ar ? 'rtl' : 'ltr'}>
      <header><h1>{report.company}</h1><b>{t('تقرير إقفال وردية', 'Shift closing report')}</b><small>{t('تقرير تسوية نقدية داخلي', 'Internal cash reconciliation')}</small></header>
      <div className="invoice-meta">{[
        [t('رقم الوردية', 'Shift'), report.id], [t('الموظف', 'Cashier'), report.cashierName],
        [t('أقفلها', 'Closed by'), report.closedByName], [t('الفرع', 'Branch'), report.branchName],
        [t('الخزينة', 'Register'), report.registerName], [t('بداية الوردية', 'Opened'), date(report.openedAt)],
        [t('نهاية الوردية', 'Closed'), date(report.closedAt)]
      ].map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>
      <h3>{t('مطابقة النقدية', 'Cash reconciliation')}</h3>
      <div className="invoice-totals">{[
        [t('رصيد الافتتاح', 'Opening cash'), report.openingCash],
        [t('المتوقع عند الإقفال', 'Expected at close'), report.expectedCash],
        [t('المعدود فعليًا', 'Counted cash'), report.actualCash],
        [t('الفرق (+ زيادة / − عجز)', 'Variance (+ over / − short)'), report.variance]
      ].map(([label, value]) => <div key={String(label)}><span>{label}</span><b>{money(Number(value))} {t('ج.م', 'EGP')}</b></div>)}</div>
      <h3>{t('فواتير البيع خلال الوردية', 'Sales invoices in this shift')}</h3>
      <div className="invoice-totals"><div><span>{t('عدد الفواتير', 'Invoice count')}</span><b>{report.sales.count}</b></div>{[
        [t('قبل الخصم والضريبة', 'Subtotal'), report.sales.subtotal], [t('الخصومات', 'Discounts'), report.sales.discount],
        [t('الضريبة', 'Tax'), report.sales.tax], [t('الإكراميات', 'Tips'), report.sales.tips],
        [t('إجمالي الفواتير قبل المرتجعات', 'Invoice total before returns'), report.sales.total]
      ].map(([label, value]) => <div key={String(label)}><span>{label}</span><b>{money(Number(value))} {t('ج.م', 'EGP')}</b></div>)}</div>
      <h3>{t('طرق دفع فواتير البيع', 'Sales payment methods')}</h3>
      <table><thead><tr><th>{t('الطريقة', 'Method')}</th><th>{t('الفواتير', 'Invoices')}</th><th>{t('القيمة', 'Amount')}</th></tr></thead><tbody>{report.payments.map(row => <tr key={row.method}><td>{paymentLabels[row.method] || row.method}</td><td>{row.count}</td><td>{money(row.amount)}</td></tr>)}</tbody></table>
      <p>{t('قيم الدفع قبل المرتجعات. الفاتورة المختلطة تُحسب في كل طريقة دفع استخدمتها.', 'Payments are before returns. Split invoices count under each payment method used.')}</p>
      <h3>{t('حركة النقدية بالدرج', 'Drawer cash movements')}</h3>
      <table><thead><tr><th>{t('الحركة', 'Movement')}</th><th>{t('العدد', 'Count')}</th><th>{t('الأثر النقدي', 'Cash effect')}</th></tr></thead><tbody>{report.movements.map((row, index) => <tr key={index}><td>{movementLabels[row.type] || row.type}</td><td>{row.count}</td><td>{money(row.amount)}</td></tr>)}</tbody></table>
      <p>{t('رصيد الافتتاح + صافي حركات الدرج = النقدية المتوقعة. عدّ الإقفال ليس إيرادًا جديدًا.', 'Opening cash + net drawer movements = expected cash. The closing count is not new revenue.')}</p>
      {report.notes && <p>{t('ملاحظات الإقفال: ', 'Closing notes: ')}{report.notes}</p>}
      <footer>{t('توقيع الموظف: ______________  توقيع المستلم: ______________', 'Cashier: ______________  Received by: ______________')}</footer>
    </article>}
  </section>;
}
