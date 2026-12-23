'use client';
import { MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';
import ServerSettings from '@/components/server-settings';
import AdminLicensePanel, { type AdminLicenseState, type AdminLicenseTab } from '@/components/admin-license';
import { type PreLoginLicenseState } from '@/components/prelogin-license';
import LoadingScreen from '@/components/loading-screen';
import GlassyAuthForm from '@/components/glassy-auth-form';
import Interactive3DCard from '@/components/interactive-3d-card';
import { motion } from 'framer-motion';

import { type FormEvent, useEffect, useRef, useState } from 'react';

type BackendAccess = { enabled: boolean; unlocked: boolean; sessionDurationMinutes: number };
type Grant = { id: string; permission: string; startsAt: string; expiresAt: string; note: string; active: boolean };
type BackendUser = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  active: boolean;
  lastLoginAt: string | null;
  branchName: string | null;
  googleLinked?: boolean;
  permissionCount?: number;
  grants: Grant[];
};
type Overview = {
  actor: { username: string; displayName: string };
  capabilities: { license: boolean; manage: boolean; maintenance: boolean; users: boolean; userManagement: boolean; applicationSettings: boolean; branchSettings: boolean; backup: boolean; audit: boolean };
  applicationSettings: null | {
    company?: string; systemMode?: string; currency?: string; tax?: number; maxDiscount?: number;
    allowCredit?: boolean; customerRequired?: boolean; printAfterSale?: boolean; holdSales?: boolean; barcodeAutoFocus?: boolean;
  };
  googleAuth?: {
    configured: boolean;
    frontendConfigured: boolean;
    backendConfigured: boolean;
    idsMatch: boolean;
    clientIdPreview: string | null;
    linkedUsersCount: number;
  };
  grantablePermissions: string[];
  database: { status: string; name: string; version: string; size: string; encoding: string; checkedAt: string };
  maintenance: { enabled: boolean; message: string };
  activity: Array<{ action: string; entityType: string; username: string | null; createdAt: string }>;
  counts: Record<'users' | 'branches' | 'products' | 'sales' | 'auditLogs' | 'notifications', string>;
  users: BackendUser[];
};

const labels: Record<keyof Overview['counts'], string> = {
  users: 'الحسابات',
  branches: 'الفروع',
  products: 'المنتجات',
  sales: 'المبيعات',
  auditLogs: 'سجل النشاط',
  notifications: 'إشعارات غير مقروءة'
};

function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function responseError(response: Response, fallback: string) {
  if (response.ok) return '';
  const payload = await response.json().catch(() => ({})) as { error?: string };
  return payload.error || fallback;
}

