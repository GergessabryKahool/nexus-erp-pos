'use client';

import { useCallback, useEffect, useState } from 'react';
import { serverApi, withQuery } from '@/lib/client-api';
import { useRequestController } from '@/lib/client/use-request-controller';
import { defaultReportDates } from '@/lib/report-dates';
import { money } from '@/features/retail/utilities';

type StatementAccount = {
  id: string;
  code: string;
  name: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  periodBalance: number;
  closingBalance: number;
};

type AgingSummary = {
  openCount: number;
  bucket0_30: number;
  bucket31_60: number;
  bucket61_90: number;
  bucket90Plus: number;
  totalOutstanding: number;
};

type JournalLine = {
  id: string;
  entryNumber: string;
  entryDate: string;
  referenceType: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo: string | null;
};

type StatementsPayload = {
  from: string;
  to: string;
  trialBalance: {
    accounts: StatementAccount[];
    totals: {
      periodDebit: number;
      periodCredit: number;
      closingDebit: number;
      closingCredit: number;
      balanced: boolean;
    };
  };
  profitAndLoss: {
    revenue: StatementAccount[];
    expenses: StatementAccount[];
    totalRevenue: number;
    totalExpenses: number;
    netIncome: number;
  };
  balanceSheet: {
    assets: StatementAccount[];
    liabilities: StatementAccount[];
    equity: StatementAccount[];
    cumulativeEarnings: number;
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    liabilitiesAndEquityTotal: number;
    balanced: boolean;
  };
  aging: {
    receivables: AgingSummary;
    payables: AgingSummary;
  };
  journalLines: {
    rows: JournalLine[];
    limit: number;
    offset: number;
    hasMore: boolean;
  };
};

type TabId = 'trial' | 'pnl' | 'balance' | 'aging' | 'ledger';

