'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import DeviceManagement, { DeviceSummary } from '@/features/admin-license/device-management';
import { useDeviceManagement } from '@/features/admin-license/use-device-management';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  KeyRound,
  Laptop,
  Monitor,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Zap,
} from 'lucide-react';

export type AdminLicenseTab = 'devices' | 'quick' | 'manual' | 'generator';

export type AdminLicenseState = {
  enforcement: 'off' | 'required';
  enforcementLockedByEnv?: boolean;
  status: 'configuration_required' | 'not_activated' | 'active' | 'expired' | 'invalid' | 'wrong_instance';
  installationId: string;
  fingerprint: string | null;
  publicKeyConfigured: boolean;
  instanceSecretConfigured: boolean;
  activationPresent: boolean;
  canIssue?: boolean;
  license: null | { licenseId: string; issuedAt: number; expiresAt: number };
};

type State = AdminLicenseState;

const labels: Record<State['status'], { title: string; color: string; desc: string }> = {
  configuration_required: {
    title: 'إعداد الخادم ناقص',
    color: '#e11d48',
    desc: 'يرجى مراجعة إعدادات المفاتيح على الخادم.',
  },
  not_activated: {
    title: 'النسخة غير مفعّلة',
    color: '#92400e',
    desc: 'النسخة الحالية بحاجة إلى تفعيل لبدء العمل بشكل رسمي.',
  },
  active: {
    title: 'النسخة مفعّلة وسارية',
    color: '#047857',
    desc: 'الترخيص يعمل بصورة طبيعية ومحمي على الخادم.',
  },
  expired: {
    title: 'انتهت صلاحية الترخيص',
    color: '#dc2626',
    desc: 'يرجى تجديد الترخيص لمواصلة استخدام النظام.',
  },
  invalid: {
    title: 'كود التفعيل غير صالح',
    color: '#dc2626',
    desc: 'الكود المدخل لا يتطابق مع مفاتيح النظام أو تالف.',
  },
  wrong_instance: {
    title: 'الترخيص يخص نسخة أخرى',
    color: '#92400e',
    desc: 'الكود مخصص لبصمة تثبيت أخرى ولا يعمل على هذا الجهاز.',
  },
};

