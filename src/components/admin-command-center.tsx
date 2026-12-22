'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity, CheckCircle2, Database, ExternalLink, KeyRound, LogOut,
  RefreshCw, ShieldAlert, Trash2, Unlock, Users, Wrench,
} from 'lucide-react';
import { serverApi } from '@/lib/client-api';

type AdminToolsData = {
  stats: {
    activeSessions: number;
    lockedUsers: number;
    activeUsers: number;
    totalUsers: number;
    branchesCount: number;
  };
  database: { name: string; size: string; version: string };
  maintenance: { enabled: boolean; message: string };
};

export default function AdminCommandCenter({ lang }: { lang: 'ar' | 'en' }) {
  const ar = lang === 'ar';
  const [info, setInfo] = useState<AdminToolsData | null>(null);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await serverApi<AdminToolsData>('/api/admin/tools');
      setInfo(payload);
      setMaintenanceMessage(payload.maintenance.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل أدوات المسؤول.' : 'Could not load admin tools.'));
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(action: string, extra: Record<string, unknown> = {}) {
    if (busyAction) return;
    setBusyAction(action);
    setError('');
    setNotice('');
    try {
      const res = await serverApi<{ ok: true; revokedCount?: number; unlockedCount?: number; maintenance?: { enabled: boolean; message: string } }>(
        '/api/admin/tools',
        { method: 'POST', body: JSON.stringify({ action, ...extra }) },
      );
      if (action === 'clear_cache') {
        window.dispatchEvent(new Event('gerges-branding-refresh'));
        window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
        setNotice(ar ? 'تم مسح الذاكرة المؤقتة للخادم وتحديث البيانات بنجاح.' : 'Server cache cleared and data refreshed.');
      } else if (action === 'revoke_other_sessions') {
        setConfirmRevoke(false);
        setNotice(
          ar
            ? `تم إنهاء ${res.revokedCount ?? 0} جلسة أخرى مع الإبقاء على جلستك الحالية.`
            : `Revoked ${res.revokedCount ?? 0} other active sessions while keeping your current session.`,
        );
      } else if (action === 'unlock_locked_users') {
        setNotice(
          ar
            ? `تم فك قفل وإعادة تصفير عداد المحاولات لـ ${res.unlockedCount ?? 0} حساب.`
            : `Unlocked and reset failed login attempts for ${res.unlockedCount ?? 0} accounts.`,
        );
      } else if (action === 'toggle_maintenance') {
        const enabled = res.maintenance?.enabled === true;
        setNotice(
          enabled
            ? (ar ? 'تم تفعيل وضع الصيانة للموقع بنجاح.' : 'Site maintenance mode enabled.')
            : (ar ? 'تم إيقاف وضع الصيانة وعودة الموقع للعمل الطبيعي.' : 'Site maintenance mode disabled.'),
        );
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تنفيذ الإجراء الإداري.' : 'Admin action failed.'));
    } finally {
      setBusyAction(null);
    }
  }

  const navigateWorkspace = (tab: string) => {
    window.dispatchEvent(new CustomEvent('gerges-go', { detail: tab }));
  };

  return (
    <section className="card admin-command-center" aria-label={ar ? 'أدوات المسؤول المركزية' : 'Administrator Command Center'}>
      <div className="admin-command-head">
        <div className="site-setting-icon"><ShieldAlert size={19} /></div>
        <div>
          <h2>{ar ? 'مركز أدوات المسؤول السريعة' : 'Administrator Quick Command Center'}</h2>
          <p>
            {ar
              ? 'إدارة الجلسات النشطة، فك قفل الحسابات، تنظيف الكاش، والتحكم الفوري في وضع الصيانة — خاص بمسؤول النظام فقط.'
              : 'Manage active sessions, unlock accounts, flush server cache, and toggle maintenance mode — system administrators only.'}
          </p>
        </div>
        <button type="button" disabled={loading || Boolean(busyAction)} onClick={() => void load()}>
          <RefreshCw size={14} className={loading ? 'site-settings-spin-icon' : ''} />
          <span>{ar ? 'تحديث الحالة' : 'Refresh'}</span>
        </button>
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {notice && <div className="server-success" role="status"><CheckCircle2 size={15} />{notice}</div>}

      {info && (
        <>
          <div className="admin-metrics-grid">
            <div className="admin-metric-pill">
              <span><Activity size={14} /> {ar ? 'الجلسات النشطة' : 'Active sessions'}</span>
              <strong>{info.stats.activeSessions}</strong>
            </div>
            <div className="admin-metric-pill">
              <span><Users size={14} /> {ar ? 'المستخدمون النشطون' : 'Active users'}</span>
              <strong>{info.stats.activeUsers} / {info.stats.totalUsers}</strong>
            </div>
            <div className={`admin-metric-pill ${info.stats.lockedUsers > 0 ? 'is-warn' : ''}`}>
              <span><Unlock size={14} /> {ar ? 'حسابات مقفولة' : 'Locked accounts'}</span>
              <strong>{info.stats.lockedUsers}</strong>
            </div>
            <div className="admin-metric-pill">
              <span><Database size={14} /> {ar ? 'قاعدة البيانات' : 'Database size'}</span>
              <strong dir="ltr">{info.database.size}</strong>
            </div>
          </div>

          <div className="admin-maintenance-bar">
            <div className="admin-maintenance-copy">
              <b>
                <Wrench size={15} />
                {ar ? 'وضع الصيانة الفوري' : 'Instant Maintenance Mode'}
                <span className={`admin-status-chip ${info.maintenance.enabled ? 'on' : 'off'}`}>
                  {info.maintenance.enabled ? (ar ? 'مفعل' : 'Enabled') : (ar ? 'متوقف' : 'Normal')}
                </span>
              </b>
              <input
                type="text"
                maxLength={240}
                value={maintenanceMessage}
                onChange={event => setMaintenanceMessage(event.target.value)}
                aria-label={ar ? 'رسالة وضع الصيانة' : 'Maintenance mode message'}
                placeholder={ar ? 'رسالة الصيانة الظاهرة للمستخدمين...' : 'Maintenance notice shown to users...'}
              />
            </div>
            <button
              type="button"
              className={info.maintenance.enabled ? 'admin-btn-success' : 'admin-btn-warn'}
              disabled={Boolean(busyAction)}
              onClick={() => void runAction('toggle_maintenance', { enabled: !info.maintenance.enabled, message: maintenanceMessage })}
            >
              {busyAction === 'toggle_maintenance'
                ? (ar ? 'جارٍ التحديث…' : 'Updating…')
                : info.maintenance.enabled
                  ? (ar ? 'إيقاف الصيانة' : 'Disable maintenance')
                  : (ar ? 'تفعيل الصيانة' : 'Enable maintenance')}
            </button>
          </div>

          <div className="admin-actions-row">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void runAction('clear_cache')}
            >
              <Trash2 size={15} />
              <span>{busyAction === 'clear_cache' ? (ar ? 'جارٍ المسح…' : 'Clearing…') : (ar ? 'مسح كاش الخادم' : 'Clear server cache')}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void runAction('unlock_locked_users')}
            >
              <Unlock size={15} />
              <span>{busyAction === 'unlock_locked_users' ? (ar ? 'جارٍ التنفيذ…' : 'Unlocking…') : (ar ? 'فك قفل الحسابات المقفولة' : 'Unlock locked accounts')}</span>
            </button>

            {!confirmRevoke ? (
              <button
                type="button"
                className="admin-btn-danger"
                disabled={Boolean(busyAction)}
                onClick={() => setConfirmRevoke(true)}
              >
                <LogOut size={15} />
                <span>{ar ? 'تسجيل خروج كل الجلسات الأخرى' : 'Sign out all other sessions'}</span>
              </button>
            ) : (
              <div className="admin-confirm-group">
                <button
                  type="button"
                  className="admin-btn-danger"
                  disabled={Boolean(busyAction)}
                  onClick={() => void runAction('revoke_other_sessions')}
                >
                  {busyAction === 'revoke_other_sessions'
                    ? (ar ? 'جارٍ الإنهاء…' : 'Revoking…')
                    : (ar ? 'تأكيد إنهاء الجلسات الأخرى' : 'Confirm revoke others')}
                </button>
                <button type="button" disabled={Boolean(busyAction)} onClick={() => setConfirmRevoke(false)}>
                  {ar ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            )}
          </div>

          <div className="admin-shortcuts-bar">
            <span>{ar ? 'اختصارات الإدارة:' : 'Admin shortcuts:'}</span>
            <a href="/backend" className="admin-shortcut-link">
              <ExternalLink size={13} />
              {ar ? 'لوحة الباك إند' : 'Backend Portal'}
            </a>
            <a href="/backend#license" className="admin-shortcut-link">
              <KeyRound size={13} />
              {ar ? 'الترخيص والأجهزة' : 'License & Devices'}
            </a>
            <button type="button" className="admin-shortcut-link" onClick={() => navigateWorkspace('settings-users')}>
              {ar ? 'المستخدمون والصلاحيات' : 'Users & Permissions'}
            </button>
            <button type="button" className="admin-shortcut-link" onClick={() => navigateWorkspace('settings-backup')}>
              {ar ? 'النسخ الاحتياطي' : 'Backup'}
            </button>
            <button type="button" className="admin-shortcut-link" onClick={() => navigateWorkspace('settings-audit')}>
              {ar ? 'سجل التدقيق' : 'Audit Log'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
