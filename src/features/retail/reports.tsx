'use client';

import { useEffect, useState } from "react";
import { defaultReportDates } from "@/lib/report-dates";
import { reportAmountKey, reportCsv } from '@/lib/report-rows';
import { Download, Printer, Undo2 } from "lucide-react";
import type { Lang, ReportBranch, ReportRow } from '@/features/retail/models';
import { flat } from '@/features/retail/navigation';
import { money, downloadText } from '@/features/retail/utilities';

const channelFilterReports = new Set([
    'report-daily',
    'report-branch-sales',
    'report-products',
    'report-margin',
    'report-payment-methods',
]);

export function ReportsPage({ lang, reportId, branches }: {
    lang: Lang;
    reportId: string;
    branches: ReportBranch[];
}) {
    const node = flat.find(x => x.id === reportId)?.node;
    const ar = lang === 'ar';
    const title = ar ? (node?.ar || 'التقرير') : (node?.en || 'Report');
    const [q, setQ] = useState('');
    const [from, setFrom] = useState(() => defaultReportDates().from);
    const [to, setTo] = useState(() => defaultReportDates().to);
    const [branchId, setBranchId] = useState('');
    const [channel, setChannel] = useState<'ALL' | 'POS' | 'ONLINE'>('ALL');
    const [offset, setOffset] = useState(0);
    const [rows, setRows] = useState<ReportRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [rowLimit, setRowLimit] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const datesValid = Boolean(from && to && from <= to);
    const supportsChannel = channelFilterReports.has(reportId);

    useEffect(() => {
        setOffset(0);
    }, [reportId, from, to, branchId, channel]);

    useEffect(() => {
        const controller = new AbortController();
        setRows([]);
        setHasMore(false);
        if (!datesValid) {
            setLoading(false);
            setError(ar ? 'حدد تاريخ البداية والنهاية، ويجب ألا تسبق النهاية البداية.' : 'Choose a start and end date. The end date must be on or after the start date.');
            return () => controller.abort();
        }
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ reportId, from, to, offset: String(offset) });
        if (branchId) params.set('branchId', branchId);
        if (supportsChannel) params.set('channel', channel);
        void fetch(`/api/reports/operations?${params}`, { credentials: 'include', cache: 'no-store', signal: controller.signal })
            .then(async (response) => {
                const payload = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(payload.error || 'تعذر تحميل التقرير.');
                if (!Array.isArray(payload.rows)) throw new Error(ar ? 'استجابة التقرير غير صالحة.' : 'The report response was invalid.');
                if (!controller.signal.aborted) {
                    setRows(payload.rows);
                    setRowLimit(Number(payload.limit) || 0);
                    setHasMore(payload.hasMore === true || payload.truncated === true);
                }
            })
            .catch(cause => {
                if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل التقرير.');
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [reportId, from, to, branchId, channel, supportsChannel, offset, lang, datesValid, revision, ar]);

    const filtered = rows.filter(row => Object.values(row).some(value => String(value ?? '').toLowerCase().includes(q.trim().toLowerCase())));
    const amountKey = reportAmountKey(reportId, filtered[0]);
    const isReturnsReport = reportId === 'report-returns' || reportId === 'report-online-returns' || reportId.startsWith('sales-return') || reportId === 'pos-returns';
    const total = amountKey ? filtered.reduce((sum, row) => {
        if (isReturnsReport && row.status && row.status !== 'COMPLETED') return sum;
        if (reportId === 'report-cash' && row.type === 'CLOSING') return sum;
        return sum + Number(row[amountKey] || 0);
    }, 0) : 0;
    const columns = Object.keys(rows[0] || {});
    const labels: Record<string, [string, string]> = {
        unit: ['وحدة البيع', 'Sales unit'], name: ['الاسم', 'Name'], count: ['عدد العمليات', 'Count'], total: ['الإجمالي', 'Total'], discounts: ['الخصومات', 'Discounts'], tax: ['الضريبة', 'Tax'], tips: ['الإكراميات', 'Tips'], code: ['الكود', 'Code'], quantity: ['الكمية', 'Quantity'], sales: ['المبيعات', 'Sales'], gross_profit: ['الربح قبل المرتجعات', 'Profit before returns'], returnedProfit: ['أثر المرتجعات', 'Return impact'], netProfit: ['صافي الربح التقديري', 'Estimated net profit'], platform: ['المنصة', 'Platform'], order_reference: ['رقم الطلب الخارجي', 'External order'], branch: ['الفرع', 'Branch'], status: ['الحالة', 'Status'], completedAt: ['تاريخ البيع', 'Completed at'], createdAt: ['التاريخ', 'Date'], method: ['طريقة الدفع/الرد', 'Method'], register: ['الخزينة', 'Register'], cashier: ['الكاشير', 'Cashier'], type: ['الحركة', 'Movement'], amount: ['القيمة', 'Amount'], notes: ['ملاحظات', 'Notes'], reference: ['المرجع', 'Reference'], openingCash: ['رصيد الافتتاح', 'Opening cash'], expectedCash: ['الرصيد المتوقع', 'Expected cash'], actualCash: ['الرصيد الفعلي', 'Actual cash'], variance: ['الفرق', 'Variance'], openedAt: ['بداية الوردية', 'Opened at'], closedAt: ['نهاية الوردية', 'Closed at'], cashierName: ['الكاشير', 'Cashier'], sale: ['رقم الفاتورة', 'Sale'], refund_method: ['طريقة الرد', 'Refund method'],
    };
    const label = (key: string) => labels[key]?.[ar ? 0 : 1] || key;
    const display = (key: string, value: unknown) => value === null || value === undefined ? '—' :
        (typeof value === 'number' || ['count', 'quantity', 'total', 'amount', 'sales', 'gross_profit', 'netProfit', 'returnedProfit', 'variance', 'openingCash', 'expectedCash', 'actualCash', 'discounts', 'tax', 'tips'].includes(key))
            ? (['count', 'quantity'].includes(key) ? new Intl.NumberFormat(ar ? 'ar-EG' : 'en-US', { maximumFractionDigits: 3 }).format(Number(value)) : money(Number(value)))
            : String(value);
    const exportCSV = () => downloadText(`report-${reportId}.csv`, reportCsv(columns, filtered, label), 'text/csv;charset=utf-8');
    const description = reportId.startsWith('report-online')
        ? (ar ? 'يعرض الطلبات التي تم تسجيل مصدرها كمتجر إلكتروني أو منصة أونلاين.' : 'Online sales recorded with an online channel and platform.')
        : (ar ? 'بيانات مباشرة من قاعدة البيانات، مع نطاق فرع وفترة وتصدير.' : 'Live database records with branch/date filters and export.');
    const pageNumber = rowLimit > 0 ? Math.floor(offset / rowLimit) + 1 : 1;

    return <div className="page reports-page"><div className="page-title"><div><div className="trail">{ar ? 'مركز التقارير' : 'Reports Center'}</div><h1>{title}</h1><p>{description}</p></div><div className="page-actions"><button onClick={exportCSV} disabled={loading || Boolean(error) || !filtered.length}><Download size={16}/>{ar ? 'تصدير CSV' : 'Export CSV'}</button><button className="primary" disabled={loading || Boolean(error) || !filtered.length} onClick={() => window.print()}><Printer size={16}/>{ar ? 'طباعة' : 'Print'}</button>{(reportId === 'report-returns' || reportId === 'report-online-returns') && <button onClick={() => window.dispatchEvent(new CustomEvent('gerges-go', { detail: 'pos-returns' }))}><Undo2 size={16}/>{ar ? 'تسجيل مرتجع' : 'Create return'}</button>}</div></div>
        <div className="report-filters card">
            <label>{ar ? 'من' : 'From'}<input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)}/></label>
            <label>{ar ? 'إلى' : 'To'}<input type="date" value={to} min={from} onChange={e => setTo(e.target.value)}/></label>
            <label>{ar ? 'الفرع' : 'Branch'}<select value={branchId} onChange={e => setBranchId(e.target.value)}><option value="">{ar ? 'كل الفروع' : 'All branches'}</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
            {supportsChannel && <label>{ar ? 'القناة' : 'Channel'}<select value={channel} onChange={e => setChannel(e.target.value as 'ALL' | 'POS' | 'ONLINE')}><option value="ALL">{ar ? 'الكل (POS + أونلاين)' : 'All channels'}</option><option value="POS">{ar ? 'نقاط البيع (POS)' : 'POS only'}</option><option value="ONLINE">{ar ? 'أونلاين' : 'Online only'}</option></select></label>}
            <label>{ar ? 'بحث' : 'Search'}<input value={q} onChange={e => setQ(e.target.value)} placeholder={ar ? 'بحث داخل نتائج التقرير' : 'Search report rows'}/></label>
        </div>
        <div className="report-kpis" aria-busy={loading}><div className="card"><span>{ar ? 'صافي القيمة المعروضة' : 'Displayed total'}</span><strong>{loading || error || !amountKey ? '—' : `${money(total)} ${ar ? 'ج.م' : 'EGP'}`}</strong></div><div className="card"><span>{ar ? 'عدد السجلات' : 'Records'}</span><strong>{loading || error ? '—' : filtered.length}</strong></div><div className="card"><span>{ar ? 'الفترة' : 'Period'}</span><strong>{from} — {to}</strong></div></div>
        {error && <div className="server-error" role="alert">{error}{datesValid && <button type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}>{ar ? 'إعادة المحاولة' : 'Try again'}</button>}</div>}
        {!loading && !error && hasMore && <p className="server-warning" role="status">{ar ? `توجد نتائج إضافية بعد أول ${rowLimit} سجلًا في هذه الصفحة. استخدم أزرار التنقل لعرض الصفحة التالية.` : `More than ${rowLimit} records match. Use Next / Previous below to page through all results.`}</p>}
        <div className="card table-card"><div className="card-head"><h3>{ar ? 'تفاصيل التقرير' : 'Report Details'}</h3><span role="status">{loading ? (ar ? 'جارٍ التحميل…' : 'Loading…') : error ? (ar ? 'تعذر عرض البيانات' : 'Data unavailable') : `${filtered.length} ${ar ? 'سجل' : 'rows'}`}</span></div>
            {loading ? <div className="empty-state" role="status">{ar ? 'جارٍ تحميل بيانات قاعدة البيانات…' : 'Loading database report…'}</div>
                : error ? <div className="empty-state">{ar ? 'لم يتم تحميل نتائج التقرير. راجع الرسالة أعلاه وأعد المحاولة.' : 'Report results were not loaded. Review the message above and try again.'}</div> : !filtered.length ? <div className="empty-state"><p>{q.trim() ? (ar ? 'لا توجد نتائج تطابق البحث داخل هذا التقرير.' : 'No report rows match your search.') : (ar ? 'لا توجد سجلات للفرع والفترة المحددين.' : 'No records for the selected branch and period.')}</p>{q.trim() && <button type="button" onClick={() => setQ('')}>{ar ? 'مسح البحث' : 'Clear search'}</button>}</div>
                    : <><div className="table-wrap"><table><thead><tr>{columns.map(key => <th key={key}>{label(key)}</th>)}</tr></thead><tbody>{filtered.map((row, index) => <tr key={JSON.stringify([row.id || row.code || row.name || index, row.unit ?? null, index])}>{columns.map(key => <td key={key}>{display(key, row[key])}</td>)}</tr>)}</tbody></table></div>{(offset > 0 || hasMore) && rowLimit > 0 && <nav className="page-actions" aria-label={ar ? 'صفحات التقرير' : 'Report pages'}><button type="button" disabled={loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - rowLimit))}>{ar ? 'السابق' : 'Previous'}</button><span>{ar ? 'صفحة' : 'Page'} {pageNumber}</span><button type="button" disabled={loading || !hasMore} onClick={() => setOffset(value => value + rowLimit)}>{ar ? 'التالي' : 'Next'}</button></nav>}</>}
        </div></div>;
}
