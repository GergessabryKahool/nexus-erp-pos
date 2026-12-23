'use client';

import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Laptop,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Interactive3DCard from '@/components/interactive-3d-card';
import { getDeviceIdentity } from '@/lib/client/device-fingerprint';

export type PreLoginLicenseState = {
  enforcement: 'off' | 'required';
  status: 'configuration_required' | 'not_activated' | 'active' | 'expired' | 'invalid' | 'wrong_instance';
  fingerprint: string | null;
  publicKeyConfigured: boolean;
  instanceSecretConfigured: boolean;
  expiresAt: number | null;
};

export type DeviceLicenseState = {
  authorized: boolean;
  status: 'pending' | 'active' | 'blocked' | 'expired';
  enforcement: 'off' | 'required';
  device: {
    id?: string;
    deviceFingerprint: string;
    deviceName: string;
    expiresAt: string | null;
  };
};

const statusLabel: Record<PreLoginLicenseState['status'], string> = {
  configuration_required: 'إعداد التفعيل على الخادم غير مكتمل',
  not_activated: 'نسخة النظام بحاجة إلى كود تفعيل',
  active: 'النسخة مفعّلة وجاهزة للعمل',
  expired: 'انتهت صلاحية كود التفعيل',
  invalid: 'كود التفعيل المدخل غير صالح',
  wrong_instance: 'كود التفعيل يخص جهازًا أو نسخة أخرى',
};

