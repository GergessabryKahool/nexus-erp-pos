'use client';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { serverApi } from '@/lib/client-api';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';
import {
  ShieldCheck,
  Clock,
  Laptop,
  Building2,
  Calendar,
  CheckCircle,
  Copy,
  Check,
  Sparkles,
  KeyRound,
  Eye,
  EyeOff,
  UserCheck,
  AlertCircle
} from 'lucide-react';

export type AccountData = {
  username: string;
  displayName: string;
  email: string | null;
  roleTitle?: string;
  roleCode?: string;
  branchName?: string;
  isSystemAdmin?: boolean;
  permissions?: string[];
  deviceSubscription?: {
    deviceFingerprint: string;
    deviceName: string;
    browser: string | null;
    os: string | null;
    ipAddress: string | null;
    status: string;
    durationDays: number;
    activatedAt: string | null;
    expiresAt: string | null;
    isLifetime: boolean;
    daysRemaining: number | null;
  } | null;
  systemLicense?: {
    status: string;
    enforcement: string;
    expiresAt: string | null;
    isLifetime: boolean;
  };
};

export default function ServerAccount({ lang }: { lang: 'ar' | 'en' }) {
  const ar = lang === 'ar';
  const [accountData, setAccountData] = useState<AccountData | null>(null);
  const [form, setForm] = useState({
    username: '',
    displayName: '',
    email: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showPasswords, setShowPasswords] = useState(false);
  const [hasAvatar, setHasAvatar] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [avatarImageFailed, setAvatarImageFailed] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [accountLoading, setAccountLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const arRef = useRef(ar);
  useEffect(() => { arRef.current = ar; }, [ar]);

  useEffect(() => {
    let current = true;
    setAccountLoading(true);
    setError('');
    serverApi<AccountData>('/api/account?extended=1')
      .then(data => {
        if (current) {
          setAccountData(data);
          setForm(value => ({
            ...value,
            username: data.username,
            displayName: data.displayName,
            email: data.email || ''
          }));
          setLoaded(true);
        }
      })
      .catch(cause => {
        if (current) {
          setError(cause instanceof Error ? cause.message : (arRef.current ? 'تعذر تحميل بيانات الحساب.' : 'Could not load your account.'));
        }
      })
      .finally(() => {
        if (current) setAccountLoading(false);
      });

    fetch('/api/account/avatar', { method: 'HEAD', credentials: 'include', cache: 'no-store' })
      .then(response => {
        if (current) setHasAvatar(response.ok);
      })
      .catch(() => {
        if (current) setHasAvatar(false);
      });

    return () => {
      current = false;
    };
  }, [loadAttempt]);

  async function copyFingerprint(code: string) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedFingerprint(true);
      setTimeout(() => setCopiedFingerprint(false), 2000);
    } catch {
      // ignore clipboard error
    }
  }

  async function changeAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(ar ? 'اختر صورة PNG أو JPEG أو WebP.' : 'Choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 750_000) {
      setError(ar ? 'حجم الصورة يجب ألا يتجاوز 750 كيلوبايت.' : 'Image must be 750 KB or smaller.');
      return;
    }
    setAvatarBusy(true);
    setError('');
    setNotice('');
    try {
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error(ar ? 'تعذر قراءة الصورة.' : 'Could not read the image.'));
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error(ar ? 'تعذر قراءة الصورة.' : 'Could not read the image.')));
        reader.readAsDataURL(file);
      });
      setAvatarPreview(imageDataUrl);
      setAvatarImageFailed(false);
      await serverApi('/api/account/avatar', { method: 'POST', body: JSON.stringify({ imageDataUrl }) });
      setAvatarPreview('');
      setHasAvatar(true);
      setAvatarVersion(Date.now());
      window.dispatchEvent(new Event('gerges-avatar-refresh'));
      setNotice(ar ? 'تم تحديث صورة الحساب.' : 'Profile photo updated.');
    } catch (cause) {
      setAvatarPreview('');
      setError(cause instanceof Error ? cause.message : 'Image upload failed.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removeAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setError('');
    setNotice('');
    try {
      await serverApi('/api/account/avatar', { method: 'DELETE' });
      setHasAvatar(false);
      setAvatarPreview('');
      setAvatarImageFailed(false);
      setAvatarVersion(Date.now());
      window.dispatchEvent(new Event('gerges-avatar-refresh'));
      setNotice(ar ? 'تم حذف صورة الحساب.' : 'Profile photo removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove the photo.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (form.newPassword !== form.confirmPassword) {
      setError(ar ? 'تأكيد كلمة المرور غير مطابق.' : 'The password confirmation does not match.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await serverApi<{ account: { username: string; displayName: string; email: string | null } }>('/api/account', {
        method: 'PATCH',
        body: JSON.stringify(form)
      });
      setForm(value => ({
        ...value,
        username: result.account.username,
        displayName: result.account.displayName,
        email: result.account.email || '',
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
      }));
      setShowPasswords(false);
      setNotice(
        ar
          ? 'تم حفظ بيانات الحساب في النظام. كلمة المرور الجديدة تُستخدم في الدخول القادم، وجلسة العمل الحالية مستمرة.'
          : 'Changes saved. Your current session stays active.'
      );
      window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  const photoUrl = `/api/account/avatar?v=${avatarVersion}`;
  const devSub = accountData?.deviceSubscription;
  const sysLic = accountData?.systemLicense;

  const durationLabel = devSub?.durationDays
    ? devSub.durationDays === 365
      ? (ar ? 'سنة كاملة (365 يوم)' : '1 Full Year (365 days)')
      : devSub.durationDays === 30
      ? (ar ? 'شهر (30 يوم)' : '1 Month (30 days)')
      : devSub.durationDays === 90
      ? (ar ? '3 شهور (90 يوم)' : '3 Months (90 days)')
      : devSub.durationDays === 7
      ? (ar ? 'أسبوع (7 أيام)' : '1 Week (7 days)')
      : `${devSub.durationDays} ${ar ? 'يوم' : 'days'}`
    : (ar ? 'غير محدد' : 'Custom');

  return (
    <div className="page">
      <div className="page-title">
        <div>
          <div className="trail">{ar ? 'الإعدادات / الحساب' : 'Settings / Account'}</div>
          <h1>{ar ? 'الملف الشخصي والاشتراك' : 'Profile & Subscription'}</h1>
          <p>{ar ? 'بيانات الحساب، المسمى الوظيفي والصلاحيات، وتفاصيل صلاحية الجهاز والاشتراك.' : 'Account identity, role title, device validity and subscription details.'}</p>
        </div>
      </div>

      {error && <p className="server-error" role="alert">{error}</p>}
      {notice && <p className="server-success" role="status">{notice}</p>}
      {accountLoading && <p role="status">{ar ? 'جارٍ تحميل بيانات الحساب…' : 'Loading account details…'}</p>}
      {!accountLoading && !loaded && (
        <button type="button" className="device-btn" onClick={() => setLoadAttempt(value => value + 1)}>
          {ar ? 'إعادة تحميل الحساب' : 'Retry loading account'}
        </button>
      )}

      {loaded && accountData && (
        <>
          {/* User Profile & Role Banner */}
          <div className="account-profile-hero">
            <div className="account-hero-avatar">
              <div className="account-avatar-preview">
                {avatarPreview || (hasAvatar && !avatarImageFailed) ? (
                  <img
                    src={avatarPreview || photoUrl}
                    alt={ar ? 'صورة الحساب' : 'Profile photo'}
                    onError={() => setAvatarImageFailed(true)}
                    onLoad={() => setAvatarImageFailed(false)}
                  />
                ) : (
                  <span aria-hidden="true">{form.displayName.trim().slice(0, 2) || form.username.slice(0, 2) || '?'}</span>
                )}
              </div>
            </div>

            <div className="account-hero-info">
              <h2 className="account-hero-name">{form.displayName || form.username}</h2>
              <div className="account-hero-meta">
                <span className={`account-role-badge ${
                  accountData.roleCode === 'SYSTEM_ADMIN' ? 'admin' :
                  accountData.roleCode === 'SUPERVISOR' ? 'moderator' :
                  accountData.roleCode === 'ACCOUNTANT' ? 'accountant' :
                  accountData.roleCode === 'CASHIER' ? 'cashier' :
                  accountData.roleCode === 'INVENTORY_MANAGER' ? 'inventory' : ''
                }`}>
                  <ShieldCheck size={14} />
                  <span>{accountData.roleTitle || (ar ? 'عضو بالفريق' : 'Team Member')}</span>
                </span>
                <span className="account-branch-badge">
                  <Building2 size={13} />
                  <span>{accountData.branchName || (ar ? 'كل الفروع' : 'All Branches')}</span>
                </span>
                <small style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>
                  @{form.username}
                </small>
              </div>
            </div>

            <div className="account-avatar-controls" style={{ marginInlineStart: 'auto' }}>
              <div className="page-actions" style={{ margin: 0 }}>
                <label className="file-picker" style={{ padding: '6px 12px', fontSize: 12 }}>
                  {avatarBusy ? (ar ? 'جارٍ التحديث…' : 'Updating…') : (ar ? 'تغيير الصورة' : 'Change photo')}
                  <input type="file" accept="image/png,image/jpeg,image/webp" disabled={avatarBusy} onChange={event => void changeAvatar(event)} />
                </label>
                {hasAvatar && (
                  <button type="button" style={{ padding: '6px 12px', fontSize: 12 }} disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    {ar ? 'حذف' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Subscription & Device Validity Cards Section */}
          <section className="account-subscription-section" aria-label={ar ? 'تفاصيل الاشتراك والجهاز' : 'Subscription and Device'}>
            {/* Card 1: Device Subscription & Validity */}
            <div className="account-sub-card">
              <div className="account-sub-card-head">
                <div className="account-sub-card-title">
                  <Clock size={18} color="var(--primary)" />
                  <span>{ar ? 'صلاحية الاشتراك الحالي' : 'Current Subscription'}</span>
                </div>
                {devSub?.isLifetime ? (
                  <span className="account-days-pill ok">● {ar ? 'دائم مدى الحياة' : 'Lifetime'}</span>
                ) : devSub?.expiresAt ? (
                  (devSub.daysRemaining ?? 0) > 0 ? (
                    <span className="account-days-pill ok">● {ar ? 'اشتراك نشط' : 'Active'}</span>
                  ) : (
                    <span className="account-days-pill expired">● {ar ? 'منتهي الصلاحية' : 'Expired'}</span>
                  )
                ) : (
                  <span className="account-days-pill ok">● {ar ? 'معتمد' : 'Approved'}</span>
                )}
              </div>

              <div className="account-sub-card-body">
                {devSub?.isLifetime ? (
                  <>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'نوع الاشتراك' : 'Subscription Type'}</span>
                      <strong className="account-sub-val" style={{ color: 'var(--state-ok, #16a34a)' }}>
                        {ar ? 'اعتماد دائم غير مقيد بمدة (مدى الحياة)' : 'Permanent Unlimited Access (Lifetime)'}
                      </strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'المسمى الوظيفي' : 'Role Title'}</span>
                      <strong className="account-sub-val" style={{ color: 'var(--primary)' }}>{accountData.roleTitle}</strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'تاريخ التفعيل' : 'Activated On'}</span>
                      <span className="account-sub-val">
                        {devSub.activatedAt ? new Date(devSub.activatedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }) : (ar ? 'سابقاً' : 'Earlier')}
                      </span>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'تاريخ الانتهاء' : 'Expires On'}</span>
                      <span className="account-sub-val" style={{ color: 'var(--state-ok, #16a34a)', fontWeight: 700 }}>
                        {ar ? 'لا ينتهي (مدى الحياة)' : 'Never Expires (Lifetime)'}
                      </span>
                    </div>
                  </>
                ) : devSub?.expiresAt ? (
                  <>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'نوع الاشتراك' : 'Subscription Plan'}</span>
                      <strong className="account-sub-val">{durationLabel}</strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'المسمى الوظيفي' : 'Role Title'}</span>
                      <strong className="account-sub-val" style={{ color: 'var(--primary)' }}>{accountData.roleTitle}</strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'تاريخ التفعيل' : 'Activated On'}</span>
                      <span className="account-sub-val">
                        {devSub.activatedAt ? new Date(devSub.activatedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'}
                      </span>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'تاريخ انتهاء الاشتراك' : 'Expires On'}</span>
                      <strong className="account-sub-val" style={{ color: 'var(--primary)', fontWeight: 700 }}>
                        {new Date(devSub.expiresAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}
                      </strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'الوقت المتبقي' : 'Remaining Time'}</span>
                      {(devSub.daysRemaining ?? 0) > 0 ? (
                        <span className={`account-days-pill ${(devSub.daysRemaining ?? 0) <= 14 ? 'warn' : 'ok'}`}>
                          <Calendar size={12} />
                          <span>{devSub.daysRemaining} {ar ? 'يوم متبقي' : 'days left'}</span>
                        </span>
                      ) : (
                        <span className="account-days-pill expired">{ar ? 'انتهت الصلاحية' : 'Expired'}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'نوع الحساب' : 'Account Type'}</span>
                      <span className="account-sub-val" style={{ color: 'var(--state-ok, #16a34a)', fontWeight: 600 }}>
                        {ar ? 'حساب معتمد على الخادم' : 'Server Authorized Account'}
                      </span>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'المسمى الوظيفي' : 'Role Title'}</span>
                      <strong className="account-sub-val" style={{ color: 'var(--primary)' }}>{accountData.roleTitle}</strong>
                    </div>
                    <div className="account-sub-row">
                      <span className="account-sub-label">{ar ? 'حالة ترخيص النظام' : 'System License'}</span>
                      <span className="account-sub-val" style={{ color: 'var(--state-ok, #16a34a)' }}>
                        {sysLic?.isLifetime ? (ar ? 'ترخيص دائم مدى الحياة' : 'Lifetime System License') : sysLic?.expiresAt ? (ar ? `ينتهي في ${new Date(sysLic.expiresAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB')}` : `Expires ${new Date(sysLic.expiresAt).toLocaleDateString('en-GB')}`) : (ar ? 'مفعل وساري' : 'Active')}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Card 2: Authorized Device Information */}
            <div className="account-sub-card">
              <div className="account-sub-card-head">
                <div className="account-sub-card-title">
                  <Laptop size={18} color="var(--primary)" />
                  <span>{ar ? 'بيانات هذا الجهاز' : 'Active Device Details'}</span>
                </div>
                <span className="account-days-pill ok">● {ar ? 'متصل' : 'Connected'}</span>
              </div>

              <div className="account-sub-card-body">
                <div className="account-sub-row">
                  <span className="account-sub-label">{ar ? 'اسم الجهاز' : 'Device Name'}</span>
                  <strong className="account-sub-val">{devSub?.deviceName || (ar ? 'المتصفح الحالي' : 'Current Browser')}</strong>
                </div>
                <div className="account-sub-row">
                  <span className="account-sub-label">{ar ? 'النظام والمتصفح' : 'OS & Browser'}</span>
                  <span className="account-sub-val">{devSub?.browser || 'Browser'} • {devSub?.os || 'System'}</span>
                </div>
                <div className="account-sub-row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 6 }}>
                  <span className="account-sub-label">{ar ? 'بصمة الجهاز (Fingerprint)' : 'Device Fingerprint'}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                    <code dir="ltr" className="device-code" style={{ fontSize: '0.78rem', flex: 1, padding: '4px 8px' }}>
                      {devSub?.deviceFingerprint || '—'}
                    </code>
                    {devSub?.deviceFingerprint && (
                      <button
                        type="button"
                        className="device-btn"
                        onClick={() => void copyFingerprint(devSub.deviceFingerprint)}
                        title={ar ? 'نسخ البصمة' : 'Copy'}
                        aria-label="Copy fingerprint"
                      >
                        {copiedFingerprint ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: System Core License */}
            <div className="account-sub-card">
              <div className="account-sub-card-head">
                <div className="account-sub-card-title">
                  <Sparkles size={18} color="#d97706" />
                  <span>{ar ? 'ترخيص المنظومة الأساسي' : 'System License'}</span>
                </div>
                <span className="account-days-pill ok">● {ar ? 'مرخص' : 'Licensed'}</span>
              </div>

              <div className="account-sub-card-body">
                <div className="account-sub-row">
                  <span className="account-sub-label">{ar ? 'حالة ترخيص النظام' : 'License Status'}</span>
                  <strong className="account-sub-val" style={{ color: 'var(--state-ok, #16a34a)' }}>
                    {sysLic?.status === 'active' ? (ar ? 'مفعل ويعمل بشكل كامل' : 'Active & Licensed') : (ar ? 'غير مفعل' : 'Not Activated')}
                  </strong>
                </div>
                <div className="account-sub-row">
                  <span className="account-sub-label">{ar ? 'صلاحية الخادم' : 'Server Validity'}</span>
                  <span className="account-sub-val">
                    {sysLic?.isLifetime ? (ar ? 'ترخيص كامل دائم (Lifetime)' : 'Full Lifetime License') : sysLic?.expiresAt ? new Date(sysLic.expiresAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB') : (ar ? 'ساري' : 'Active')}
                  </span>
                </div>
                <div className="account-sub-row">
                  <span className="account-sub-label">{ar ? 'فرض حماية الأجهزة' : 'Device Enforcement'}</span>
                  <span className="account-sub-val">
                    {sysLic?.enforcement === 'required' ? (ar ? 'مفعّل (أمان عالي)' : 'Strict Enforcement') : (ar ? 'معطّل' : 'Disabled')}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Form for Password & Profile Edit */}
          <form className="card server-record-form" onSubmit={save} style={{ marginTop: 10 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.1rem', color: 'var(--text)' }}>
              {ar ? 'تعديل البيانات وكلمة المرور' : 'Account Details & Password'}
            </h3>
            <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: '0.88rem' }}>
              {ar
                ? `كلمة المرور الجديدة من ${MIN_PASSWORD_LENGTH} إلى ${MAX_PASSWORD_LENGTH} حرفًا. اترك حقول كلمة المرور فارغة إذا كنت تريد تعديل البيانات فقط.`
                : `New passwords contain ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH} characters. Leave password fields empty to update only profile.`}
            </p>

            <div className="form-grid">
              {(['displayName', 'email', 'currentPassword', 'newPassword', 'confirmPassword'] as const).map(key => (
                <label className="field" key={key}>
                  <span>
                    {
                      ({
                        displayName: ar ? 'الاسم الظاهر' : 'Display Name',
                        email: ar ? 'البريد الإلكتروني' : 'Email Address',
                        currentPassword: ar ? 'كلمة المرور الحالية (لتأكيد التغيير)' : 'Current password',
                        newPassword: ar ? 'كلمة مرور جديدة (اختياري)' : 'New password (optional)',
                        confirmPassword: ar ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password'
                      })[key]
                    }
                  </span>
                  <input
                    disabled={busy}
                    required={['displayName', 'email'].includes(key) || (key === 'confirmPassword' && Boolean(form.newPassword))}
                    type={key.includes('Password') ? (showPasswords ? 'text' : 'password') : key === 'email' ? 'email' : 'text'}
                    minLength={['newPassword', 'confirmPassword'].includes(key) ? MIN_PASSWORD_LENGTH : undefined}
                    maxLength={key === 'displayName' ? 150 : key === 'email' ? 254 : MAX_PASSWORD_LENGTH}
                    autoComplete={['newPassword', 'confirmPassword'].includes(key) ? 'new-password' : key === 'currentPassword' ? 'current-password' : undefined}
                    value={form[key]}
                    onChange={event => setForm({ ...form, [key]: event.target.value })}
                  />
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
              <label className="product-toggle" style={{ margin: 0, cursor: 'pointer' }}>
                <input type="checkbox" checked={showPasswords} disabled={busy} onChange={event => setShowPasswords(event.target.checked)} />
                <span>{ar ? 'إظهار كلمات المرور' : 'Show passwords'}</span>
              </label>

              <button className="primary" disabled={busy} type="submit">
                {busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ التغييرات' : 'Save changes')}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
