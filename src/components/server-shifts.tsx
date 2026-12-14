'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Printer, RefreshCw, Wallet } from 'lucide-react';
import { serverApi } from '@/lib/client-api';
import { subscribeSharedRealtime } from '@/lib/client/use-realtime-refresh';
import { useRequestController } from '@/lib/client/use-request-controller';
import { requestId } from '@/lib/client-request-id';
import ShiftReport from '@/components/shift-closure-report';

type Bootstrap = {
  actor: { id: string; permissions: string[] };
  branches: Array<{ id: string; name: string }>;
  selectedBranchId?: string | null;
};
type Register = { id: string; branchId: string; name: string };
type Shift = {
  id: string; cashRegisterId: string; registerName: string; branchId: string; branchName: string;
  userId: string; cashierName: string; status: 'OPEN' | 'CLOSED'; openingCash: number | string;
  expectedCash: number | string; actualCash: number | string | null; variance: number | string | null;
  openedAt: string; closedAt: string | null; hasReport: boolean;
};
type Workspace = { registers: Register[]; shifts: Shift[] };

export default function ShiftWorkspace({ lang, serverBootstrap }: { lang: 'ar' | 'en'; serverBootstrap?: Bootstrap | null }) {
  const ar = lang === 'ar', t = (a: string, e: string) => ar ? a : e;
  const can = (p: string) => Boolean(serverBootstrap?.actor.permissions.some(value => value === p || value === 'system.admin'));
  const [data, setData] = useState<Workspace>({ registers: [], shifts: [] });
  const [branchId, setBranchId] = useState(serverBootstrap?.selectedBranchId || serverBootstrap?.branches[0]?.id || '');
  const [registerId, setRegisterId] = useState('');
  const [selectedShift, setSelectedShift] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [actualCash, setActualCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [movementType, setMovementType] = useState('DEPOSIT');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [autoPrint, setAutoPrint] = useState(true);
  const [report, setReport] = useState<{ id: string; autoPrint: boolean } | null>(null);
  const submitting = useRef(false);
  const branchTouched = useRef(false);
  const requestRef = useRef<{ payload: string; key: string } | null>(null);
  const startRequest = useRequestController();

  useEffect(() => {
    if (!branchTouched.current && serverBootstrap?.selectedBranchId) {
      setBranchId(serverBootstrap.selectedBranchId);
    }
  }, [serverBootstrap?.selectedBranchId]);

  const load = useCallback(async () => {
    const controller = startRequest();
    const workspace = await serverApi<Workspace>('/api/shifts', { signal: controller.signal });
    if (controller.signal.aborted) return;
    setData(workspace);
    if (!branchTouched.current && workspace.registers.length) {
      setBranchId(current => {
        if (current && workspace.registers.some(r => r.branchId === current)) return current;
        return workspace.registers[0]?.branchId || current;
      });
    }
  }, [startRequest]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void load()
      .catch(cause => { if (alive && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : t('تعذر تحميل الورديات.', 'Failed to load shifts.')); })
      .finally(() => { if (alive) setLoading(false); });

    const refresh = () => {
      if (!document.hidden) void load().catch(() => {});
    };
    window.addEventListener('gerges-bootstrap-refresh', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const unsubscribe = subscribeSharedRealtime(type => {
      if (/^(shift:|cash:|sale:)/.test(type)) {
        void load().catch(() => {});
      }
    });
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener('gerges-bootstrap-refresh', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [serverBootstrap?.actor.id, load]);

  const openShifts = data.shifts.filter(s => s.status === 'OPEN');
  const ownShifts = openShifts.filter(s => s.userId === serverBootstrap?.actor.id);
  const open = ownShifts.find(s => s.id === selectedShift) || ownShifts[0] || null;
  const branchRegisters = data.registers.filter(r => r.branchId === branchId);
  const availableRegisters = branchRegisters.filter(r => !openShifts.some(s => s.cashRegisterId === r.id));
  const chosenRegister = availableRegisters.find(r => r.id === registerId)?.id || availableRegisters[0]?.id || '';
  const history = data.shifts.filter(s => s.status === 'CLOSED');
  const money = (value: unknown) => Number(value || 0).toLocaleString(ar ? 'ar-EG' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const date = (value: string) => new Date(value).toLocaleString(ar ? 'ar-EG' : 'en-GB');

  useEffect(() => {
    setConfirmClose(false);
  }, [open?.id, open?.expectedCash]);

  const submit = async (body: Record<string, unknown>, success: string) => {
    if (submitting.current) return null;
    submitting.current = true; setBusy(true); setError(''); setMessage('');
    const payload = JSON.stringify(body);
    if (requestRef.current?.payload !== payload) requestRef.current = { payload, key: requestId() };
    try {
      const saved = await serverApi<{ id: string; reportId?: string }>('/api/shifts', {
        method: 'POST',
        body: JSON.stringify({ ...body, requestKey: requestRef.current.key }),
      });
      requestRef.current = null;
      setMessage(success);
      window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
      try { await load(); } catch {
        setError(t('تم الحفظ، لكن تعذر تحديث القائمة. اضغط تحديث.', 'Saved, but the list could not refresh. Click Refresh.'));
      }
      return saved;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('تعذر الحفظ.', 'Save failed.'));
      return null;
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (!chosenRegister || !openingCash.trim()) return;
    await submit(
      { action: 'open', branchId, cashRegisterId: chosenRegister, openingCash: Number(openingCash) },
      t('تم فتح ورديتك. ستظهر لباقي المستخدمين تلقائيًا.', 'Shift opened. Other users will see it automatically.'),
    );
  };

  const move = async (event: FormEvent) => {
    event.preventDefault();
    if (!open || !amount.trim()) return;
    if (await submit(
      { action: 'cash', shiftId: open.id, movementType, amount: Number(amount), notes },
      t('تم تسجيل حركة النقدية.', 'Cash movement saved.'),
    )) {
      setAmount('');
      setNotes('');
    }
  };

  const handleCloseSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!open || !actualCash.trim() || submitting.current) return;
    if (!window.confirm(t(
      `هل تريد تأكيد إقفال الوردية بمبلغ ${money(Number(actualCash || 0))} ج.م وحفظ التقرير النهائي؟`,
      `Close this shift with counted cash ${money(Number(actualCash || 0))} and save the final report?`,
    ))) {
      return;
    }
    void confirmCloseNow();
  };

  const confirmCloseNow = async () => {
    if (!open || !actualCash.trim() || submitting.current) return;
    setConfirmClose(false);
    const saved = await submit(
      {
        action: 'close',
        shiftId: open.id,
        actualCash: Number(actualCash),
        expectedCash: Number(open.expectedCash),
        notes: closingNotes,
      },
      t('تم إقفال الوردية وحفظ تقريرها. يمكن إعادة طباعته من السجل.', 'Shift closed. Its saved report can be reprinted from history.'),
    );
    if (saved) {
      setActualCash('');
      setClosingNotes('');
      setReport({ id: saved.reportId || saved.id, autoPrint });
    }
  };

  const branchMismatch = Boolean(open && serverBootstrap?.selectedBranchId && open.branchId !== serverBootstrap.selectedBranchId);

  const cashMovementForm = can('cash.move') && (
    <form className="card" onSubmit={move}>
      <div className="card-head"><h3>{t('إيداع أو سحب نقدي', 'Cash deposit or withdrawal')}</h3></div>
      <div className="form-grid">
        <label className="field">
          <span>{t('نوع الحركة', 'Movement')}</span>
          <select disabled={!open || busy} value={movementType} onChange={e => setMovementType(e.target.value)}>
            <option value="DEPOSIT">{t('إيداع', 'Deposit')}</option>
            <option value="WITHDRAWAL">{t('سحب', 'Withdrawal')}</option>
          </select>
        </label>
        <label className="field">
          <span>{t('المبلغ', 'Amount')}</span>
          <input required type="number" min="0.0001" step="0.0001" inputMode="decimal" disabled={!open || busy} value={amount} onChange={e => setAmount(e.target.value)}/>
        </label>
        <label className="field">
          <span>{t('سبب الحركة', 'Reason')}</span>
          <input maxLength={500} disabled={!open || busy} value={notes} onChange={e => setNotes(e.target.value)}/>
        </label>
      </div>
      <div className="page-actions">
        <button disabled={!open || busy || !amount.trim()}>{t('حفظ الحركة', 'Save movement')}</button>
      </div>
    </form>
  );

  const openShiftForm = can('shifts.open') && (
    <form className="card" onSubmit={start}>
      <div className="card-head"><h3>{t('فتح وردية', 'Open shift')}</h3></div>
      <div className="form-grid">
        <label className="field">
          <span>{t('الفرع', 'Branch')}</span>
          <select
            disabled={!!open || busy}
            value={branchId}
            onChange={e => { branchTouched.current = true; setBranchId(e.target.value); setRegisterId(''); }}
          >
            {serverBootstrap?.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t('الخزينة المتاحة', 'Available register')}</span>
          <select required disabled={!!open || busy} value={chosenRegister} onChange={e => setRegisterId(e.target.value)}>
            {!chosenRegister && <option value="">{t('لا توجد خزينة متاحة', 'No register available')}</option>}
            {availableRegisters.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t('رصيد الافتتاح', 'Opening cash')}</span>
          <input required type="number" min="0" step="0.0001" inputMode="decimal" disabled={!!open || busy} value={openingCash} onChange={e => setOpeningCash(e.target.value)}/>
        </label>
      </div>
      <div className="page-actions">
        <button className="primary" disabled={!!open || busy || loading || !chosenRegister}>
          <Wallet size={16}/>{t('فتح الوردية', 'Open shift')}
        </button>
      </div>
      {open ? (
        <p className="muted" style={{ marginTop: 10 }}>
          {t(`أنت فاتح بالفعل على ${open.branchName} · ${open.registerName}. أقفل ورديتك الحالية قبل فتح وردية أخرى.`, `Already open on ${open.branchName} · ${open.registerName}. Close your current shift before opening another.`)}
        </p>
      ) : !chosenRegister && !loading && (
        <p className="server-warning" role="status" style={{ marginTop: 10 }}>
          {branchRegisters.length === 0
            ? t('هذا الفرع لا يحتوي على خزينة كاشير مسجلة. اختر فرعًا به خزينة (مثل Main Branch).', 'This branch has no registered cash register yet. Choose a branch with a register.')
            : t('كل خزائن هذا الفرع مفتوحة حاليًا بورديات أخرى.', 'All cash registers in this branch currently have open shifts.')}
        </p>
      )}
    </form>
  );

  const closeShiftForm = open && can('shifts.close') && (
    <form className="card shift-close-card" style={{ marginTop: 0 }} onSubmit={handleCloseSubmit}>
      <div className="card-head">
        <div>
          <h3>{t('مطابقة وإقفال الوردية', 'Reconcile and close')}</h3>
          <p>{open.cashierName} · {open.branchName} · {open.registerName}</p>
        </div>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>{t('النقدية المعدودة فعليًا', 'Counted cash')}</span>
          <input required type="number" min="0" step="0.0001" inputMode="decimal" disabled={busy} value={actualCash} onChange={e => { setActualCash(e.target.value); setConfirmClose(false); }}/>
        </label>
        <label className="field">
          <span>{t('النقدية المتوقعة', 'Expected cash')}</span>
          <input readOnly value={money(open.expectedCash)}/>
        </label>
        <label className="field">
          <span>{t('الفرق (+ زيادة / − عجز)', 'Variance (+ over / − short)')}</span>
          <input readOnly value={actualCash.trim() ? money(Number(actualCash) - Number(open.expectedCash)) : '—'}/>
        </label>
        <label className="field">
          <span>{t('ملاحظات الإقفال', 'Closing notes')}</span>
          <input maxLength={500} disabled={busy} value={closingNotes} onChange={e => setClosingNotes(e.target.value)}/>
        </label>
      </div>
      <label className="shift-print-choice">
        <input type="checkbox" checked={autoPrint} onChange={e => setAutoPrint(e.target.checked)}/>
        {t('فتح نافذة الطباعة عند إقفال الوردية', 'Open print dialog when the shift closes')}
      </label>
      {confirmClose && (
        <div className="server-warning" role="status" style={{ marginTop: 12 }}>
          <span>
            {t(
              `هل تريد تأكيد إقفال الوردية بمبلغ ${money(Number(actualCash || 0))} ج.م وحفظ التقرير النهائي؟`,
              `Confirm closing this shift with counted cash ${money(Number(actualCash || 0))} and saving the final report?`,
            )}
          </span>
        </div>
      )}
      <div className="page-actions" style={{ marginTop: 12 }}>
        {!confirmClose ? (
          <button type="submit" className="primary" disabled={busy || !actualCash.trim()}>
            <CheckCircle2 size={16}/>{t('إقفال الوردية وإصدار التقرير', 'Close shift & create report')}
          </button>
        ) : (
          <>
            <button type="submit" className="primary" disabled={busy || !actualCash.trim()}>
              <CheckCircle2 size={16}/>{t('نعم، تأكيد الإقفال الآن', 'Yes, confirm close now')}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmClose(false)}>
              {t('إلغاء', 'Cancel')}
            </button>
          </>
        )}
      </div>
    </form>
  );

  return (
    <div className="page shift-workspace">
      <div className="page-title">
        <div>
          <span className="eyebrow">{t('الكاشير / النقدية', 'POS / Cash')}</span>
          <h1>{t('الورديات وتسليم النقدية', 'Shifts & cash handover')}</h1>
          <p>{t('متابعة الموظفين، مطابقة الدرج، وتقرير محفوظ لكل إقفال جديد.', 'Track cashiers, reconcile drawers and keep a report for each new closing.')}</p>
        </div>
        <button
          disabled={loading || busy}
          onClick={() => {
            setLoading(true);
            setError('');
            window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
            void load().catch(cause => setError(cause.message)).finally(() => setLoading(false));
          }}
        >
          <RefreshCw size={16}/>{t('تحديث', 'Refresh')}
        </button>
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {message && <div className="server-success" role="status">{message}</div>}

      {branchMismatch && open && (
        <div className="server-warning" role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span>
            {t(
              `تنبيه الفرع: ورديتك المفتوحة مسجلة على "${open.branchName} · ${open.registerName}" بينما الفرع المحدد في الهيدر مختلف — ولذلك لن تظهر في الكاشير أو الشريط العلوي للفرع الآخر حتى تختار فرع الوردية أو تُغلقها.`,
              `Branch notice: your open shift is on "${open.branchName} · ${open.registerName}" while the top header is filtered to another branch.`,
            )}
          </span>
          <button
            type="button"
            className="primary"
            onClick={() => window.dispatchEvent(new CustomEvent('gerges-select-branch', { detail: open.branchName }))}
          >
            {t(`ضبط الهيدر على ${open.branchName}`, `Switch header to ${open.branchName}`)}
          </button>
        </div>
      )}

      {report && <ShiftReport key={report.id} shiftId={report.id} lang={lang} autoPrint={report.autoPrint} onClose={() => setReport(null)}/>}

      <div className="report-kpis">
        <div className="card"><span>{t('الورديات المفتوحة', 'Open shifts')}</span><strong>{openShifts.length}</strong></div>
        <div className="card"><span>{t('صاحب ورديتك الحالية', 'Your active shift')}</span><strong>{open?.cashierName || t('غير مفتوحة', 'Not open')}</strong></div>
        <div className="card"><span>{t('افتتاح ورديتك', 'Your opening cash')}</span><strong>{money(open?.openingCash)}</strong></div>
        <div className="card"><span>{t('المتوقع في درجك', 'Expected in your drawer')}</span><strong>{money(open?.expectedCash)}</strong></div>
      </div>

      <section className="card shift-open-list">
        <h2>{t('مين فاتح وردية الآن؟', 'Who is on shift?')}</h2>
        {openShifts.length ? openShifts.map(s => (
          <div className="shift-open-row" key={s.id}>
            <div>
              <b>{s.cashierName}</b>
              <small>{s.branchName} · {s.registerName}</small>
              <small>{t('منذ ', 'Since ')}{date(s.openedAt)}</small>
            </div>
            <span className="status ok">{s.userId === serverBootstrap?.actor.id ? t('ورديتك', 'Your shift') : t('مفتوحة', 'Open')}</span>
          </div>
        )) : <p>{t('لا توجد ورديات مفتوحة.', 'No open shifts.')}</p>}
      </section>

      {ownShifts.length > 1 && (
        <label className="field">
          <span>{t('اختر ورديتك لإدارتها', 'Choose your shift')}</span>
          <select value={open?.id} onChange={e => { setSelectedShift(e.target.value); setActualCash(''); setConfirmClose(false); }}>
            {ownShifts.map(s => <option key={s.id} value={s.id}>{s.branchName} / {s.registerName}</option>)}
          </select>
        </label>
      )}

      {open ? (
        <>
          <div className="split-panels">
            {closeShiftForm}
            {cashMovementForm}
          </div>
          {openShiftForm && <div style={{ marginTop: 16 }}>{openShiftForm}</div>}
        </>
      ) : (
        <div className="split-panels">
          {openShiftForm}
          {cashMovementForm}
        </div>
      )}

      <section className="card table-card shift-history">
        <div className="card-head"><h2>{t('سجل الإقفال', 'Closing history')}</h2></div>
        {loading ? <p role="status">{t('جارٍ التحميل…', 'Loading…')}</p> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[t('الموظف', 'Cashier'), t('الفرع / الخزينة', 'Branch / register'), t('المتوقع', 'Expected'), t('الفعلي', 'Counted'), t('الفرق', 'Variance'), t('الإقفال', 'Closed'), t('التقرير', 'Report')].map(s => <th key={s}>{s}</th>)}
                </tr>
              </thead>
              <tbody>
                {history.map(s => (
                  <tr key={s.id}>
                    <td>{s.cashierName}<small>{s.id.slice(0, 8)}</small></td>
                    <td>{s.branchName} / {s.registerName}</td>
                    <td>{money(s.expectedCash)}</td>
                    <td>{money(s.actualCash)}</td>
                    <td><span className={`status ${Number(s.variance) === 0 ? 'ok' : 'warn'}`}>{money(s.variance)}</span></td>
                    <td>{s.closedAt && date(s.closedAt)}</td>
                    <td>
                      {s.hasReport ? (
                        <button onClick={() => setReport({ id: s.id, autoPrint: false })}>
                          <Printer size={15}/>{t('عرض وطباعة', 'View / print')}
                        </button>
                      ) : <small>{t('قبل تفعيل تقارير الإقفال', 'Before closing reports')}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!history.length && <p className="empty-state">{t('لا توجد ورديات مغلقة بعد.', 'No closed shifts yet.')}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