export default function FinanceStatementsPanel({
  lang,
  branchId,
  initialTab = 'trial',
}: {
  lang: 'ar' | 'en';
  branchId?: string;
  initialTab?: TabId;
}) {
  const ar = lang === 'ar';
  const [from, setFrom] = useState(() => defaultReportDates().from);
  const [to, setTo] = useState(() => defaultReportDates().to);
  const [tab, setTab] = useState<TabId>(initialTab);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<StatementsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const startRequest = useRequestController();

  useEffect(() => {
    setOffset(0);
  }, [branchId, tab]);

  const load = useCallback(async () => {
    if (!from || !to || from > to) {
      setError(ar ? 'تاريخ البداية يجب أن يسبق تاريخ النهاية.' : 'Start date must precede end date.');
      setLoading(false);
      return;
    }
    const controller = startRequest();
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ from, to, limit: '25', offset: String(offset) });
      if (branchId) query.set('branchId', branchId);
      if (tab === 'ledger') query.set('includeLines', 'true');
      const res = await serverApi<StatementsPayload>(withQuery('/api/finance/statements', query), { signal: controller.signal });
      if (controller.signal.aborted) return;
      setData(res);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل القوائم المالية.' : 'Failed to load financial statements.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [from, to, branchId, offset, tab, ar, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  const tabButton = (id: TabId, arLabel: string, enLabel: string) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={tab === id ? 'primary' : ''}
      onClick={() => { setOffset(0); setTab(id); }}
    >
      {ar ? arLabel : enLabel}
    </button>
  );

  return (
    <section className="card server-records" aria-busy={loading}>
      <div className="page-title">
        <div>
          <h2>{ar ? 'القوائم المالية الرسمية وأعمار الديون' : 'Financial Statements & Aging'}</h2>
          <p>{ar ? 'ميزان المراجعة، الأرباح والخسائر، المركز المالي، أعمار الذمم ودفتر الأستاذ.' : 'Trial Balance, P&L, Balance Sheet, AR/AP Aging and General Ledger drilldown.'}</p>
        </div>
        <div className="page-actions">
          <label className="field">
            <span>{ar ? 'من' : 'From'}</span>
            <input type="date" value={from} max={to} onChange={e => { setOffset(0); setFrom(e.target.value); }} />
          </label>
          <label className="field">
            <span>{ar ? 'إلى' : 'To'}</span>
            <input type="date" value={to} min={from} onChange={e => { setOffset(0); setTo(e.target.value); }} />
          </label>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {ar ? 'تحديث' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="page-actions" role="tablist" aria-label={ar ? 'تبويبات القوائم المالية' : 'Financial statement tabs'}>
        {tabButton('trial', 'ميزان المراجعة', 'Trial Balance')}
        {tabButton('pnl', 'الأرباح والخسائر', 'Profit & Loss')}
        {tabButton('balance', 'المركز المالي', 'Balance Sheet')}
        {tabButton('aging', 'أعمار الديون (AR/AP)', 'AR / AP Aging')}
        {tabButton('ledger', 'تفاصيل القيود', 'General Ledger')}
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {loading && <p role="status">{ar ? 'جارٍ تحميل القوائم المالية…' : 'Loading financial statements…'}</p>}

      {!loading && data && tab === 'trial' && (
        <>
          <p role="status">
            {ar ? 'حالة توازن ميزان المراجعة: ' : 'Trial balance status: '}
            <strong>{data.trialBalance.totals.balanced ? (ar ? 'متوازن' : 'Balanced') : (ar ? 'غير متوازن' : 'Unbalanced')}</strong>
            {' · '}
            {ar ? 'مدين الفترة' : 'Period Debit'}: {money(data.trialBalance.totals.periodDebit)}
            {' · '}
            {ar ? 'دائن الفترة' : 'Period Credit'}: {money(data.trialBalance.totals.periodCredit)}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{ar ? 'الكود' : 'Code'}</th>
                  <th>{ar ? 'الحساب' : 'Account'}</th>
                  <th>{ar ? 'النوع' : 'Type'}</th>
                  <th>{ar ? 'مدين الفترة' : 'Period Dr'}</th>
                  <th>{ar ? 'دائن الفترة' : 'Period Cr'}</th>
                  <th>{ar ? 'مدين ختامي' : 'Closing Dr'}</th>
                  <th>{ar ? 'دائن ختامي' : 'Closing Cr'}</th>
                </tr>
              </thead>
              <tbody>
                {data.trialBalance.accounts.map(row => (
                  <tr key={row.id}>
                    <td>{row.code}</td>
                    <td>{row.name}</td>
                    <td>{row.accountType}</td>
                    <td>{money(row.periodDebit)}</td>
                    <td>{money(row.periodCredit)}</td>
                    <td>{money(row.closingDebit)}</td>
                    <td>{money(row.closingCredit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!loading && data && tab === 'pnl' && (
        <div className="table-wrap">
          <p role="status">
            {ar ? 'إجمالي الإيرادات' : 'Total Revenue'}: <strong>{money(data.profitAndLoss.totalRevenue)}</strong>
            {' · '}
            {ar ? 'إجمالي المصروفات' : 'Total Expenses'}: <strong>{money(data.profitAndLoss.totalExpenses)}</strong>
            {' · '}
            {ar ? 'صافي الربح / الخسارة' : 'Net Income'}: <strong>{money(data.profitAndLoss.netIncome)}</strong>
          </p>
          <table>
            <thead>
              <tr>
                <th>{ar ? 'القسم' : 'Section'}</th>
                <th>{ar ? 'الكود' : 'Code'}</th>
                <th>{ar ? 'الحساب' : 'Account'}</th>
                <th>{ar ? 'رصيد الفترة' : 'Period Net'}</th>
              </tr>
            </thead>
            <tbody>
              {[...data.profitAndLoss.revenue, ...data.profitAndLoss.expenses].map(row => (
                <tr key={row.id}>
                  <td>{row.accountType === 'REVENUE' ? (ar ? 'إيرادات' : 'Revenue') : (ar ? 'مصروفات' : 'Expense')}</td>
                  <td>{row.code}</td>
                  <td>{row.name}</td>
                  <td>{money(row.periodBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && data && tab === 'balance' && (
        <div className="table-wrap">
          <p role="status">
            {ar ? 'إجمالي الأصول' : 'Total Assets'}: <strong>{money(data.balanceSheet.totalAssets)}</strong>
            {' · '}
            {ar ? 'الالتزامات' : 'Liabilities'}: <strong>{money(data.balanceSheet.totalLiabilities)}</strong>
            {' · '}
            {ar ? 'حقوق الملكية والأرباح المرحلة' : 'Equity + Earnings'}: <strong>{money(data.balanceSheet.totalEquity)}</strong>
            {' · '}
            {ar ? 'متوازن' : 'Balanced'}: <strong>{data.balanceSheet.balanced ? (ar ? 'نعم' : 'Yes') : (ar ? 'لا' : 'No')}</strong>
          </p>
          <table>
            <thead>
              <tr>
                <th>{ar ? 'القسم' : 'Section'}</th>
                <th>{ar ? 'الكود' : 'Code'}</th>
                <th>{ar ? 'الحساب' : 'Account'}</th>
                <th>{ar ? 'الرصيد الختامي' : 'Closing Balance'}</th>
              </tr>
            </thead>
            <tbody>
              {(data.balanceSheet.assets || []).map(row => (
                <tr key={row.id}>
                  <td>{ar ? 'الأصول' : 'Assets'}</td>
                  <td>{row.code}</td>
                  <td>{row.name}</td>
                  <td>{money(row.closingBalance)}</td>
                </tr>
              ))}
              {(data.balanceSheet.liabilities || []).map(row => (
                <tr key={row.id}>
                  <td>{ar ? 'الالتزامات' : 'Liabilities'}</td>
                  <td>{row.code}</td>
                  <td>{row.name}</td>
                  <td>{money(row.closingBalance)}</td>
                </tr>
              ))}
              {(data.balanceSheet.equity || []).map(row => (
                <tr key={row.id}>
                  <td>{ar ? 'حقوق الملكية' : 'Equity'}</td>
                  <td>{row.code}</td>
                  <td>{row.name}</td>
                  <td>{money(row.closingBalance)}</td>
                </tr>
              ))}
              <tr>
                <td>{ar ? 'حقوق الملكية' : 'Equity'}</td>
                <td>—</td>
                <td>{ar ? 'الأرباح / الخسائر المرحلة' : 'Retained / Cumulative Earnings'}</td>
                <td>{money(data.balanceSheet.cumulativeEarnings || 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {!loading && data && tab === 'aging' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{ar ? 'النوع' : 'Ledger'}</th>
                <th>{ar ? 'فواتير مفتوحة' : 'Open Invoices'}</th>
                <th>0–30</th>
                <th>31–60</th>
                <th>61–90</th>
                <th>90+</th>
                <th>{ar ? 'إجمالي المستحق' : 'Total Outstanding'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{ar ? 'العملاء (مدينون AR)' : 'Receivables (AR)'}</td>
                <td>{data.aging.receivables.openCount}</td>
                <td>{money(data.aging.receivables.bucket0_30)}</td>
                <td>{money(data.aging.receivables.bucket31_60)}</td>
                <td>{money(data.aging.receivables.bucket61_90)}</td>
                <td>{money(data.aging.receivables.bucket90Plus)}</td>
                <td>{money(data.aging.receivables.totalOutstanding)}</td>
              </tr>
              <tr>
                <td>{ar ? 'الموردون (دائنون AP)' : 'Payables (AP)'}</td>
                <td>{data.aging.payables.openCount}</td>
                <td>{money(data.aging.payables.bucket0_30)}</td>
                <td>{money(data.aging.payables.bucket31_60)}</td>
                <td>{money(data.aging.payables.bucket61_90)}</td>
                <td>{money(data.aging.payables.bucket90Plus)}</td>
                <td>{money(data.aging.payables.totalOutstanding)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {!loading && data && tab === 'ledger' && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{ar ? 'القيد' : 'Entry'}</th>
                  <th>{ar ? 'التاريخ' : 'Date'}</th>
                  <th>{ar ? 'الحساب' : 'Account'}</th>
                  <th>{ar ? 'المرجع' : 'Ref'}</th>
                  <th>{ar ? 'مدين' : 'Debit'}</th>
                  <th>{ar ? 'دائن' : 'Credit'}</th>
                  <th>{ar ? 'البيان' : 'Memo'}</th>
                </tr>
              </thead>
              <tbody>
                {data.journalLines.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      {ar ? 'لا توجد قيود مرحلة خلال الفترة المحددة.' : 'No posted journal lines for the selected period.'}
                    </td>
                  </tr>
                ) : data.journalLines.rows.map(line => (
                  <tr key={line.id}>
                    <td>{line.entryNumber}</td>
                    <td>{line.entryDate}</td>
                    <td>{line.accountCode} · {line.accountName}</td>
                    <td>{line.referenceType}</td>
                    <td>{money(line.debit)}</td>
                    <td>{money(line.credit)}</td>
                    <td>{line.memo || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="page-actions">
            <button type="button" disabled={loading || offset === 0} onClick={() => setOffset(v => Math.max(0, v - 25))}>
              {ar ? 'السابق' : 'Previous'}
            </button>
            <button type="button" disabled={loading || !data.journalLines.hasMore} onClick={() => setOffset(v => v + 25)}>
              {ar ? 'التالي' : 'Next'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
