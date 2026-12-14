'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { serverApi } from '@/lib/client-api';
import { subscribeSharedRealtime } from '@/lib/client/use-realtime-refresh';
import type { ActiveShift } from '@/lib/shift-report';

export default function ActiveShifts({ lang, branchId, canView, onOpen }: {
  lang: 'ar' | 'en'; branchId?: string; canView: boolean; onOpen: () => void;
}) {
  const ar = lang === 'ar';
  const [shifts, setShifts] = useState<ActiveShift[]>([]);
  const [myOpenShift, setMyOpenShift] = useState<ActiveShift | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const seqRef = useRef(0);

  useEffect(() => {
    let alive = true;
    setShifts([]);
    setMyOpenShift(null);
    setState('loading');

    const load = async () => {
      if (document.hidden) return;
      const seq = ++seqRef.current;
      try {
        const result = await serverApi<{ shifts: ActiveShift[]; myOpenShift?: ActiveShift | null }>(
          '/api/shifts/active' + (branchId ? '?branchId=' + encodeURIComponent(branchId) : ''),
        );
        if (alive && seq === seqRef.current) {
          setShifts(Array.isArray(result.shifts) ? result.shifts : []);
          setMyOpenShift(result.myOpenShift ?? null);
          setState('ready');
        }
      } catch {
        if (alive && seq === seqRef.current) {
          setShifts([]);
          setMyOpenShift(null);
          setState('error');
        }
      }
    };

    void load();
    window.addEventListener('gerges-bootstrap-refresh', load);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', load);
    const unsubscribe = subscribeSharedRealtime(type => {
      if (/^(shift:|cash:|sale:)/.test(type)) {
        void load();
      }
    });
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      seqRef.current++;
      clearInterval(timer);
      unsubscribe();
      window.removeEventListener('gerges-bootstrap-refresh', load);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [branchId]);

  const otherBranchShift = !shifts.length ? myOpenShift : null;
  const headingCount = shifts.length ? shifts.length : otherBranchShift ? 1 : 0;

  return (
    <section className="active-shifts-banner no-print" aria-label={ar ? 'الورديات المفتوحة' : 'Open shifts'}>
      <div className="active-shifts-heading">
        <Clock3 size={18}/>
        <strong>{ar ? 'الورديات المفتوحة' : 'Open shifts'} {state === 'ready' && `(${headingCount})`}</strong>
        {canView && (
          <div className="active-shifts-actions">
            {otherBranchShift && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('gerges-select-branch', { detail: otherBranchShift.branchName }))}
              >
                {ar ? `الانتقال لفرع الوردية (${otherBranchShift.branchName})` : `Switch to ${otherBranchShift.branchName}`}
              </button>
            )}
            <button type="button" onClick={onOpen}>{ar ? 'إدارة الورديات' : 'Manage shifts'}</button>
          </div>
        )}
      </div>
      <div className="active-shifts-list" aria-live="polite">
        {state === 'loading' ? (
          <span>{ar ? 'جارٍ التحديث…' : 'Loading…'}</span>
        ) : state === 'error' ? (
          <span role="status">{ar ? 'تعذر تحديث حالة الورديات. نحاول الاتصال مجددًا.' : 'Shift status unavailable. Reconnecting.'}</span>
        ) : shifts.length ? (
          shifts.map(shift => (
            <div className="active-shift-person" key={shift.id}>
              <span className="shift-live-dot"/>
              <div>
                <b>{shift.cashierName}</b>
                <small>
                  {shift.branchName} · {shift.registerName} · {ar ? 'منذ' : 'Since'}{' '}
                  {new Date(shift.openedAt).toLocaleString(ar ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                </small>
              </div>
            </div>
          ))
        ) : otherBranchShift ? (
          <div className="active-shift-person" key={otherBranchShift.id}>
            <span className="shift-live-dot"/>
            <div>
              <b>{ar ? 'لديك وردية مفتوحة في فرع آخر' : 'Open shift in another branch'}</b>
              <small>
                {otherBranchShift.branchName} · {otherBranchShift.registerName} · {ar ? 'منذ' : 'Since'}{' '}
                {new Date(otherBranchShift.openedAt).toLocaleString(ar ? 'ar-EG' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}
              </small>
            </div>
          </div>
        ) : (
          <span>{ar ? 'لا توجد ورديات مفتوحة في الفروع المعروضة.' : 'No open shifts in the displayed branches.'}</span>
        )}
      </div>
    </section>
  );
}