export default function AdminLicensePanel({
  onStateChange,
  refreshSignal = 0,
  requestedTab = null,
}: {
  onStateChange?: (state: AdminLicenseState) => void;
  refreshSignal?: number;
  requestedTab?: { tab: AdminLicenseTab; seq: number } | null;
} = {}) {
  const [state, setState] = useState<State | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);
  const [copiedGeneratedCode, setCopiedGeneratedCode] = useState(false);

  // Quick Activation state
  const [quickDuration, setQuickDuration] = useState<number>(365);

  // Code Generator state
  const [genFingerprint, setGenFingerprint] = useState('');
  const [genDuration, setGenDuration] = useState<number>(365);
  const [generatedResult, setGeneratedResult] = useState<string | null>(null);

  const deviceManager = useDeviceManagement();

  // Active tab inside license panel
  const [activeTab, setActiveTab] = useState<AdminLicenseTab>('devices');
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  function applyState(next: State) {
    setState(next);
    if (next.fingerprint) {
      setGenFingerprint(current => current || next.fingerprint || '');
    }
    onStateChangeRef.current?.(next);
  }

  async function load(silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const licRes = await fetch('/api/admin/license', { credentials: 'include', cache: 'no-store' });

      const payload = await licRes.json().catch(() => ({}));
      if (!licRes.ok) throw new Error(payload.error || 'تعذر تحميل حالة الترخيص.');
      applyState(payload as State);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحميل حالة الترخيص.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (refreshSignal > 0) {
      void load(true);
    }
  }, [refreshSignal]);

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  async function handleQuickActivate(durationOverride?: number) {
    const durationDays = typeof durationOverride === 'number' ? durationOverride : quickDuration;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'quick_activate', durationDays }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر تفعيل الترخيص.');
      applyState(payload as State);
      setNotice('🎉 تم تفعيل نسخة النظام بنجاح وبشكل فوري!');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء التفعيل السريع.');
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateCode(event: React.FormEvent) {
    event.preventDefault();
    if (!genFingerprint.trim()) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          fingerprint: genFingerprint.trim(),
          durationDays: genDuration,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر توليد كود التفعيل.');
      setGeneratedResult(payload.code);
      setNotice('تم إصدار كود التفعيل الموقّع بنجاح.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء توليد الكود.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnforcement() {
    if (!state) return;
    const nextMode = state.enforcement === 'required' ? 'off' : 'required';
    const confirmMsg =
      nextMode === 'required'
        ? 'هل تريد تفعيل فرض ترخيص الخادم؟ سيتم منع المستخدمين من الدخول ما لم تكن النسخة مفعّلة.'
        : 'هل تريد إلغاء فرض ترخيص الخادم؟';
    if (!window.confirm(confirmMsg)) return;

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_enforcement', enforcement: nextMode }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر تحديث إعداد فرض الترخيص.');
      applyState(payload as State);
      setNotice(nextMode === 'required' ? 'تم تفعيل فرض الترخيص بنجاح.' : 'تم إيقاف فرض الترخيص.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء تغيير وضع الفرض.');
    } finally {
      setSaving(false);
    }
  }

  async function handleManualActivate(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim()) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'activate', code: code.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر التحقق من كود التفعيل.');
      applyState(payload as State);
      setCode('');
      setNotice('تم التحقق من كود التفعيل وتسجيله بنجاح!');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر التحقق من كود التفعيل.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    if (
      !window.confirm(
        'تحذير: سيتم مسح التفعيل الحالي من هذا الجهاز. إذا كان فرض الترخيص مفعلاً، ستتوقف العمليات حتى إدخال ترخيص جديد. هل تريد المتابعة؟'
      )
    )
      return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/license', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر مسح التفعيل.');
      applyState(payload as State);
      setNotice('تم مسح كود التفعيل بنجاح.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر مسح التفعيل.');
    } finally {
      setSaving(false);
    }
  }

  async function copyFingerprint() {
    if (!state?.fingerprint) return;
    try {
      await navigator.clipboard.writeText(state.fingerprint);
      setCopiedFingerprint(true);
      setTimeout(() => setCopiedFingerprint(false), 2000);
    } catch {
      setError('تعذر النسخ التلقائي، يمكنك تحديد النص ونسخه.');
    }
  }

  async function copyGeneratedCode() {
    if (!generatedResult) return;
    try {
      await navigator.clipboard.writeText(generatedResult);
      setCopiedGeneratedCode(true);
      setTimeout(() => setCopiedGeneratedCode(false), 2000);
    } catch {
      setError('تعذر النسخ التلقائي.');
    }
  }

  // Calculate days remaining
  const daysRemaining = useMemo(() => {
    if (!state?.license?.expiresAt) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const diffDays = Math.ceil((state.license.expiresAt - nowSec) / 86400);
    return diffDays;
  }, [state]);

  const currentStatus = state ? labels[state.status] : labels.not_activated;

  return (
    <section className="backend-card admin-license-panel" id="license" dir="rtl" style={{ borderTop: '4px solid var(--accent, #38bdf8)' }}>
      {/* Header */}
      <div className="backend-section-head" style={{ marginBottom: '1.25rem' }}>
        <div>
          <span className="backend-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--accent, #38bdf8)', fontWeight: 'bold' }}>
            <ShieldCheck size={16} /> إدارة التراخيص وتفعيل الأجهزة
          </span>
          <h2 style={{ margin: '0.25rem 0', fontSize: '1.4rem', fontWeight: 800 }}>حالة ترخيص النظام والأجهزة</h2>
          <p style={{ margin: 0, color: 'var(--muted, #94a3b8)', fontSize: '0.9rem' }}>
            تحكم كامل في تفعيل الخادم، وإصدار التراخيص، واعتماد متصفحات الكاشير والأجهزة المتصلة.
          </p>
        </div>
        <div className="backend-section-actions" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => { void load(); void deviceManager.reload(); }}
            disabled={loading || saving}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', borderRadius: '8px', cursor: 'pointer' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      {loading && <p role="status" style={{ padding: '1rem', color: 'var(--muted, #94a3b8)' }}>جارٍ فحص حالة الترخيص والمفاتيح والأجهزة…</p>}

      {!loading && !state && error && <div className="backend-inline-error" role="alert"><AlertTriangle size={18} /> {error}<button type="button" onClick={() => void load()}>إعادة المحاولة</button></div>}

      {!loading && state && (
        <>
          {error && (
            <div className="backend-inline-error" role="alert" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', borderRadius: '8px', marginBottom: '1rem' }}>
              <AlertTriangle size={18} /> {error}
            </div>
          )}
          {notice && (
            <div className="backend-inline-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', borderRadius: '8px', marginBottom: '1rem' }}>
              <CheckCircle2 size={18} /> {notice}
            </div>
          )}

          {/* Status Hero Card */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            {/* Server Status */}
            <div
              style={{
                backgroundColor: state.status === 'active' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                border: `1px solid ${state.status === 'active' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                borderRadius: '12px',
                padding: '1.25rem',
                position: 'relative',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--muted, #94a3b8)', fontWeight: 600 }}>ترخيص الخادم الرئيسي:</span>
                <span
                  style={{
                    backgroundColor: currentStatus.color,
                    color: '#fff',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '20px',
                    fontSize: '0.78rem',
                    fontWeight: 'bold',
                  }}
                >
                  {currentStatus.title}
                </span>
              </div>
              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.2rem', color: 'var(--text, #f8fafc)' }}>
                {state.license ? 'الخادم يعمل برخصة رقمية نشطة' : 'الخادم بانتظار التفعيل'}
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted, #94a3b8)', lineHeight: 1.4 }}>
                {currentStatus.desc}
              </p>
              {state.license && (
                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(148, 163, 184, 0.2)', fontSize: '0.82rem', display: 'grid', gap: '0.35rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--muted, #94a3b8)' }}>معرف الترخيص:</span>
                    <span style={{ fontFamily: 'monospace', direction: 'ltr' }}>{state.license.licenseId}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--muted, #94a3b8)' }}>الصلاحية المتبقية:</span>
                    <strong style={{ color: daysRemaining != null && daysRemaining <= 7 ? '#f59e0b' : '#10b981' }}>
                      {daysRemaining != null ? (daysRemaining > 0 ? `${daysRemaining} يوم` : 'منتهي الصلاحية') : 'ترخيص دائم'}
                    </strong>
                  </div>
                </div>
              )}
              <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                {state.status !== 'active' && state.canIssue !== false && (
                  <button
                    type="button"
                    onClick={() => void handleQuickActivate(365)}
                    disabled={saving}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      padding: '0.42rem 0.9rem',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#d97706',
                      color: '#ffffff',
                      cursor: saving ? 'wait' : 'pointer',
                    }}
                  >
                    <Zap size={14} /> {saving ? 'جارٍ التفعيل…' : 'تفعيل فوري الآن (سنة)'}
                  </button>
                )}
                {state.status !== 'active' && state.canIssue === false && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('manual')}
                    disabled={saving}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      padding: '0.42rem 0.9rem',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#d97706',
                      color: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <KeyRound size={14} /> إدخال كود التفعيل يدوياً
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleEnforcement}
                  disabled={saving || Boolean(state.enforcementLockedByEnv)}
                  style={{
                    fontSize: '0.78rem',
                    padding: '0.35rem 0.65rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border, rgba(148, 163, 184, 0.3))',
                    backgroundColor: state.enforcement === 'required' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    color: 'var(--text, inherit)',
                    cursor: state.enforcementLockedByEnv ? 'not-allowed' : 'pointer',
                    opacity: state.enforcementLockedByEnv ? 0.65 : 1,
                  }}
                  title={state.enforcementLockedByEnv ? 'تم تثبيت وضع الفرض عبر متغير البيئة LICENSE_ENFORCEMENT على الخادم' : 'التحكم في إلزامية الترخيص لمنع أو السماح بالدخول'}
                >
                  {state.enforcement === 'required' ? '🔒 فرض الترخيص: مفعل (انقر للتعطيل)' : '🔓 فرض الترخيص: معطل (انقر للفرض)'}
                </button>
                {state.enforcementLockedByEnv && (
                  <small style={{ color: '#f59e0b', fontSize: '0.75rem' }}>
                    مقفل عبر متغير البيئة LICENSE_ENFORCEMENT على الخادم
                  </small>
                )}
                {state.license && (
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={saving}
                    style={{
                      fontSize: '0.78rem',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid rgba(239, 68, 68, 0.4)',
                      backgroundColor: 'transparent',
                      color: '#ef4444',
                      cursor: 'pointer',
                    }}
                  >
                    حذف الترخيص الحالي
                  </button>
                )}
              </div>
            </div>

            <DeviceSummary manager={deviceManager} />
          </div>

          {/* Navigation Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              borderBottom: '2px solid var(--line, rgba(59, 130, 246, 0.2))',
              marginBottom: '1.25rem',
              overflowX: 'auto',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('devices')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.1rem',
                border: 'none',
                borderBottom: activeTab === 'devices' ? '3px solid var(--accent, #0369a1)' : '3px solid transparent',
                backgroundColor: 'transparent',
                fontWeight: activeTab === 'devices' ? 800 : 500,
                color: activeTab === 'devices' ? 'var(--accent, #0369a1)' : 'var(--muted, #94a3b8)',
                cursor: 'pointer',
                fontSize: '0.95rem',
              }}
            >
              <Laptop size={18} />
              📱 تراخيص الأجهزة والمتصفحات
              {(deviceManager.data?.pendingCount ?? 0) > 0 && (
                <span
                  style={{
                    backgroundColor: '#e11d48',
                    color: '#fff',
                    borderRadius: '10px',
                    padding: '0.1rem 0.45rem',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                  }}
                >
                  {(deviceManager.data?.pendingCount ?? 0)} جديد
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('quick')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.1rem',
                border: 'none',
                borderBottom: activeTab === 'quick' ? '3px solid var(--accent, #38bdf8)' : '3px solid transparent',
                backgroundColor: 'transparent',
                fontWeight: activeTab === 'quick' ? 700 : 500,
                color: activeTab === 'quick' ? 'var(--accent, #38bdf8)' : 'var(--muted, #94a3b8)',
                cursor: 'pointer',
                fontSize: '0.95rem',
              }}
            >
              <Zap size={16} /> تفعيل الخادم بنقرة واحدة
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('generator')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.1rem',
                border: 'none',
                borderBottom: activeTab === 'generator' ? '3px solid var(--accent, #38bdf8)' : '3px solid transparent',
                backgroundColor: 'transparent',
                fontWeight: activeTab === 'generator' ? 700 : 500,
                color: activeTab === 'generator' ? 'var(--accent, #38bdf8)' : 'var(--muted, #94a3b8)',
                cursor: 'pointer',
                fontSize: '0.95rem',
              }}
            >
              <Sparkles size={16} /> توليد كود لعميل / خادم خارجي
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.1rem',
                border: 'none',
                borderBottom: activeTab === 'manual' ? '3px solid var(--accent, #38bdf8)' : '3px solid transparent',
                backgroundColor: 'transparent',
                fontWeight: activeTab === 'manual' ? 700 : 500,
                color: activeTab === 'manual' ? 'var(--accent, #38bdf8)' : 'var(--muted, #94a3b8)',
                cursor: 'pointer',
                fontSize: '0.95rem',
              }}
            >
              <KeyRound size={16} /> إدخال كود يدوي
            </button>
          </div>

          {activeTab === 'devices' && <DeviceManagement manager={deviceManager} />}

          {/* TAB 2: Quick One-Click Server Activation */}
          {activeTab === 'quick' && (
            <div className="admin-license-box" style={{ padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Zap size={18} color="#eab308" /> تفعيل ترخيص الخادم بنقرة واحدة
              </h3>
              <p style={{ margin: '0 0 1rem 0', color: 'var(--muted, #94a3b8)', fontSize: '0.88rem' }}>
                يقوم الخادم بتوليد ترخيص رقمي موقّع وتفعيله فوراً على قاعدة البيانات الحالية دون الحاجة لأي أوامر طرفية أو ملفات.
              </p>

              {state.canIssue === false && (
                <div className="backend-inline-error" role="alert" style={{ marginBottom: '1rem' }}>
                  <AlertTriangle size={16} /> التفعيل السريع غير مهيأ بعد: يلزم ضبط المفتاح الخاص <code>LICENSE_PRIVATE_KEY_PEM</code> على الخادم، أو استخدام تبويب «إدخال كود يدوي».
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 600 }}>
                  مدة التفعيل:
                  <select
                    value={quickDuration}
                    onChange={e => setQuickDuration(Number(e.target.value))}
                    disabled={saving || state.canIssue === false}
                    className="device-select"
                    style={{ padding: '0.45rem 0.85rem', fontWeight: 600 }}
                  >
                    <option value={1}>يوم واحد (24 ساعة / تجربة سريعة)</option>
                    <option value={7}>أسبوع واحد (7 أيام / تجربة)</option>
                    <option value={30}>شهر تجريبي (30 يوم)</option>
                    <option value={90}>3 أشهر (90 يوم)</option>
                    <option value={180}>6 أشهر (نصف سنة)</option>
                    <option value={365}>سنة كاملة (365 يوم)</option>
                    <option value={730}>سنتان (730 يوم)</option>
                    <option value={36500}>ترخيص دائم (مدى الحياة)</option>
                  </select>
                </label>

                <button
                  type="button"
                  className="backend-primary"
                  onClick={() => void handleQuickActivate()}
                  disabled={saving || state.canIssue === false}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.6rem 1.4rem',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    backgroundColor: '#104b60',
                    color: '#ffffff',
                    border: 'none',
                  }}
                >
                  <Sparkles size={16} /> {saving ? 'جارٍ التفعيل…' : 'تفعيل الخادم فوراً الآن'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: External Code Generator */}
          {activeTab === 'generator' && (
            <div className="admin-license-box" style={{ padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Sparkles size={18} color="#0284c7" /> مولّد أكواد التفعيل لعميل / خادم خارجي
              </h3>
              <p style={{ margin: '0 0 1rem 0', color: 'var(--muted, #94a3b8)', fontSize: '0.88rem' }}>
                استخدم هذا القسم إذا أرسل لك عميل بصمة تثبيته، وتريد إصدار كود تفعيل موقّع له لإرساله عبر واتساب.
              </p>

              {state.canIssue === false && (
                <div className="backend-inline-error" role="alert" style={{ marginBottom: '1rem' }}>
                  <AlertTriangle size={16} /> مولّد الأكواد يتطلب ضبط المفتاح الخاص <code>LICENSE_PRIVATE_KEY_PEM</code> على الخادم.
                </div>
              )}

              <form onSubmit={handleGenerateCode} style={{ display: 'grid', gap: '1rem', maxWidth: '640px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                    بصمة تثبيت العميل (Client Fingerprint):
                  </label>
                  <input
                    type="text"
                    value={genFingerprint}
                    onChange={e => setGenFingerprint(e.target.value)}
                    placeholder="ألصق بصمة التثبيت الخاصة بالعميل هنا…"
                    dir="ltr"
                    required
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '6px',
                      border: '1px solid var(--line)',
                      backgroundColor: 'var(--control-bg)',
                      color: 'var(--text)',
                      fontFamily: 'Consolas, monospace',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 600 }}>
                    المدة:
                    <select
                      value={genDuration}
                      onChange={e => setGenDuration(Number(e.target.value))}
                      className="device-select"
                      style={{ padding: '0.45rem 0.85rem', fontWeight: 600 }}
                    >
                      <option value={1}>يوم واحد (24 ساعة)</option>
                      <option value={7}>أسبوع واحد (7 أيام)</option>
                      <option value={30}>30 يومًا</option>
                      <option value={90}>90 يومًا</option>
                      <option value={180}>180 يومًا (نصف سنة)</option>
                      <option value={365}>365 يومًا (سنة)</option>
                      <option value={730}>سنتان</option>
                      <option value={36500}>ترخيص دائم (مدى الحياة)</option>
                    </select>
                  </label>

                  <button
                    type="submit"
                    disabled={saving || state.canIssue === false || !genFingerprint.trim()}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.55rem 1.25rem',
                      borderRadius: '8px',
                      backgroundColor: '#0369a1',
                      color: '#ffffff',
                      border: 'none',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Sparkles size={16} /> توليد كود التفعيل
                  </button>
                </div>
              </form>

              {generatedResult && (
                <div className="admin-license-box" style={{ marginTop: '1.25rem', padding: '1rem', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <strong style={{ fontSize: '0.9rem', color: 'var(--state-success-text, #16a34a)' }}>الكود الموقّع جاهز للإرسال:</strong>
                    <button
                      type="button"
                      onClick={() => void copyGeneratedCode()}
                      className="device-btn"
                    >
                      {copiedGeneratedCode ? <CheckCircle2 size={14} color="#16a34a" /> : <Copy size={14} />}
                      {copiedGeneratedCode ? 'تم النسخ!' : 'نسخ الكود'}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={generatedResult}
                    dir="ltr"
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      borderRadius: '6px',
                      border: '1px solid var(--line)',
                      backgroundColor: 'var(--control-bg)',
                      color: 'var(--text)',
                      fontFamily: 'Consolas, monospace',
                      fontSize: '0.8rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Manual Code Input */}
          {activeTab === 'manual' && (
            <div className="admin-license-box" style={{ padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <KeyRound size={18} color="#104b60" /> إدخال كود تفعيل موقّع يدوياً
              </h3>
              <form onSubmit={handleManualActivate}>
                <textarea
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  placeholder="ألصق كود التفعيل الموقّع هنا…"
                  dir="ltr"
                  rows={3}
                  required
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: '8px',
                    border: '1px solid var(--line)',
                    backgroundColor: 'var(--control-bg)',
                    color: 'var(--text)',
                    fontFamily: 'Consolas, monospace',
                    fontSize: '0.85rem',
                    boxSizing: 'border-box',
                    marginBottom: '1rem',
                  }}
                />
                <button
                  type="submit"
                  className="backend-primary"
                  disabled={saving || !code.trim()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.6rem 1.4rem',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 700,
                  }}
                >
                  <KeyRound size={17} />
                  {saving ? 'جارٍ التحقق…' : 'تحقق وفعّل النسخة'}
                </button>
              </form>
            </div>
          )}

          {/* Installation Info Footer */}
          <div className="admin-license-box" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem', padding: '1rem', borderRadius: '10px', fontSize: '0.85rem' }}>
            <div>
              <span style={{ color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>بصمة تثبيت الخادم (Server Fingerprint):</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <code dir="ltr" className="device-code">
                  {state.fingerprint || 'غير متوفرة'}
                </code>
                <button
                  type="button"
                  onClick={() => void copyFingerprint()}
                  className="device-btn"
                  style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                >
                  <Copy size={13} /> {copiedFingerprint ? 'تم النسخ' : 'نسخ'}
                </button>
              </div>
            </div>

            <div>
              <span style={{ color: 'var(--muted)', display: 'block', marginBottom: '0.25rem' }}>معرّف التثبيت (Installation UUID):</span>
              <code dir="ltr" className="device-code">
                {state.installationId}
              </code>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
