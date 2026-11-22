'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Boxes, Clock3, PackagePlus, RefreshCw, ShoppingCart, Users } from 'lucide-react';
import { serverApi } from '@/lib/client-api';
import { useRealtimeRefresh } from '@/lib/client/use-realtime-refresh';
import { useRequestController } from '@/lib/client/use-request-controller';

type Data = {
  sales: { total: string; today: string };
  inventory: { value: string | null };
  daily: { day: string; total: string }[];
  branches: { id: string; name: string; total: string; invoices: string; today: string }[];
  lowStock: { id: string; sku: string; name: string; minStock: string; available: string }[];
  lowStockCount: number;
  canViewInventory: boolean;
};

function AnimatedNumber({
  value,
  isCurrency = false,
  lang = 'ar',
  duration = 1100,
}: {
  value: number;
  isCurrency?: boolean;
  lang: 'ar' | 'en';
  duration?: number;
}) {
  const [displayVal, setDisplayVal] = useState<number>(0);
  const prevValRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setDisplayVal(value);
      return;
    }

    const prefersReduced =
      (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches && !document.documentElement.classList.contains('motion-override')) ||
      document.documentElement.classList.contains('no-animations');

    if (prefersReduced) {
      setDisplayVal(value);
      prevValRef.current = value;
      return;
    }

    const startVal = prevValRef.current;
    const targetVal = Number.isFinite(value) ? value : 0;
    const diff = targetVal - startVal;

    if (Math.abs(diff) < 0.001) {
      setDisplayVal(targetVal);
      return;
    }

    let startTimestamp: number | null = null;
    let reqId: number;

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / duration, 1);
      // Easing curve: easeOutExpo for a dynamic fast start and smooth magnetic landing
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const current = startVal + diff * eased;

      setDisplayVal(current);

      if (progress < 1) {
        reqId = requestAnimationFrame(step);
      } else {
        setDisplayVal(targetVal);
        prevValRef.current = targetVal;
      }
    };

    reqId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(reqId);
    };
  }, [value, duration]);

  if (isCurrency) {
    return (
      <bdi className="tabular-num">
        {displayVal.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG', {
          style: 'currency',
          currency: 'EGP',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </bdi>
    );
  }

  return (
    <bdi className="tabular-num">
      {Math.round(displayVal).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-EG')}
    </bdi>
  );
}

export default function ServerDashboard({ lang, branchId, permissions, go }: { lang: 'ar' | 'en'; branchId?: string; permissions: string[]; go: (id: string) => void }) {
  const ar = lang === 'ar';
  const can = (...required: string[]) => permissions.includes('system.admin') || required.every(permission => permissions.includes(permission));
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [barsLoaded, setBarsLoaded] = useState(false);
  const startRequest = useRequestController();

  const load = useCallback(async (silent = false) => {
    const controller = startRequest();
    if (!silent) setLoading(true);
    setError('');
    try {
      const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
      const result = await serverApi<Data>(`/api/dashboard${query}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setData(result);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setData(null);
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل مؤشرات لوحة البداية.' : 'Could not load dashboard metrics.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [branchId, ar, startRequest]);

  useEffect(() => {
    setData(null);
    setBarsLoaded(false);
    void load();
  }, [load]);

  useRealtimeRefresh(true, /^(sale:|return:|shift:|inventory:|purchase:)/, () => {
    void load(true);
  }, 60_000);

  useEffect(() => {
    if (data) {
      const timer = setTimeout(() => setBarsLoaded(true), 60);
      return () => clearTimeout(timer);
    }
    setBarsLoaded(false);
  }, [data]);

  const number = (value: unknown) => Number(value || 0).toLocaleString(ar ? 'ar-EG' : 'en-EG');
  const maxSales = Math.max(1, ...((data?.branches || []).map(branch => Number(branch.total))));
  const shortcuts = [
    { id: 'pos-new', allowed: can('sales.create'), label: ar ? 'بيع جديد' : 'New sale', detail: ar ? 'فتح شاشة الكاشير' : 'Open the point of sale', icon: ShoppingCart },
    { id: 'stock-low', allowed: can('inventory.view'), label: ar ? 'الأصناف منخفضة المخزون' : 'Low stock', detail: ar ? 'مراجعة الكميات وحد الطلب' : 'Review availability and thresholds', icon: Boxes },
    { id: 'shift-open', allowed: can('cash.view', 'shifts.open'), label: ar ? 'فتح وردية' : 'Open shift', detail: ar ? 'بدء وردية الكاشير' : 'Start a cashier shift', icon: Clock3 },
    { id: 'product-add', allowed: can('products.view', 'products.create'), label: ar ? 'إضافة منتج' : 'Add product', detail: ar ? 'إنشاء صنف وتسعيره' : 'Create and price an item', icon: PackagePlus },
    { id: 'users', allowed: can('backend.users') && (can('users.view') || can('users.manage')), label: ar ? 'المستخدمون والصلاحيات' : 'Users and permissions', detail: ar ? 'عرض الحسابات وإدارة الصلاحيات حسب دورك' : 'Review accounts and manage access by role', icon: Users },
    { id: 'branch-sales-compare', allowed: can('reports.view'), label: ar ? 'تحليل مبيعات الفروع' : 'Branch sales analysis', detail: ar ? 'مقارنة نتائج الفروع' : 'Compare branch performance', icon: BarChart3 },
  ].filter(item => item.allowed);

  return <div className="page dashboard-page">
    <section className="hero dashboard-hero dashboard-cascade-item" style={{ '--cascade-index': 0 } as React.CSSProperties}>
      <div><span className="eyebrow">{ar ? 'ملخص التشغيل' : 'OPERATIONS OVERVIEW'}</span><h1>{ar ? 'متابعة المبيعات والمخزون' : 'Sales and inventory overview'}</h1><p>{ar ? 'نظرة سريعة على المبيعات والفروع والأصناف التي تحتاج متابعة.' : 'A clear view of sales, branch performance and stock that needs attention.'}</p></div>
      <div className="page-actions"><button type="button" disabled={loading} onClick={() => void load(false)}><RefreshCw size={16} className={loading ? 'spin' : ''}/>{ar ? 'تحديث' : 'Refresh'}</button>{can('sales.create') && <button type="button" className="primary" onClick={() => go('pos-new')}><ShoppingCart size={16}/>{ar ? 'بيع جديد' : 'New sale'}</button>}</div>
    </section>
    {error && <div role="alert" className="server-error dashboard-error dashboard-cascade-item"><span>{error}</span><button type="button" disabled={loading} onClick={() => void load(false)}>{ar ? 'إعادة المحاولة' : 'Try again'}</button></div>}
    {loading && !data && <p role="status" className="dashboard-loading dashboard-cascade-item">{ar ? 'جارٍ تحميل المؤشرات…' : 'Loading metrics…'}</p>}
    {data && <>
      <div className="kpi-grid dashboard-kpis">
        <button type="button" className="kpi dashboard-kpi dashboard-cascade-item" style={{ '--cascade-index': 1 } as React.CSSProperties} onClick={() => go('sales-today')} disabled={!can('sales.view')} aria-label={ar ? 'فتح فواتير اليوم' : 'Open today sales'} title={!can('sales.view') ? (ar ? 'تحتاج صلاحية عرض المبيعات' : 'Sales view access is required') : undefined}><div className="kpi-top"><span>{ar ? 'مبيعات اليوم' : 'Today sales'}</span><ShoppingCart size={18}/></div><strong><AnimatedNumber value={Number(data.sales.today || 0)} isCurrency lang={lang} /></strong><small>{ar ? 'اضغط لعرض فواتير اليوم' : 'Open today’s invoices'}</small></button>
        <button type="button" className="kpi dashboard-kpi dashboard-cascade-item" style={{ '--cascade-index': 2 } as React.CSSProperties} onClick={() => go('sales-invoices')} disabled={!can('sales.view')} aria-label={ar ? 'فتح فواتير المبيعات' : 'Open sales invoices'} title={!can('sales.view') ? (ar ? 'تحتاج صلاحية عرض المبيعات' : 'Sales view access is required') : undefined}><div className="kpi-top"><span>{ar ? 'إجمالي المبيعات' : 'All-time sales'}</span><BarChart3 size={18}/></div><strong><AnimatedNumber value={Number(data.sales.total || 0)} isCurrency lang={lang} /></strong><small>{ar ? 'اضغط لعرض فواتير المبيعات' : 'View sales invoices'}</small></button>
        <button type="button" className="kpi dashboard-kpi dashboard-cascade-item" style={{ '--cascade-index': 3 } as React.CSSProperties} onClick={() => go('inventory-valuation')} disabled={!data.canViewInventory} aria-label={ar ? 'فتح تقييم المخزون' : 'Open inventory valuation'} title={!data.canViewInventory ? (ar ? 'تحتاج صلاحية عرض المخزون' : 'Inventory view access is required') : undefined}><div className="kpi-top"><span>{ar ? 'قيمة المخزون' : 'Inventory value'}</span><Boxes size={18}/></div><strong>{data.canViewInventory ? <AnimatedNumber value={Number(data.inventory.value || 0)} isCurrency lang={lang} /> : '—'}</strong><small>{data.canViewInventory ? (ar ? 'اضغط لفتح تقييم المخزون' : 'Open inventory valuation') : (ar ? 'تتطلب صلاحية عرض المخزون' : 'Requires inventory view access')}</small></button>
        <button type="button" className={`kpi dashboard-kpi dashboard-cascade-item ${data.lowStockCount ? 'kpi-warning' : ''}`} style={{ '--cascade-index': 4 } as React.CSSProperties} onClick={() => go('stock-low')} disabled={!data.canViewInventory} aria-label={ar ? 'فتح الأصناف التي تحتاج متابعة' : 'Open items needing attention'} title={!data.canViewInventory ? (ar ? 'تحتاج صلاحية عرض المخزون' : 'Inventory view access is required') : undefined}><div className="kpi-top"><span>{ar ? 'أصناف تحتاج متابعة' : 'Items needing attention'}</span><AlertTriangle size={18}/></div><strong>{data.canViewInventory ? <AnimatedNumber value={Number(data.lowStockCount || 0)} lang={lang} /> : '—'}</strong><small>{data.canViewInventory ? (ar ? 'اضغط لعرض الأصناف منخفضة المخزون' : 'Open low-stock items') : (ar ? 'تتطلب صلاحية عرض المخزون' : 'Requires inventory view access')}</small></button>
      </div>

      {shortcuts.length > 0 && <section className="dashboard-shortcuts dashboard-cascade-item" style={{ '--cascade-index': 5 } as React.CSSProperties} aria-label={ar ? 'اختصارات سريعة' : 'Quick actions'}>
        <div className="dashboard-section-heading"><div><h2>{ar ? 'اختصارات سريعة' : 'Quick actions'}</h2><p>{ar ? 'الوصول المباشر للمهام اليومية.' : 'Jump straight to common tasks.'}</p></div></div>
        <div className="dashboard-shortcut-grid">{shortcuts.map((item, idx) => { const Icon = item.icon; return <button type="button" key={item.id} className="dashboard-shortcut dashboard-cascade-item" style={{ '--cascade-index': 6 + idx } as React.CSSProperties} onClick={() => go(item.id)}><span className="dashboard-shortcut-icon"><Icon size={19}/></span><span className="dashboard-shortcut-copy"><b>{item.label}</b><small>{item.detail}</small></span><span className="dashboard-shortcut-arrow" aria-hidden="true">›</span></button>; })}</div>
      </section>}

      <div className="dashboard-panels">
        <section className="card dashboard-panel dashboard-cascade-item" style={{ '--cascade-index': 12 } as React.CSSProperties}>
          <div className="dashboard-section-heading"><div><h2>{ar ? 'مبيعات آخر 7 أيام' : 'Sales · last 7 days'}</h2><p>{ar ? 'الإجمالي اليومي حسب توقيت القاهرة.' : 'Daily totals in Cairo time.'}</p></div>{can('reports.view') && <button type="button" onClick={() => go('report-daily')}>{ar ? 'التقرير' : 'Report'}</button>}</div>
          <div className="dashboard-daily-list">{data.daily.map(day => { const amount = Number(day.total); const max = Math.max(1, ...data.daily.map(item => Number(item.total))); const pct = Math.max(amount > 0 ? 3 : 0, amount / max * 100); return <div className="dashboard-daily-row" key={day.day}><span>{new Date(`${day.day}T12:00:00`).toLocaleDateString(ar ? 'ar-EG' : 'en-EG', { weekday: 'short', day: 'numeric', month: 'short' })}</span><div className="dashboard-bar-track"><i style={{ width: barsLoaded ? `${pct}%` : '0%' }}/></div><b><AnimatedNumber value={amount} isCurrency lang={lang} /></b></div>; })}</div>
        </section>
        <section className="card dashboard-panel dashboard-cascade-item" style={{ '--cascade-index': 13 } as React.CSSProperties}>
          <div className="dashboard-section-heading"><div><h2>{ar ? 'مبيعات الفروع' : 'Branch performance'}</h2><p>{ar ? 'مبيعات آخر 30 يومًا مع عدد الفواتير.' : 'Sales over the last 30 days and invoice count.'}</p></div>{can('reports.view') && <button type="button" onClick={() => go('branch-sales-compare')}>{ar ? 'مقارنة الفروع' : 'Compare branches'}</button>}</div>
          {data.branches.length ? <div className="dashboard-branch-list">{data.branches.map(branch => { const branchPct = Number(branch.total) > 0 ? Math.max(3, Number(branch.total) / maxSales * 100) : 0; return <div className="dashboard-branch" key={branch.id}><div className="dashboard-branch-meta"><b>{branch.name}</b><span><AnimatedNumber value={Number(branch.invoices || 0)} lang={lang} /> {ar ? 'فاتورة' : 'invoices'}</span></div><div className="dashboard-bar-track"><i style={{ width: barsLoaded ? `${branchPct}%` : '0%' }}/></div><div className="dashboard-branch-totals"><strong><AnimatedNumber value={Number(branch.total || 0)} isCurrency lang={lang} /></strong><small>{ar ? 'اليوم: ' : 'Today: '}<AnimatedNumber value={Number(branch.today || 0)} isCurrency lang={lang} /></small></div></div>; })}</div> : <p className="dashboard-empty">{ar ? 'لا توجد بيانات فروع متاحة.' : 'No branch data available.'}</p>}
        </section>
      </div>

      {data.canViewInventory && <section className="card dashboard-panel dashboard-stock-panel dashboard-cascade-item" style={{ '--cascade-index': 14 } as React.CSSProperties}>
        <div className="dashboard-section-heading"><div><h2>{ar ? 'مخزون يحتاج إجراء' : 'Stock needing attention'}</h2><p>{ar ? 'أصناف وصلت إلى الحد الأدنى المحدد أو انخفضت عنه.' : 'Items at or below their configured minimum stock.'}</p></div><button type="button" onClick={() => go('stock-low')}>{ar ? 'عرض كل الأصناف' : 'View all low stock'}</button></div>
        {data.lowStock.length ? <div className="table-wrap"><table><thead><tr><th>{ar ? 'الصنف' : 'Item'}</th><th>{ar ? 'الكود' : 'SKU'}</th><th>{ar ? 'المتاح' : 'Available'}</th><th>{ar ? 'الحد الأدنى' : 'Minimum'}</th><th>{ar ? 'الحالة' : 'Status'}</th></tr></thead><tbody>{data.lowStock.map(item => { const available = Number(item.available); const minimum = Number(item.minStock); const out = available <= 0; return <tr key={item.id}><td><b>{item.name}</b></td><td>{item.sku}</td><td>{number(available)}</td><td>{number(minimum)}</td><td><span className={`status ${out ? 'off' : 'warn'}`}>{out ? (ar ? 'نفد المخزون' : 'Out of stock') : (ar ? 'أقل من الحد' : 'Below minimum')}</span></td></tr>; })}</tbody></table></div> : <p className="dashboard-empty">{ar ? 'لا توجد أصناف منخفضة حسب الحدود المحددة.' : 'No items are below their configured minimums.'}</p>}
      </section>}
    </>}
  </div>;
}