export default function BackendPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [access, setAccess] = useState<BackendAccess | null>(null);
  const [licenseState, setLicenseState] = useState<PreLoginLicenseState | null>(null);
  const [quickActivating, setQuickActivating] = useState(false);
  const [licenseBannerNotice, setLicenseBannerNotice] = useState('');
  const [licenseRefreshSignal, setLicenseRefreshSignal] = useState(0);
  const [requestedLicenseTab, setRequestedLicenseTab] = useState<{ tab: AdminLicenseTab; seq: number } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingAccess, setSavingAccess] = useState(false);
  const [accessPassword, setAccessPassword] = useState('');
  const [currentBackendPassword, setCurrentBackendPassword] = useState('');
  const [newBackendPassword, setNewBackendPassword] = useState('');
  const [currentAccountPassword, setCurrentAccountPassword] = useState('');
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [confirmAccountPassword, setConfirmAccountPassword] = useState('');
  const [savingAccountPassword, setSavingAccountPassword] = useState(false);
  const [accountPasswordNotice, setAccountPasswordNotice] = useState('');
  const [protectBackend, setProtectBackend] = useState(true);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState(30);
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [savingGrant, setSavingGrant] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [grantUserId, setGrantUserId] = useState('');
  const [grantPermission, setGrantPermission] = useState('');
  const [grantStartsAt, setGrantStartsAt] = useState(() => localDateTime(new Date()));
  const [grantExpiresAt, setGrantExpiresAt] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60_000)));
  const [grantNote, setGrantNote] = useState('');
  const [authStatus, setAuthStatus] = useState<'authorized' | 'unauthenticated' | 'forbidden' | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [revokingGrantId, setRevokingGrantId] = useState<string | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [brandLogoUrl, setBrandLogoUrl] = useState<string | null>(null);
  const refreshing = useRef(false);
  const initialAccessLoaded = useRef(false);

  useEffect(() => {
    const t = (document.documentElement.dataset.theme as 'light' | 'dark') || (localStorage.getItem('gerges-theme') as 'light' | 'dark') || 'dark';
    setTheme(t);
    document.documentElement.dataset.theme = t;
  }, []);

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem('gerges-theme', next);
  }

  useEffect(() => {
    const refreshBrand = () => {
      fetch('/api/branding', { cache: 'no-store' })
        .then(res => res.ok ? res.json() : null)
        .then((branding: { logoUrl?: string | null } | null) => {
          setBrandLogoUrl(branding?.logoUrl || null);
        })
        .catch(() => {});
    };
    refreshBrand();
    const handleRefresh = () => { refreshBrand(); void load(true); };
    window.addEventListener('gerges-bootstrap-refresh', handleRefresh);
    window.addEventListener('gerges-branding-refresh', refreshBrand);
    return () => {
      window.removeEventListener('gerges-bootstrap-refresh', handleRefresh);
      window.removeEventListener('gerges-branding-refresh', refreshBrand);
    };
  }, []);

  async function load(background = false) {
    if (refreshing.current) return;
    refreshing.current = true;
    const initialAccessLoad = !initialAccessLoaded.current; initialAccessLoaded.current = true;
    if (!background) setLoading(true);
    setError('');
    try {
      const licenseResponse = await fetch('/api/license', { cache: 'no-store' });
      const licenseError = await responseError(licenseResponse, 'تعذر التحقق من ترخيص الموقع.');
      if (licenseError) throw new Error(licenseError);
      const currentLicense = await licenseResponse.json() as PreLoginLicenseState;
      setLicenseState(currentLicense);

      const accessResponse = await fetch('/api/admin/access', { credentials: 'include', cache: 'no-store' });
      if (accessResponse.status === 401) {
        setAuthStatus('unauthenticated');
        setError('يرجى تسجيل الدخول أولاً.');
        setData(null);
        return;
      }
      if (accessResponse.status === 403) {
        setAuthStatus('forbidden');
        setError('حسابك الحالي لا يملك صلاحية إدارة النظام المركزية (backend.view).');
        setData(null);
        return;
      }
      const accessError = await responseError(accessResponse, 'تعذر التحقق من صلاحية لوحة الباك إند.');
      if (accessError) throw new Error(accessError);
      const accessState = await accessResponse.json() as BackendAccess;
      setAccess(accessState);
      if (initialAccessLoad) {
        setProtectBackend(accessState.enabled);
        setSessionDurationMinutes(accessState.sessionDurationMinutes);
      }
      if (accessState.enabled && !accessState.unlocked) {
        setData(null);
        return;
      }

      const response = await fetch('/api/admin/overview', { credentials: 'include', cache: 'no-store' });
      if (response.status === 401) {
        setAuthStatus('unauthenticated');
        setError('يرجى تسجيل الدخول أولاً.');
        setData(null);
        return;
      }
      if (response.status === 403) {
        setAuthStatus('forbidden');
        setError('حسابك الحالي لا يملك صلاحية إدارة النظام المركزية (backend.view).');
        setData(null);
        return;
      }
      const overviewError = await responseError(response, 'تعذر تحميل لوحة الباك إند.');
      if (overviewError) throw new Error(overviewError);
      const overview = await response.json() as Overview;
      setData(overview);
      setAuthStatus('authorized');
      if (!background) setMaintenanceMessage(overview.maintenance.message);
      setGrantUserId(current => current || overview.users[0]?.id || '');
      setGrantPermission(current => current || overview.grantablePermissions[0] || '');
    } catch (cause) {
      setData(null);
      setError(cause instanceof Error ? cause.message : 'تعذر تحميل لوحة الباك إند.');
    } finally {
      setLoading(false);
      refreshing.current = false;
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return;
      void load(true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh]);

  function downloadCsv(filename: string, rows: string[][]) {
    const csv = rows.map(row => row.map(value => `"${value.replace(/^(?:[\t\r\n\v\f ]*[=+\-@]|[\t\r\n])/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportUsers() {
    if (!data) return;
    downloadCsv('nexus-users.csv', [
      ['Name', 'Username', 'Email', 'Branch', 'Status', 'Last login'],
      ...data.users.map(user => [user.displayName, user.username, user.email || '', user.branchName || 'All branches', user.active ? 'Active' : 'Inactive', user.lastLoginAt || 'Never'])
    ]);
  }

  function exportActivity() {
    if (!data) return;
    downloadCsv('nexus-activity.csv', [
      ['Action', 'Entity type', 'Username', 'Created at'],
      ...data.activity.map(item => [item.action, item.entityType, item.username || 'System', item.createdAt])
    ]);
  }

  async function unlockBackend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSavingAccess(true);
    try {
      const response = await fetch('/api/admin/access', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', password: accessPassword })
      });
      const failure = await responseError(response, 'تعذر فتح لوحة الباك إند.');
      if (failure) throw new Error(failure);
      setAccessPassword('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر فتح لوحة الباك إند.');
    } finally {
      setSavingAccess(false);
    }
  }

  async function saveBackendAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSavingAccess(true);
    try {
      const response = await fetch('/api/admin/access', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'configure',
          enabled: protectBackend,
          sessionDurationMinutes,
          ...(currentBackendPassword ? { currentPassword: currentBackendPassword } : {}),
          ...(newBackendPassword ? { newPassword: newBackendPassword } : {})
        })
      });
      const failure = await responseError(response, 'تعذر حفظ إعدادات الحماية.');
      if (failure) throw new Error(failure);
      setCurrentBackendPassword('');
      setNewBackendPassword('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ إعدادات الحماية.');
    } finally {
      setSavingAccess(false);
    }
  }

  async function changeAccountPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setAccountPasswordNotice('');
    if (newAccountPassword !== confirmAccountPassword) {
      setError('تأكيد كلمة المرور الجديدة غير مطابق.');
      return;
    }
    setSavingAccountPassword(true);
    try {
      const response = await fetch('/api/admin/account-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: currentAccountPassword, newPassword: newAccountPassword })
      });
      const failure = await responseError(response, 'تعذر تغيير كلمة مرور الحساب.');
      if (failure) throw new Error(failure);
      setCurrentAccountPassword('');
      setNewAccountPassword('');
      setConfirmAccountPassword('');
      setAccountPasswordNotice('تم تغيير كلمة مرور تسجيل الدخول بنجاح. بقيت داخل لوحة الباك إند.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تغيير كلمة مرور الحساب.');
    } finally {
      setSavingAccountPassword(false);
    }
  }

  async function toggleMaintenance() {
    if (!data) return;
    setSavingMaintenance(true);
    setError('');
    try {
      const response = await fetch('/api/system/status', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !data.maintenance.enabled, message: maintenanceMessage })
      });
      const failure = await responseError(response, 'تعذر تغيير وضع الصيانة.');
      if (failure) throw new Error(failure);
      const maintenance = await response.json() as Overview['maintenance'];
      setData(current => current ? { ...current, maintenance } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تغيير وضع الصيانة.');
    } finally {
      setSavingMaintenance(false);
    }
  }

  async function toggleUser(userId: string, active: boolean) { if (togglingUserId) return; setTogglingUserId(userId);
    setError('');
    try {
      const response = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Origin: window.location.origin },
        body: JSON.stringify({ active: !active })
      });
      const failure = await responseError(response, 'تعذر تغيير حالة الحساب.');
      if (failure) throw new Error(failure);
      setData(current => current ? { ...current, users: current.users.map(user => user.id === userId ? { ...user, active: !active } : user) } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تغيير حالة الحساب.'); } finally { setTogglingUserId(null);
    }
  }

  async function createGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const startsAt = new Date(grantStartsAt);
    const expiresAt = new Date(grantExpiresAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(expiresAt.getTime())) {
      setError('حدد تاريخ بداية وانتهاء صالحين للصلاحية.');
      return;
    }
    setSavingGrant(true);
    try {
      const response = await fetch('/api/admin/grants', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grant',
          userId: grantUserId,
          permission: grantPermission,
          startsAt: startsAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          note: grantNote
        })
      });
      const failure = await responseError(response, 'تعذر منح الصلاحية المؤقتة.');
      if (failure) throw new Error(failure);
      setGrantNote('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر منح الصلاحية المؤقتة.');
    } finally {
      setSavingGrant(false);
    }
  }

  async function revokeGrant(grantId: string) { if (revokingGrantId) return;
    const reason = window.prompt('اكتب سبب إلغاء الصلاحية المؤقتة:');
    if (reason === null) return; setRevokingGrantId(grantId);
    setError('');
    try {
      const response = await fetch('/api/admin/grants', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke', grantId, reason })
      });
      const failure = await responseError(response, 'تعذر إلغاء الصلاحية المؤقتة.');
      if (failure) throw new Error(failure);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إلغاء الصلاحية المؤقتة.'); } finally { setRevokingGrantId(null);
    }
  }

  function syncLicenseState(next: AdminLicenseState) {
    setLicenseState({
      enforcement: next.enforcement,
      status: next.status,
      fingerprint: next.status === 'active' ? null : next.fingerprint,
      publicKeyConfigured: next.publicKeyConfigured,
      instanceSecretConfigured: next.instanceSecretConfigured,
      expiresAt: next.license?.expiresAt ?? null,
    });
    if (next.status !== 'active') {
      setLicenseBannerNotice('');
    }
  }

  async function quickActivateFromBanner() {
    if (quickActivating) return;
    setQuickActivating(true);
    setError('');
    setLicenseBannerNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'quick_activate', durationDays: 365 }),
      });
      const payload = await response.json().catch(() => ({})) as Partial<AdminLicenseState> & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'تعذر تفعيل نسخة النظام.');
      }
      if (payload.status) {
        syncLicenseState(payload as AdminLicenseState);
      }
      setLicenseRefreshSignal(n => n + 1);
      setLicenseBannerNotice('تم تفعيل نسخة النظام بنجاح لمدة سنة كاملة! النظام جاهز للعمل الآن.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تفعيل نسخة النظام.');
      setRequestedLicenseTab(current => ({ tab: 'manual', seq: (current?.seq ?? 0) + 1 }));
      document.getElementById('license')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setQuickActivating(false);
    }
  }

  async function downloadBackup() { if (downloadingBackup) return; setDownloadingBackup(true);
    setError('');
    try {
      const response = await fetch('/api/admin/backup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'dump' }),
      });
      if (!response.ok) throw new Error(await responseError(response, 'تعذر إنشاء النسخة الاحتياطية.'));
      const disposition = response.headers.get('content-disposition') || '';
      const serverFilename = /filename="([^"]+)"/i.exec(disposition)?.[1];
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = serverFilename || `nexus-pos-${new Date().toISOString().slice(0, 10)}.dump`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إنشاء النسخة الاحتياطية.'); } finally { setDownloadingBackup(false);
    }
  }

  if (loading && !data) return <main className="backend-page"><LoadingScreen label="لوحة الباك إند — جارٍ التحميل..." subtitle="يتم فحص الصلاحيات والاتصال بقاعدة البيانات" /></main>;
  if (access?.enabled && !access.unlocked) return (
    <div className="glassy-auth-container" dir="rtl">
      <div className="glassy-bg-art">
        <div className="wave-layer wave-1" />
        <div className="wave-layer wave-2" />
        <div className="wave-layer wave-3" />
        <div className="radial-glow glow-cyan" />
        <div className="radial-glow glow-blue" />
      </div>

      <Interactive3DCard className="glass-card-wrapper" maxTilt={8}>
        <div className="corner-bracket-top-left" />
        <div className="corner-bracket-bottom-right" />

        <div className="glass-card">
          <div className="glass-card-topbar">
            <div className="glass-badge">
              <span className="badge-dot" />
              <span>Nexus POS • حماية الباك إند</span>
            </div>
          </div>

          <div className="glass-card-header">
            <h1 className="glass-title">
              لوحة الباك إند <span className="cyan-gradient-text">محمية</span>
            </h1>
            <p className="glass-subtitle">أدخل كلمة مرور الوصول الإضافية للمتابعة. ستظل صلاحيات حسابك المعتادة مطبقة.</p>
          </div>

          {error && (
            <div className="glass-alert glass-alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form className="glass-form" onSubmit={unlockBackend}>
            <div className="glass-input-group">
              <label className="glass-label">كلمة مرور الباك إند</label>
              <div className="glass-input-wrapper">
                <input
                  type="password"
                  className="glass-input"
                  autoComplete="current-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={256}
                  required
                  placeholder="••••••••"
                  value={accessPassword}
                  onChange={event => setAccessPassword(event.target.value)}
                />
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.025, y: -2 }}
              whileTap={{ scale: 0.975 }}
              className="glass-primary-btn"
              type="submit"
              disabled={savingAccess}
            >
              {savingAccess ? 'جارٍ التحقق…' : 'فتح لوحة التحكم'}
            </motion.button>
          </form>

          <div className="glass-card-footer">
            <a href="/" className="cyan-link">العودة للنظام الرئيسي</a>
          </div>
        </div>
      </Interactive3DCard>
    </div>
  );
  if (error && !data) {
    if (authStatus === 'forbidden') {
      return (
        <div className="glassy-auth-container" dir="rtl">
          <Interactive3DCard maxTilt={6} className="glass-card-wrapper max-w-md w-full relative z-10 p-4">
            <div className="glass-card text-center">
              <div className="glass-card-topbar">
                <div className="glass-badge" style={{ borderColor: 'rgba(239,68,68,0.4)', color: '#ef4444' }}>
                  <span className="badge-dot" style={{ backgroundColor: '#ef4444' }} />
                  <span>غير مصرح بالحساب الحالي</span>
                </div>
              </div>
              <div className="glass-card-header">
                <h1 className="glass-title" style={{ fontSize: '1.4rem' }}>صلاحيات غير كافية</h1>
                <p className="glass-subtitle" role="alert">{error}</p>
              </div>
              <div style={{ display: 'grid', gap: '0.75rem', marginTop: '1.5rem' }}>
                <a href="/" className="glass-primary-btn" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  العودة للنظام الرئيسي
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
                    setAuthStatus('unauthenticated');
                    setError('يرجى تسجيل الدخول بحساب مسؤول.');
                  }}
                  className="glass-secondary-btn"
                  style={{ cursor: 'pointer' }}
                >
                  تسجيل الدخول بحساب مسؤول آخر
                </button>
              </div>
            </div>
          </Interactive3DCard>
        </div>
      );
    }
    if (authStatus === 'unauthenticated' || /Authentication|دخول|جلسة|sign in|unauthorized/i.test(error)) {
      return (
        <GlassyAuthForm
          onAuthenticated={() => {
            setAuthStatus('authorized');
            void load();
          }}
          systemName="Nexus POS — Backend"
          allowRegister={false}
          allowSocial={true}
          subtitle="لوحة تحكم النظام والإدارة المركزية — تسجيل دخول الإدارة فقط"
        />
      );
    }
    return (
      <main className="backend-page">
        <div className="backend-card backend-error">
          <h1>لوحة الباك إند</h1>
          <p>{error}</p>
          <button onClick={() => void load()}>إعادة المحاولة</button>
        </div>
      </main>
    );
  }
  if (!data) return null;

  const filteredUsers = data.users.filter(user =>
    (userFilter === 'all' || (userFilter === 'active' ? user.active : !user.active)) &&
    [user.displayName, user.username, user.email || ''].join(' ').toLowerCase().includes(userSearch.toLowerCase())
  );
  const application = data.applicationSettings;
  const modeLabel = application?.systemMode === 'restaurant' ? 'مطعم' : application?.systemMode === 'retail' ? 'تجزئة' : 'تجزئة ومطعم';
  const configFlags: Array<[boolean | undefined, string]> = [
    [application?.allowCredit, 'البيع الآجل'], [application?.customerRequired, 'العميل إلزامي'],
    [application?.printAfterSale, 'الطباعة بعد البيع'], [application?.holdSales, 'تعليق سلات البيع'],
    [application?.barcodeAutoFocus, 'التركيز على الباركود'],
  ];

  return <main className="backend-page" dir="rtl">
    <header className="backend-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>{brandLogoUrl && <img src={brandLogoUrl} alt="" style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 10, background: 'var(--surface-soft)', padding: 4 }} onError={() => setBrandLogoUrl(null)} />}<div><a className="backend-eyebrow backend-home-link" href="/backend" aria-label="الصفحة الرئيسية للباك إند">{application?.company || 'Nexus POS'} / Backend</a><h1>لوحة تحكم الباك إند</h1><p>مركز آمن لمراقبة النظام وإدارة الوصول والتشغيل.</p></div></div>
      <div className="backend-actions">
        <span className="backend-user">{data.actor.displayName} (@{data.actor.username})</span>
        {data.capabilities.license && <a href="#license">الترخيص والتفعيل</a>}
        <button type="button" disabled={loading} onClick={() => void load()}>{loading ? 'جارٍ تحديث البيانات…' : 'تحديث البيانات'}</button>
        <button type="button" onClick={toggleTheme} title={theme === 'dark' ? 'التحويل للوضع الفاتح' : 'التحويل للوضع الداكن'} aria-label="تبديل مظهر الموقع">
          {theme === 'dark' ? '☀️ فاتح' : '🌙 داكن'}
        </button>
        <a href="/">العودة للنظام</a>
      </div>
    </header>
    {error && <div className="backend-inline-error" role="alert">{error}</div>}

    {licenseState && licenseState.status !== 'active' && (
      <div className="backend-license-warning" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', padding: '1rem 1.25rem', borderRadius: '12px', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 700 }}>
          <span style={{ fontSize: '1.3rem' }}>⚠️</span>
          <span>تنبيه أمان: نسخة النظام غير مفعّلة حالياً وتتطلب تفعيل الترخيص لبدء العمل.</span>
        </div>
        {data.capabilities.license ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => void quickActivateFromBanner()}
              disabled={quickActivating}
              style={{
                backgroundColor: '#d97706',
                color: '#fff',
                padding: '0.5rem 1.1rem',
                borderRadius: '8px',
                fontSize: '0.88rem',
                fontWeight: 700,
                border: 'none',
                cursor: quickActivating ? 'wait' : 'pointer',
              }}
            >
              {quickActivating ? 'جارٍ تفعيل النسخة الآن…' : 'تفعيل النسخة بنقرة واحدة الآن'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRequestedLicenseTab(current => ({ tab: 'quick', seq: (current?.seq ?? 0) + 1 }));
                document.getElementById('license')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              style={{
                backgroundColor: 'transparent',
                color: 'inherit',
                padding: '0.45rem 0.8rem',
                borderRadius: '8px',
                fontSize: '0.82rem',
                fontWeight: 600,
                border: '1px solid currentColor',
                cursor: 'pointer',
              }}
            >
              خيارات التفعيل
            </button>
          </div>
        ) : (
          <span style={{ fontSize: '0.85rem', opacity: 0.9 }}>يتطلب التفعيل صلاحية مسؤول النظام.</span>
        )}
      </div>
    )}

    {licenseBannerNotice && licenseState?.status === 'active' && (
      <div className="backend-inline-success" role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <span style={{ fontWeight: 700 }}>✅ {licenseBannerNotice}</span>
        <a href="/" className="backend-primary" style={{ textDecoration: 'none', padding: '0.45rem 1rem', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 700 }}>
          فتح النظام الآن
        </a>
      </div>
    )}

    <section className="backend-card database-status">
      <div><span className="status-dot" /> قاعدة البيانات متصلة <small className="checked-at">آخر فحص: {new Date(data.database.checkedAt).toLocaleTimeString('en-GB')}</small></div>
      <dl><div><dt>اسم القاعدة</dt><dd>{data.database.name}</dd></div><div><dt>إصدار PostgreSQL</dt><dd>{data.database.version}</dd></div><div><dt>الحجم</dt><dd>{data.database.size}</dd></div><div><dt>الترميز</dt><dd>{data.database.encoding}</dd></div></dl>
    </section>

    {data.capabilities.license && (
      <AdminLicensePanel
        onStateChange={syncLicenseState}
        refreshSignal={licenseRefreshSignal}
        requestedTab={requestedLicenseTab}
      />
    )}

    {data.capabilities.manage && <section className="backend-card">
      <div className="backend-section-head"><div><span className="backend-eyebrow">تحكم أمني</span><h2>كلمة مرور وصلاحيات لوحة الباك إند</h2><p>حماية إضافية بكلمة مرور منفصلة وجلسة قصيرة. كلمة المرور محفوظة بصيغة تجزئة آمنة.</p></div><span className={access?.enabled ? 'backend-active' : 'backend-inactive'}>{access?.enabled ? 'الحماية مفعلة' : 'الحماية غير مفعلة'}</span></div>
      <form className="backend-form-grid" onSubmit={saveBackendAccess}>
        <label className="backend-check"><input type="checkbox" checked={protectBackend} onChange={event => setProtectBackend(event.target.checked)} /> اشتراط كلمة مرور إضافية عند فتح لوحة الباك إند</label>
        <label>مدة الجلسة بالدقائق<select value={sessionDurationMinutes} onChange={event => setSessionDurationMinutes(Number(event.target.value))}>{[5, 15, 30, 60, 120, 240, 480].map(minutes => <option key={minutes} value={minutes}>{minutes} دقيقة</option>)}</select></label>
        {access?.enabled && <label>كلمة المرور الحالية<input type="password" autoComplete="current-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} value={currentBackendPassword} onChange={event => setCurrentBackendPassword(event.target.value)} /></label>}
        <label>كلمة مرور جديدة{access?.enabled && <small> اتركها فارغة للإبقاء على الحالية</small>}<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} value={newBackendPassword} onChange={event => setNewBackendPassword(event.target.value)} placeholder="8 حرفًا على الأقل" /></label>
        <button className="backend-primary" type="submit" disabled={savingAccess}>{savingAccess ? 'جارٍ الحفظ...' : 'حفظ إعدادات الحماية'}</button>
      </form>
    </section>}

    <section className="backend-card backend-account-password">
      <div className="backend-section-head"><div><span className="backend-eyebrow">أمان الحساب</span><h2>تغيير كلمة مرور تسجيل الدخول</h2><p>غيّر كلمة مرور حسابك من هنا مباشرة، من غير الانتقال إلى صفحة النظام. ستظل جلسة الباك إند مفتوحة.</p></div></div>
      {accountPasswordNotice && <p className="backend-inline-success" role="status">{accountPasswordNotice}</p>}
      <form className="backend-form-grid" onSubmit={changeAccountPassword}>
        <label>كلمة المرور الحالية<input type="password" autoComplete="current-password" maxLength={256} required value={currentAccountPassword} onChange={event => setCurrentAccountPassword(event.target.value)} /></label>
        <label>كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} required value={newAccountPassword} onChange={event => setNewAccountPassword(event.target.value)} /></label>
        <label>تأكيد كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} required value={confirmAccountPassword} onChange={event => setConfirmAccountPassword(event.target.value)} /></label>
        <button className="backend-primary" type="submit" disabled={savingAccountPassword}>{savingAccountPassword ? 'جارٍ تغيير كلمة المرور...' : 'تغيير كلمة المرور'}</button>
      </form>
    </section>

    {data.capabilities.maintenance && <section className={`backend-card maintenance-panel ${data.maintenance.enabled ? 'maintenance-on' : ''}`}>
      <div><span className="backend-eyebrow">حماية وتشغيل</span><h2>وضع الصيانة</h2><p>{data.maintenance.enabled ? data.maintenance.message : 'الموقع يعمل بشكل طبيعي حاليًا.'}</p></div>
      <input className="maintenance-message" value={maintenanceMessage} maxLength={240} onChange={event => setMaintenanceMessage(event.target.value)} aria-label="رسالة الصيانة" />
      <button className={data.maintenance.enabled ? 'maintenance-disable' : 'maintenance-enable'} disabled={savingMaintenance} onClick={() => void toggleMaintenance()}>{savingMaintenance ? 'جارٍ الحفظ...' : data.maintenance.enabled ? 'إيقاف وضع الصيانة' : 'تشغيل وضع الصيانة'}</button>
    </section>}

    {(data.capabilities.applicationSettings || data.capabilities.branchSettings) && <section className="backend-card site-controls">
      <div className="backend-section-head"><div><span className="backend-eyebrow">إدارة الموقع</span><h2>الإعدادات والتحكم التشغيلي</h2><p>إعدادات النشاط محمية بصلاحية مسؤول النظام، وتغييراتها تسجل في سجل المراجعة.</p></div><div className="backend-section-actions">
        {data.capabilities.branchSettings && <a href="/?tab=settings-branches">إعدادات الفروع</a>}
      </div></div>
      {data.capabilities.applicationSettings && <>
        <div className="site-config-summary">
          <div><span>اسم النشاط</span><strong>{application?.company || 'غير محدد'}</strong></div>
          <div><span>نوع النظام</span><strong>{modeLabel}</strong></div>
          <div><span>العملة</span><strong>{application?.currency || 'EGP'}</strong></div>
          <div><span>الضريبة الافتراضية</span><strong>{Number(application?.tax ?? 14)}%</strong></div>
          <div><span>أقصى خصم يدوي</span><strong>{Number(application?.maxDiscount ?? 100)}%</strong></div>
        </div>
        <div className="site-config-flags">
          {configFlags.map(([enabled, label]) => <span key={label} className={enabled ? 'backend-active' : 'backend-inactive'}>{label}: {enabled ? 'مفعل' : 'متوقف'}</span>)}
        </div>
        <details className="backend-settings-editor">
          <summary>تعديل إعدادات الموقع</summary>
          <ServerSettings lang="ar" embedded onSaved={() => void load(true)} />
        </details>
      </>}
    </section>}

    <section className="backend-card">
      <div className="backend-section-head">
        <div>
          <span className="backend-eyebrow">مصادقة Google OAuth</span>
          <h2>ربط تسجيل الدخول بحساب Google</h2>
          <p>الحسابات المربوطة تفتح بصلاحياتها الأصلية، وأي حساب جديد عبر Google أو التسجيل المباشر يُنشأ كمستخدم عادي بـ 0 صلاحيات حتى يعتمدها المسؤول.</p>
        </div>
        <span className={data.googleAuth?.configured ? 'backend-active' : 'backend-inactive'}>
          {data.googleAuth?.configured
            ? (data.googleAuth.idsMatch ? 'مفعل في الموقع والباك إند' : 'مفعل جزئياً')
            : 'غير مهيأ'}
        </span>
      </div>
      <div className="site-config-summary">
        <div><span>الواجهة الأمامية (الموقع)</span><strong>{data.googleAuth?.frontendConfigured ? 'مربوط ومفعل' : 'غير مفعل'}</strong></div>
        <div><span>خادم التحقق (الباك إند)</span><strong>{data.googleAuth?.backendConfigured ? 'مربوط ومفعل' : 'غير مفعل'}</strong></div>
        <div><span>الحسابات المربوطة بـ Google</span><strong>{Number(data.googleAuth?.linkedUsersCount ?? 0).toLocaleString('en-US')} حساب</strong></div>
        <div><span>معرّف العميل</span><strong dir="ltr">{data.googleAuth?.clientIdPreview || 'غير مضبوط'}</strong></div>
      </div>
    </section>

    <section className="backend-stats">{(Object.keys(labels) as Array<keyof Overview['counts']>).map(key => <article className="backend-stat" key={key}><span>{labels[key]}</span><strong>{Number(data.counts[key]).toLocaleString('en-US')}</strong></article>)}</section>

    <section className="backend-card quick-actions">
      <div><h2>إجراءات سريعة</h2><p>أدوات مراجعة وتصدير متاحة بحسب صلاحياتك.</p></div>
      <div className="quick-actions-buttons">{data.capabilities.users && <button type="button" onClick={exportUsers}>تصدير الحسابات CSV</button>}{data.capabilities.audit && <button type="button" onClick={exportActivity}>تصدير النشاط CSV</button>}{data.capabilities.backup && <button type="button" onClick={() => void downloadBackup()}>تنزيل نسخة احتياطية</button>}<button type="button" onClick={() => void load()}>فحص قاعدة البيانات الآن</button><label><input type="checkbox" checked={autoRefresh} onChange={event => setAutoRefresh(event.target.checked)} /> تحديث تلقائي كل 30 ثانية</label></div>
    </section>

    {data.capabilities.users && <section className="backend-card">
      <div className="backend-section-head"><div><h2>الحسابات</h2><p>بيانات أساسية فقط، بدون كلمات المرور أو الأسرار.</p></div><div className="backend-section-actions"><a href="/?tab=settings-users">إدارة المستخدمين</a><button type="button" onClick={exportUsers}>تصدير</button></div></div>
      <div className="backend-filters"><input aria-label="بحث في الحسابات" value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder="بحث بالاسم أو المستخدم أو البريد..." /><select aria-label="تصفية الحسابات حسب الحالة" value={userFilter} onChange={event => setUserFilter(event.target.value as typeof userFilter)}><option value="all">كل الحالات</option><option value="active">نشط فقط</option><option value="inactive">موقوف فقط</option></select></div>
      <div className="backend-table-wrap"><table><thead><tr><th>المستخدم</th><th>البريد</th><th>الفرع</th><th>الربط والصلاحيات</th><th>آخر دخول</th><th>الحالة</th>{data.capabilities.userManagement && <th>إجراء</th>}</tr></thead><tbody>{filteredUsers.map(user => <tr key={user.id}><td><strong>{user.displayName}</strong><small>@{user.username}</small></td><td>{user.email || '—'}</td><td>{user.branchName || 'كل الفروع'}</td><td><div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>{user.googleLinked && <span className="backend-active">Google مربوط</span>}<span className={Number(user.permissionCount ?? 0) === 0 ? 'backend-inactive' : 'backend-active'}>{Number(user.permissionCount ?? 0) === 0 ? '0 صلاحيات (مستخدم عادي)' : `${user.permissionCount} صلاحية`}</span></div></td><td>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('en-GB') : 'لم يدخل بعد'}</td><td><span className={user.active ? 'backend-active' : 'backend-inactive'}>{user.active ? 'نشط' : 'موقوف'}</span></td>{data.capabilities.userManagement && <td><button type="button" className="user-toggle" onClick={() => void toggleUser(user.id, user.active)}>{user.active ? 'إيقاف' : 'تفعيل'}</button></td>}</tr>)}{filteredUsers.length === 0 && <tr><td colSpan={data.capabilities.userManagement ? 7 : 6}>لا توجد حسابات مطابقة.</td></tr>}</tbody></table></div>
    </section>}

    {data.capabilities.users && <section className="backend-card">
      <div className="backend-section-head"><div><h2>منح صلاحية مؤقتة</h2><p>تبدأ وتنتهي تلقائيًا في الوقت المحدد، ويمكن إلغاؤها فورًا مع تسجيل السبب.</p></div></div>
      {data.users.length > 0 && data.grantablePermissions.length > 0 ? <>
        <form className="backend-form-grid grant-form" onSubmit={createGrant}>
          <label>المستخدم<select required value={grantUserId} onChange={event => setGrantUserId(event.target.value)}>{data.users.map(user => <option key={user.id} value={user.id}>{user.displayName} (@{user.username})</option>)}</select></label>
          <label>الصلاحية<select required value={grantPermission} onChange={event => setGrantPermission(event.target.value)}>{data.grantablePermissions.map(permission => <option key={permission} value={permission}>{permission}</option>)}</select></label>
          <label>تبدأ في<input type="datetime-local" required value={grantStartsAt} onChange={event => setGrantStartsAt(event.target.value)} /></label>
          <label>تنتهي في<input type="datetime-local" required value={grantExpiresAt} onChange={event => setGrantExpiresAt(event.target.value)} /></label>
          <label className="grant-note">سبب / ملاحظة<input required maxLength={1000} value={grantNote} onChange={event => setGrantNote(event.target.value)} placeholder="مثال: تغطية مناوبة لمدة يوم" /></label>
          <button className="backend-primary" type="submit" disabled={savingGrant}>{savingGrant ? 'جارٍ التسجيل...' : 'منح الصلاحية المؤقتة'}</button>
        </form>
        <div className="backend-table-wrap"><table><thead><tr><th>المستخدم</th><th>الصلاحية</th><th>البداية</th><th>الانتهاء</th><th>الحالة</th><th>ملاحظة</th><th>إجراء</th></tr></thead><tbody>
          {data.users.flatMap(user => user.grants.map(grant => ({ user, grant }))).map(({ user, grant }) => <tr key={grant.id}><td>{user.displayName}</td><td dir="ltr">{grant.permission}</td><td>{new Date(grant.startsAt).toLocaleString('en-GB')}</td><td>{new Date(grant.expiresAt).toLocaleString('en-GB')}</td><td><span className={grant.active ? 'backend-active' : 'backend-inactive'}>{grant.active ? 'سارية' : 'غير سارية'}</span></td><td>{grant.note || '—'}</td><td><button type="button" className="user-toggle" onClick={() => void revokeGrant(grant.id)}>إلغاء المنحة</button></td></tr>)}
          {!data.users.some(user => user.grants.length > 0) && <tr><td colSpan={7}>لا توجد منح مسجلة.</td></tr>}
        </tbody></table></div>
      </> : <p className="backend-empty">لا توجد حسابات أو صلاحيات قابلة للمنح ضمن نطاق صلاحياتك.</p>}
    </section>}

    {data.capabilities.audit && <section className="backend-card">
      <div className="backend-section-head"><div><h2>آخر نشاط</h2><p>آخر العمليات المسجلة في سجل التدقيق.</p></div></div>
      <div className="backend-table-wrap"><table><thead><tr><th>العملية</th><th>النوع</th><th>المستخدم</th><th>الوقت</th></tr></thead><tbody>{data.activity.length ? data.activity.map((item, index) => <tr key={`${item.createdAt}-${index}`}><td>{item.action}</td><td>{item.entityType}</td><td>{item.username || 'النظام'}</td><td>{new Date(item.createdAt).toLocaleString('en-GB')}</td></tr>) : <tr><td colSpan={4}>لا يوجد نشاط مسجل بعد.</td></tr>}</tbody></table></div>
    </section>}

    <section className="backend-card backend-notice"><h2>معلومات مهمة</h2><p>النسخ الاحتياطي يتم من خادم PostgreSQL نفسه. لا تعرض DATABASE_URL أو SESSION_SECRET داخل هذه الصفحة، واستخدم مدير أسرار عند النشر.</p></section>
  </main>;
}