export default function PreLoginLicense({
  state,
  deviceState,
  onActivated,
}: {
  state: PreLoginLicenseState;
  deviceState?: DeviceLicenseState | null;
  onActivated: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingDevice, setCheckingDevice] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const reduceMotion = useReducedMotion();

  const isDevicePending = Boolean(deviceState && deviceState.enforcement === 'required' && !deviceState.authorized);
  const canActivate = Boolean(state.fingerprint && state.publicKeyConfigured && state.instanceSecretConfigured);

  async function submitSystemCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canActivate || !code.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/license', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'تعذر التحقق من كود التفعيل.');
      setCode('');
      setNotice('🎉 تم تفعيل النسخة بنجاح! جارٍ فتح النظام…');
      setTimeout(() => {
        onActivated();
      }, 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر الاتصال بخدمة التفعيل.');
    } finally {
      setBusy(false);
    }
  }

  async function recheckDeviceStatus() {
    if (checkingDevice || !deviceState) return;
    setCheckingDevice(true);
    setError('');
    setNotice('');
    try {
      const localIdent = getDeviceIdentity();
      const resolvedName = (deviceState.device.deviceName || localIdent.deviceName || '').trim();
      const payloadBody: Record<string, string> = {
        fingerprint: deviceState.device.deviceFingerprint,
        browser: localIdent.browser,
        os: localIdent.os,
      };
      if (resolvedName) payloadBody.deviceName = resolvedName;

      const response = await fetch('/api/device/status', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'تعذر فحص حالة الجهاز.');
      if (data.authorized) {
        setNotice('🎉 تم اعتماد هذا الجهاز بنجاح! جارٍ فتح صفحة تسجيل الدخول…');
        setTimeout(() => {
          onActivated();
        }, 1200);
      } else {
        setError(
          data.status === 'blocked'
            ? 'هذا الجهاز محظور من قبل مسؤول النظام.'
            : data.status === 'expired'
              ? 'انتهت صلاحية اعتماد هذا الجهاز. تواصل مع مسؤول النظام لتجديده من لوحة الإدارة.'
              : 'لا يزال هذا الجهاز بانتظار الاعتماد. تواصل مع مسؤول النظام لتفعيله من لوحة الإدارة.'
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر فحص حالة الجهاز حالياً.');
    } finally {
      setCheckingDevice(false);
    }
  }

  async function copyText(textToCopy: string) {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('تعذر النسخ تلقائيًا. حدّد النص وانسخه يدويًا.');
    }
  }

  return (
    <div className="glassy-auth-container prelogin-license" dir="rtl">
      {/* 3D Flowing Ribbon Waves & Cyan Ambient Glow */}
      <div className="glassy-bg-art" aria-hidden="true">
        <div className="wave-layer wave-1" />
        <div className="wave-layer wave-2" />
        <div className="wave-layer wave-3" />
        <div className="radial-glow glow-cyan" />
        <div className="radial-glow glow-blue" />
      </div>

      {/* Main Glassmorphic Activation Card with Interactive 3D Parallax & Continuous Levitation */}
      <Interactive3DCard className="glassy-activation-wrapper" maxTilt={8}>
        {/* Top-Left Signature Neon Cyan Curved Bracket with Pulsing Glow */}
        <div className="corner-bracket-top-left" />

        {/* Bottom-Right Futuristic Geometric Cutout Accent */}
        <div className="corner-bracket-bottom-right" />

        <div className="glassy-activation-card">
          {/* Top Bar: System Status Badge */}
          <div className="glass-card-topbar">
            <div className="glass-badge">
              <span className="badge-dot" />
              <span>Nexus POS • حماية الأجهزة والتراخيص</span>
            </div>

            <span className="text-xs font-mono text-cyan-400/80 tracking-wider">
              {isDevicePending ? 'DEVICE SHIELD' : 'SERVER LICENSE'}
            </span>
          </div>

          <AnimatePresence mode="wait">
            {isDevicePending && deviceState ? (
              /* --- DEVICE AUTHORIZATION VIEW --- */
              <motion.div
                key="device-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                transition={{ duration: reduceMotion ? 0 : .16 }}
              >
                {/* 3D Cyber Holographic Core Aperture with Active Multi-Axis Rotation */}
                <div className="loading-cyber-stage" aria-hidden="true">
                  <div className="loading-cyber-ambient-glow" />
                  <div className="loading-cyber-ring outer" />
                  <div className="loading-cyber-ring middle" />
                  <div className="loading-cyber-ring inner" />
                  <div className="loading-cyber-core-badge"><Laptop size={26} /></div>
                </div>

                {/* Header Title & Subtitle */}
                <div className="glass-card-header">
                  <h1 className="glass-title">
                    اعتماد هذا <span className="cyan-gradient-text">الجهاز / المتصفح</span>
                  </h1>
                  <p className="glass-subtitle">
                    لكل متصفح أو جهاز بصمة رقمية مشفرة تتطلب تصريحاً للوصول إلى بيئة العمل الآمنة.
                  </p>
                </div>

                {/* Cyber Status Pill */}
                <div className="flex justify-center">
                  <div className={`cyber-status-pill ${deviceState.status === 'blocked' || deviceState.status === 'expired' ? 'blocked' : 'pending'}`}>
                    <span className="badge-dot" />
                    <span>
                      {deviceState.status === 'blocked'
                        ? '🚫 هذا الجهاز محظور من الإدارة'
                        : deviceState.status === 'expired'
                          ? '⏰ انتهت صلاحية اعتماد هذا الجهاز'
                          : '⏳ بانتظار موافقة مسؤول النظام'}
                    </span>
                  </div>
                </div>

                {/* Alerts */}
                {error && (
                  <div className="glass-alert glass-alert-error" role="alert">
                    <span>{error}</span>
                  </div>
                )}
                {notice && (
                  <div className="glass-alert glass-alert-success" role="status">
                    <span>{notice}</span>
                  </div>
                )}

                {/* Device Terminal Box with Fixed Spacing */}
                {(() => {
                  const dev = deviceState.device;
                  const localIdent = getDeviceIdentity();
                  const displayDeviceName = dev.deviceName || localIdent.deviceName || 'متصفح غير محدد';
                  const whatsappMsg = `طلب اعتماد وتفعيل جهاز في نظام Nexus POS:\n📱 اسم الجهاز: ${displayDeviceName}\n🔑 بصمة الجهاز: ${dev.deviceFingerprint}\n📧 البريد: girges.sabry@gmail.com`;
                  const whatsappUrl = `https://api.whatsapp.com/send?phone=201017667799&text=${encodeURIComponent(whatsappMsg)}`;

                  return (
                    <>
                      <div className="cyber-terminal-card">
                        <div className="cyber-terminal-header">
                          <span>بصمة هذا الجهاز (Device Fingerprint):</span>
                          <button
                            type="button"
                            className="cyber-copy-btn"
                            onClick={() => void copyText(dev.deviceFingerprint)}
                          >
                            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                            <span aria-live="polite">{copied ? 'تم النسخ' : 'نسخ البصمة'}</span>
                          </button>
                        </div>

                        <div className="cyber-terminal-code">
                          {dev.deviceFingerprint}
                        </div>

                        <div className="cyber-terminal-footer">
                          <span>الجهاز: <strong className="device-name">{displayDeviceName}</strong></span>
                          <span className="hash-badge">SHA-256 HASH</span>
                        </div>
                      </div>

                      {/* Action CTAs: Harmonized Color Palette & Sleek Design */}
                      <div className="flex flex-col gap-3">
                        {/* Primary CTA: Laser Cyan Button */}
                        <motion.button
                          whileHover={{ scale: 1.025, y: -2, filter: 'brightness(1.1)' }}
                          whileTap={{ scale: 0.975 }}
                          type="button"
                          onClick={() => void recheckDeviceStatus()}
                          disabled={checkingDevice}
                          className="glass-primary-btn"
                        >
                          <RefreshCw size={17} className={checkingDevice ? 'animate-spin' : ''} />
                          <span>{checkingDevice ? 'جارٍ فحص الاعتماد…' : 'فحص حالة الموافقة الآن'}</span>
                        </motion.button>

                        {/* Secondary CTA: Frosted Dark Cyber Glass with Emerald WhatsApp Accent */}
                        <motion.a
                          whileHover={{ scale: 1.02, y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          href={whatsappUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="cyber-whatsapp-btn"
                        >
                          <MessageSquare size={17} className="whatsapp-icon-accent" />
                          <span>إرسال البصمة للمدير عبر واتساب (01017667799)</span>
                          <ExternalLink size={14} className="text-slate-400" />
                        </motion.a>
                      </div>

                      {/* Direct Admin Bypass */}
                      <div className="cyber-bypass-footer">
                        <span className="text-xs text-slate-400">هل أنت مسؤول النظام (System Admin)؟</span>
                        <a href="/backend" className="cyber-bypass-btn">
                          <UserCog size={15} />
                          <span>دخول المسؤول لمراجعة طلب اعتماد الجهاز</span>
                        </a>
                      </div>
                    </>
                  );
                })()}
              </motion.div>
            ) : (
              /* --- SYSTEM LICENSE VIEW --- */
              <motion.div
                key="license-view"
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                transition={{ duration: reduceMotion ? 0 : .16 }}
              >
                {/* 3D Cyber Holographic Core Aperture with Active Multi-Axis Rotation */}
                <div className="loading-cyber-stage" aria-hidden="true">
                  <div className="loading-cyber-ambient-glow" />
                  <div className="loading-cyber-ring outer" />
                  <div className="loading-cyber-ring middle" />
                  <div className="loading-cyber-ring inner" />
                  <div className="loading-cyber-core-badge"><KeyRound size={26} /></div>
                </div>

                {/* Header Title & Subtitle */}
                <div className="glass-card-header">
                  <h1 className="glass-title">
                    تفعيل ترخيص <span className="cyan-gradient-text">النظام</span>
                  </h1>
                  <p className="glass-subtitle">
                    هذا النظام محمي بترخيص رقمي موقّع لضمان أمان البيانات واستقرار التشغيل.
                  </p>
                </div>

                {/* Cyber Status Pill */}
                <div className="flex justify-center">
                  <div className={`cyber-status-pill ${state.status === 'active' ? 'active' : 'pending'}`}>
                    {state.status === 'active' ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                    <span>{statusLabel[state.status]}</span>
                  </div>
                </div>

                {/* Alerts */}
                {error && (
                  <div className="glass-alert glass-alert-error" role="alert">
                    <span>{error}</span>
                  </div>
                )}
                {notice && (
                  <div className="glass-alert glass-alert-success" role="status">
                    <span>{notice}</span>
                  </div>
                )}

                {/* Server Instance Fingerprint Card */}
                {(() => {
                  const whatsappUrl = state.fingerprint
                    ? `https://api.whatsapp.com/send?phone=201017667799&text=${encodeURIComponent(
                        `مرحباً، أرجو تفعيل ترخيص Nexus POS لهذه النسخة:\n🔑 بصمة التثبيت: ${state.fingerprint}\n📧 البريد: girges.sabry@gmail.com`
                      )}`
                    : '#';

                  return (
                    <>
                      <div className="cyber-terminal-card">
                        <div className="cyber-terminal-header">
                          <span>بصمة التثبيت الخاصة بنسختك (Server Fingerprint):</span>
                          <button
                            type="button"
                            className="cyber-copy-btn"
                            onClick={() => {
                              if (state.fingerprint) void copyText(`طلب تفعيل برنامج Nexus POS\nبصمة التثبيت الخاصة بنسختي:\n${state.fingerprint}`);
                            }}
                            disabled={!state.fingerprint}
                          >
                            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                            <span aria-live="polite">{copied ? 'تم النسخ' : 'نسخ البصمة'}</span>
                          </button>
                        </div>

                        <div className="cyber-terminal-code">
                          {state.fingerprint || 'غير متوفرة حالياً'}
                        </div>

                        <div className="cyber-terminal-footer">
                          <span>الخادم: <strong className="device-name">NEXUS-SERVER-CORE</strong></span>
                          <span className="hash-badge">ترخيص موقّع</span>
                        </div>

                        {state.fingerprint && (
                          <motion.a
                            whileHover={{ scale: 1.02, y: -2 }}
                            whileTap={{ scale: 0.98 }}
                            href={whatsappUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="cyber-whatsapp-btn mt-3"
                          >
                            <MessageSquare size={16} className="whatsapp-icon-accent" />
                            <span>مشاركة البصمة عبر واتساب (01017667799)</span>
                            <ExternalLink size={13} className="text-slate-400" />
                          </motion.a>
                        )}
                      </div>

                      {/* License Code Form */}
                      <form onSubmit={submitSystemCode} className="glass-form mt-2" aria-busy={busy}>
                        {!canActivate&&<p className="glass-alert glass-alert-info" role="status">التفعيل غير متاح حتى يكمل مسؤول الخادم إعداد المفتاح العام وسر التثبيت وبصمة النسخة.</p>}
                        <div className="glass-input-group">
                          <label className="glass-label" htmlFor="activation-code-input">
                            كود التفعيل الرقمي الموقّع (License Key)
                          </label>
                          <textarea
                            id="activation-code-input"
                            value={code}
                            onChange={e => setCode(e.target.value)}
                            placeholder="ألصق كود التفعيل الموقّع هنا…"
                            dir="ltr"
                            className="cyber-textarea"
                            disabled={busy}
                            autoComplete="off"
                            spellCheck={false}
                            required
                          />
                        </div>

                        <motion.button
                          whileHover={{ scale: 1.025, y: -2, filter: 'brightness(1.1)' }}
                          whileTap={{ scale: 0.975 }}
                          type="submit"
                          disabled={!canActivate || busy || !code.trim()}
                          className="glass-primary-btn"
                        >
                          {busy ? <RefreshCw size={17} className="animate-spin" /> : <KeyRound size={17} />}
                          <span>{busy ? 'جارٍ التحقق من كود التفعيل…' : 'تحقق وفعّل النظام الآن'}</span>
                        </motion.button>
                      </form>

                      {/* Direct Admin Bypass */}
                      <div className="cyber-bypass-footer">
                        <span className="text-xs text-slate-400">هل أنت مسؤول النظام (System Admin)؟</span>
                        <a href="/backend" className="cyber-bypass-btn">
                          <UserCog size={15} />
                          <span>دخول المسؤول لمراجعة إعدادات التفعيل</span>
                        </a>
                      </div>
                    </>
                  );
                })()}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Interactive3DCard>
    </div>
  );
}
