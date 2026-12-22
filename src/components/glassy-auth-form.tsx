"use client";

import React, { useState, useEffect, useRef, type FormEvent } from 'react';
import { User, Mail, Lock, Eye, EyeOff, ArrowRight, Globe2, ShieldCheck, Check, Sparkles, AlertCircle, RefreshCw, X } from 'lucide-react';
import { getDeviceIdentity } from '@/lib/client/device-fingerprint';
import { MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';

import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Interactive3DCard from '@/components/interactive-3d-card';
import GoogleSignIn from '@/components/google-sign-in';

export type ServerActor = {
  id: string;
  username: string;
  displayName: string;
  branchId: string | null;
  permissions: string[];
};

interface GlassyAuthFormProps {
  onAuthenticated: (actor: ServerActor) => void;
  systemName?: string;
  logoUrl?: string | null;
  lang?: 'ar' | 'en';
  onToggleLang?: () => void;
  initialMode?: 'signin' | 'signup';
  allowRegister?: boolean;
  allowSocial?: boolean;
  subtitle?: string;
}

export default function GlassyAuthForm({
  onAuthenticated,
  systemName = 'Nexus POS',
  logoUrl,
  lang = 'ar',
  onToggleLang,
  initialMode = 'signin',
  allowRegister = true,
  allowSocial = true,
  subtitle,
}: GlassyAuthFormProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(allowRegister ? initialMode : 'signin');
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => { setLogoFailed(false); }, [logoUrl]);
  useEffect(() => { if (!allowRegister && mode === 'signup') setMode('signin'); }, [allowRegister, mode]);
  
  // Sign In fields
  const [loginIdentifier, setLoginIdentifier] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Sign Up fields
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);

  // UI status
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [googleBusy, setGoogleBusy] = useState(false);
  const authenticationInFlight = useRef(false);

  // Password Recovery state
  const [forgotVisible, setForgotVisible] = useState(false);
  const [recoveryMethod, setRecoveryMethod] = useState<'otp' | 'master_key'>('otp');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [otpStep, setOtpStep] = useState<'request' | 'verify'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [masterRecoveryKey, setMasterRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const panelChanged = useRef(false);

  // Recovery methods replace fields in-place; keep keyboard focus inside the active form.
  useEffect(() => {
    if (!panelChanged.current) { panelChanged.current = true; return; }
    const input = panelRef.current?.querySelector<HTMLInputElement>('input:not([type="checkbox"]):not([disabled])');
    input?.focus();
  }, [recoveryMethod, otpStep]);

  // Handle cooldown timer for OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Handle standard Sign In submit
  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (authenticationInFlight.current) return;
    authenticationInFlight.current = true;
    setBusy(true);
    setError('');
    setSuccessMessage('');

    try {
      const devIdent = getDeviceIdentity();
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': devIdent.fingerprint,
        },
        body: JSON.stringify({
          username: loginIdentifier.trim(),
          password: loginPassword,
          deviceFingerprint: devIdent.fingerprint,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || (lang === 'ar' ? 'بيانات الدخول غير صحيحة.' : 'Invalid login credentials.'));
      }

      let actor = (data?.actor as ServerActor) || null;
      try {
        const me = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
        const meData = await me.json().catch(() => ({}));
        if (me.ok && meData?.actor) {
          actor = meData.actor as ServerActor;
        } else if (!actor && meData?.error) {
          throw new Error(meData.error);
        }
      } catch (meErr) {
        if (!actor) {
          throw meErr instanceof Error ? meErr : new Error(lang === 'ar' ? 'تم الدخول ولكن تعذر تحميل جلسة المستخدم.' : 'Logged in but failed to load session.');
        }
      }

      if (!actor) {
        throw new Error(lang === 'ar' ? 'تم الدخول ولكن تعذر تحميل جلسة المستخدم.' : 'Logged in but failed to load session.');
      }

      onAuthenticated(actor);
    } catch (err) {
      setError(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر تسجيل الدخول' : 'Sign in failed.'));
    } finally {
      authenticationInFlight.current = false;
      setBusy(false);
    }
  };

  // Handle Sign Up submit
  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    if (authenticationInFlight.current) return;
    setBusy(true);
    setError('');
    setSuccessMessage('');

    if (!agreeTerms) {
      setError(lang === 'ar' ? 'يرجى الموافقة على الشروط وسياسة الخصوصية للمتابعة.' : 'Please accept the Terms & Privacy Policy.');
      setBusy(false);
      return;
    }

    if (signupPassword.length < MIN_PASSWORD_LENGTH) {
      setError(
        lang === 'ar'
          ? `كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`
          : `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
      );
      setBusy(false);
      return;
    }

    if (signupPassword !== confirmPassword) {
      setError(lang === 'ar' ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      setBusy(false);
      return;
    }

    authenticationInFlight.current = true;
    try {
      const devIdent = getDeviceIdentity();
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': devIdent.fingerprint,
        },
        body: JSON.stringify({
          name: fullName.trim(),
          email: signupEmail.trim(),
          password: signupPassword,
          deviceFingerprint: devIdent.fingerprint,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || (lang === 'ar' ? 'تعذر إنشاء الحساب.' : 'Failed to create account.'));
      }

      const me = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
      const meData = await me.json();
      if (!me.ok || !meData.actor) {
        throw new Error(lang === 'ar' ? 'تم إنشاء الحساب، يرجى تسجيل الدخول.' : 'Account created, please sign in.');
      }

      onAuthenticated(meData.actor as ServerActor);
    } catch (err) {
      setError(err instanceof Error ? err.message : (lang === 'ar' ? 'تعذر التسجيل' : 'Registration failed.'));
    } finally {
      authenticationInFlight.current = false;
      setBusy(false);
    }
  };

  const executeGoogleLogin = async (credential: string) => {
    if (authenticationInFlight.current || googleBusy || busy) return;
    authenticationInFlight.current = true;
    setGoogleBusy(true);
    setError('');
    try {
      const devIdent = getDeviceIdentity();
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-device-fingerprint': devIdent.fingerprint,
        },
        body: JSON.stringify({
          credential,
          deviceFingerprint: devIdent.fingerprint,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || (lang === 'ar' ? 'فشل تسجيل الدخول عبر Google.' : 'Google sign-in failed.'));
      }

      const me = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
      const meData = await me.json();
      if (!me.ok || !meData.actor) {
        throw new Error(lang === 'ar' ? 'تم الدخول ولكن تعذر تحميل جلسة المستخدم.' : 'Logged in, but failed to load user session.');
      }

      onAuthenticated(meData.actor as ServerActor);
    } catch (err) {
      setError(err instanceof Error ? err.message : (lang === 'ar' ? 'حدث خطأ أثناء الاتصال بحساب Google' : 'Error connecting to Google'));
    } finally {
      authenticationInFlight.current = false;
      setGoogleBusy(false);
    }
  };

  // Handle Password Recovery with Master Key
  const handleMasterKeyReset = async (e: FormEvent) => {
    e.preventDefault();
    if (recoveryBusy) return;
    setError('');
    setRecoveryMessage('');
    if (!recoveryIdentifier.trim()) {
      setError(lang === 'ar' ? 'يرجى إدخال اسم المستخدم أو البريد.' : 'Enter username or email.');
      return;
    }
    if (!masterRecoveryKey.trim()) {
      setError(lang === 'ar' ? 'يرجى إدخال رمز أمان المالك الرئيسي.' : 'Enter Master Security Key.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(lang === 'ar' ? `كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.` : `Password must be at least ${MIN_PASSWORD_LENGTH} chars.`);
      return;
    }
    if (newPassword !== recoveryConfirmPassword) {
      setError(lang === 'ar' ? 'تأكيد كلمة المرور غير مطابق.' : 'Passwords do not match.');
      return;
    }

    setRecoveryBusy(true);
    try {
      const response = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recoveryIdentifier.trim(),
          recoveryKey: masterRecoveryKey.trim(),
          password: newPassword,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || (lang === 'ar' ? 'تعذر تغيير كلمة المرور.' : 'Failed to change password.'));

      setSuccessMessage('🎉 ' + (data.message || (lang === 'ar' ? 'تم تعيين كلمة المرور بنجاح!' : 'Password updated successfully!')));
      setLoginIdentifier(recoveryIdentifier.trim());
      setLoginPassword(newPassword);
      setForgotVisible(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (lang === 'ar' ? 'تعذر تغيير كلمة المرور.' : 'Failed to reset.'));
    } finally {
      setRecoveryBusy(false);
    }
  };

  // Handle Password Recovery with OTP request
  const handleOtpRequest = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (recoveryBusy || (!e && resendCooldown > 0)) return;
    setError('');
    setRecoveryMessage('');
    const email = recoveryIdentifier.trim();
    if (!email) {
      setError(lang === 'ar' ? 'يرجى إدخال البريد الإلكتروني.' : 'Enter email address.');
      return;
    }

    setRecoveryBusy(true);
    try {
      const response = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || (lang === 'ar' ? 'تعذر إرسال كود التحقق.' : 'Failed to send verification code.'));

      setRecoveryMessage(data.message || (lang === 'ar' ? 'تم إرسال كود التحقق بنجاح.' : 'Verification code sent.'));
      setOtpStep('verify');
      setResendCooldown(60);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (lang === 'ar' ? 'تعذر إرسال كود التحقق.' : 'Failed to send OTP.'));
    } finally {
      setRecoveryBusy(false);
    }
  };

  // Handle OTP verification & reset
  const handleOtpReset = async (e: FormEvent) => {
    e.preventDefault();
    if (recoveryBusy) return;
    setError('');
    setRecoveryMessage('');
    const email = recoveryIdentifier.trim();
    const code = otpCode.trim();

    if (!/^\d{6}$/.test(code)) {
      setError(lang === 'ar' ? 'كود التحقق يجب أن يتكون من 6 أرقام.' : 'Code must be 6 digits.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(lang === 'ar' ? `كلمة المرور يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.` : `Password must be at least ${MIN_PASSWORD_LENGTH} chars.`);
      return;
    }
    if (newPassword !== recoveryConfirmPassword) {
      setError(lang === 'ar' ? 'تأكيد كلمة المرور غير مطابق.' : 'Passwords do not match.');
      return;
    }

    setRecoveryBusy(true);
    try {
      const response = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, password: newPassword }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || (lang === 'ar' ? 'تعذر إعادة تعيين كلمة المرور.' : 'Failed to reset password.'));

      setSuccessMessage('🎉 ' + (data.message || (lang === 'ar' ? 'تم تعيين كلمة المرور بنجاح!' : 'Password reset successfully!')));
      setLoginIdentifier(email);
      setLoginPassword(newPassword);
      setForgotVisible(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (lang === 'ar' ? 'تعذر إعادة تعيين كلمة المرور.' : 'Failed to reset.'));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const isRtl = lang === 'ar';

  return (
    <div ref={panelRef} className="glassy-auth-container" dir={isRtl ? 'rtl' : 'ltr'} lang={lang}>
      {/* Dynamic 3D Metallic Abstract Wave Background */}
      <div className="glassy-bg-art" aria-hidden="true">
        <div className="wave-layer wave-1" />
        <div className="wave-layer wave-2" />
        <div className="wave-layer wave-3" />
        <div className="radial-glow glow-cyan" />
        <div className="radial-glow glow-blue" />
      </div>

      {/* Main Glassmorphic Card with Interactive 3D Parallax & Continuous Levitation */}
      <Interactive3DCard className="glass-card-wrapper" maxTilt={8}>
        {/* Top-Left Signature Neon Cyan Curved Bracket */}
        <div className="corner-bracket-top-left" />

        {/* Bottom-Right Futuristic Geometric Cutout Accent */}
        <div className="corner-bracket-bottom-right" />

        <div className="glass-card">
          {/* Top Bar: System Badge & Language Switcher */}
          <div className="glass-card-topbar">
            <div className="glass-badge">
              {logoUrl && !logoFailed
                ? <img src={logoUrl} alt="" style={{ width: 20, height: 20, objectFit: 'contain', borderRadius: 5 }} onError={() => setLogoFailed(true)} />
                : <span className="badge-dot" />}
              <span>{systemName} • {isRtl ? 'الخادم الآمن' : 'Secure Cloud'}</span>
            </div>

            {onToggleLang && (
              <button type="button" onClick={onToggleLang} className="glass-lang-btn" aria-label={isRtl ? 'Switch to English' : 'التبديل إلى العربية'}>
                <Globe2 size={13} />
                <span>{isRtl ? 'English' : 'العربية'}</span>
              </button>
            )}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={forgotVisible ? 'forgot' : mode}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : .16 }}
              onAnimationComplete={() => {
                if (panelRef.current?.contains(document.activeElement)) return;
                panelRef.current?.querySelector<HTMLInputElement>('input:not([type="checkbox"]):not([disabled])')?.focus();
              }}
            >
              {/* Header Title & Subtitle */}
              <div className="glass-card-header">
                <h1 className="glass-title">
                  {forgotVisible ? (
                    <>
                      {isRtl ? 'استعادة' : 'Reset'}{' '}
                      <span className="cyan-gradient-text">{isRtl ? 'كلمة المرور' : 'Password'}</span>
                    </>
                  ) : mode === 'signup' ? (
                    <>
                      {isRtl ? 'إنشاء' : 'Create'}{' '}
                      <span className="cyan-gradient-text">{isRtl ? 'حساب جديد' : 'Account'}</span>
                    </>
                  ) : (
                    <>
                      {isRtl ? 'تسجيل' : 'Welcome'}{' '}
                      <span className="cyan-gradient-text">{isRtl ? 'الدخول' : 'Back'}</span>
                    </>
                  )}
                </h1>
                <p className="glass-subtitle">
                  {subtitle || (
                    forgotVisible
                      ? (isRtl ? 'اختر الطريقة المناسبة لاستعادة الوصول إلى حسابك' : 'Choose your recovery method to regain access')
                      : mode === 'signup'
                      ? (isRtl ? 'انضم إلينا اليوم للوصول إلى مساحة العمل الآمنة' : 'Join us today to access your secure workspace')
                      : (isRtl ? 'أدخل بياناتك للوصول إلى نظام نقاط البيع والإدارة' : 'Enter your credentials to access your secure workspace')
                  )}
                </p>
              </div>

              {/* Feedback messages */}
              {error && (
                <div className="glass-alert glass-alert-error" role="alert">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {successMessage && (
                <div className="glass-alert glass-alert-success" role="status">
                  <Check size={16} className="shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

          {/* Forgot Password Drawer */}
          {forgotVisible ? (
            <div className="glass-recovery-panel">
              <div className="recovery-header">
                <h3>{isRtl ? 'استعادة كلمة المرور' : 'Password Recovery'}</h3>
                <button
                  type="button"
                  className="recovery-close-btn"
                  aria-label={isRtl ? 'العودة لتسجيل الدخول' : 'Back to sign in'}
                  disabled={recoveryBusy}
                  onClick={() => {
                    setForgotVisible(false);
                    setError('');
                    setRecoveryMessage('');
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="recovery-tabs">
                <button
                  type="button"
                  className={`recovery-tab ${recoveryMethod === 'otp' ? 'active' : ''}`}
                  aria-pressed={recoveryMethod === 'otp'}
                  disabled={recoveryBusy}
                  onClick={() => { setRecoveryMethod('otp'); setError(''); setRecoveryMessage(''); }}
                >
                  ✉️ {isRtl ? 'كود البريد (OTP)' : 'Email OTP'}
                </button>
                <button
                  type="button"
                  className={`recovery-tab ${recoveryMethod === 'master_key' ? 'active' : ''}`}
                  aria-pressed={recoveryMethod === 'master_key'}
                  disabled={recoveryBusy}
                  onClick={() => { setRecoveryMethod('master_key'); setError(''); setRecoveryMessage(''); }}
                >
                  🔒 {isRtl ? 'رمز أمان المالك' : 'Master Key'}
                </button>
              </div>

              {recoveryMessage && (
                <div className="glass-alert glass-alert-info" role="status">
                  <span>{recoveryMessage}</span>
                </div>
              )}

              {recoveryMethod === 'otp' ? (
                otpStep === 'request' ? (
                  <form onSubmit={handleOtpRequest} className="glass-form-inner" aria-busy={recoveryBusy}>
                    <div className="glass-input-group">
                      <label className="glass-label" htmlFor="recovery-email">{isRtl ? 'البريد الإلكتروني المسجل' : 'Registered Email'}</label>
                      <div className="glass-input-wrapper">
                        <Mail size={16} className="input-icon" />
                        <input
                          id="recovery-email"
                          name="email"
                          autoComplete="username"
                          dir="ltr"
                          disabled={recoveryBusy}
                          type="email"
                          className="glass-input"
                          value={recoveryIdentifier}
                          onChange={e => setRecoveryIdentifier(e.target.value)}
                          placeholder="admin@example.com"
                          required
                        />
                      </div>
                    </div>
                    <button type="submit" className="glass-primary-btn" disabled={recoveryBusy}>
                      {recoveryBusy ? <RefreshCw size={16} className="animate-spin" /> : null}
                      <span>{isRtl ? 'إرسال كود التحقق (OTP) ✉️' : 'Send Verification Code (OTP)'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleOtpReset} className="glass-form-inner" aria-busy={recoveryBusy}>
                    <p className="glass-subtitle">{isRtl ? 'أدخل الرمز المرسل إلى' : 'Enter the code sent to'} <bdi>{recoveryIdentifier}</bdi></p>
                    <div className="glass-input-group">
                      <label className="glass-label" htmlFor="recovery-otp">{isRtl ? 'كود التحقق (6 أرقام)' : '6-digit OTP Code'}</label>
                      <input
                        id="recovery-otp"
                        name="code"
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        dir="ltr"
                        disabled={recoveryBusy}
                        type="text"
                        className="glass-input text-center font-mono tracking-widest text-lg"
                        value={otpCode}
                        onChange={e => setOtpCode(e.target.value)}
                        placeholder="123456"
                        maxLength={6}
                        required
                      />
                    </div>
                    <div className="glass-input-group">
                      <label className="glass-label" htmlFor="recovery-password">{isRtl ? 'كلمة المرور الجديدة' : 'New Password'}</label>
                      <input
                        id="recovery-password"
                        name="new-password"
                        autoComplete="new-password"
                        minLength={MIN_PASSWORD_LENGTH}
                        disabled={recoveryBusy}
                        type="password"
                        className="glass-input"
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                      />
                    </div>
                    <div className="glass-input-group">
                      <label className="glass-label" htmlFor="recovery-confirm">{isRtl ? 'تأكيد كلمة المرور' : 'Confirm Password'}</label>
                      <input
                        id="recovery-confirm"
                        name="confirm-password"
                        autoComplete="new-password"
                        minLength={MIN_PASSWORD_LENGTH}
                        disabled={recoveryBusy}
                        type="password"
                        className="glass-input"
                        value={recoveryConfirmPassword}
                        onChange={e => setRecoveryConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                      />
                    </div>
                    <button type="submit" className="glass-primary-btn" disabled={recoveryBusy}>
                      {recoveryBusy ? <RefreshCw size={16} className="animate-spin" /> : null}
                      <span>{isRtl ? 'حفظ كلمة المرور الجديدة' : 'Save New Password'}</span>
                    </button>
                    {resendCooldown > 0 ? (
                      <p className="resend-text">{isRtl ? `إعادة الإرسال بعد ${resendCooldown} ثانية` : `Resend in ${resendCooldown}s`}</p>
                    ) : (
                      <button type="button" className="link-button" disabled={recoveryBusy} onClick={() => void handleOtpRequest()}>
                        {isRtl ? 'إعادة إرسال الكود' : 'Resend Code'}
                      </button>
                    )}
                    <button type="button" className="link-button" disabled={recoveryBusy} onClick={() => { setOtpStep('request'); setOtpCode(''); setRecoveryMessage(''); setError(''); }}>
                      {isRtl ? 'تغيير البريد الإلكتروني' : 'Change email address'}
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={handleMasterKeyReset} className="glass-form-inner" aria-busy={recoveryBusy}>
                  <div className="glass-input-group">
                    <label className="glass-label" htmlFor="master-identifier">{isRtl ? 'اسم المستخدم أو البريد' : 'Username or Email'}</label>
                    <input
                      id="master-identifier"
                      name="username"
                      autoComplete="username"
                      disabled={recoveryBusy}
                      type="text"
                      className="glass-input"
                      value={recoveryIdentifier}
                      onChange={e => setRecoveryIdentifier(e.target.value)}
                      required
                    />
                  </div>
                  <div className="glass-input-group">
                    <label className="glass-label" htmlFor="master-key">{isRtl ? 'رمز أمان المالك الرئيسي' : 'Master Security Key'}</label>
                    <input
                      id="master-key"
                      name="recovery-key"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={recoveryBusy}
                      type="password"
                      className="glass-input"
                      value={masterRecoveryKey}
                      onChange={e => setMasterRecoveryKey(e.target.value)}
                      placeholder="Master Key PIN"
                      required
                    />
                  </div>
                  <div className="glass-input-group">
                    <label className="glass-label" htmlFor="master-password">{isRtl ? 'كلمة المرور الجديدة' : 'New Password'}</label>
                    <input
                      id="master-password"
                      name="new-password"
                      autoComplete="new-password"
                      minLength={MIN_PASSWORD_LENGTH}
                      disabled={recoveryBusy}
                      type="password"
                      className="glass-input"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="glass-input-group">
                    <label className="glass-label" htmlFor="master-confirm">{isRtl ? 'تأكيد كلمة المرور' : 'Confirm Password'}</label>
                    <input
                      id="master-confirm"
                      name="confirm-password"
                      autoComplete="new-password"
                      minLength={MIN_PASSWORD_LENGTH}
                      disabled={recoveryBusy}
                      type="password"
                      className="glass-input"
                      value={recoveryConfirmPassword}
                      onChange={e => setRecoveryConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                  <button type="submit" className="glass-primary-btn" disabled={recoveryBusy}>
                    {recoveryBusy ? <RefreshCw size={16} className="animate-spin" /> : null}
                    <span>{isRtl ? 'تأكيد وتعيين كلمة المرور' : 'Reset Password'}</span>
                  </button>
                </form>
              )}
            </div>
          ) : mode === 'signup' ? (
            /* CREATE ACCOUNT FORM */
            <form onSubmit={handleSignUp} className="glass-form" aria-busy={busy || googleBusy}>
              {/* Full Name */}
              <div className="glass-input-group">
                <label className="glass-label" htmlFor="su-name">
                  {isRtl ? 'الاسم بالكامل' : 'Full Name'}
                </label>
                <div className="glass-input-wrapper">
                  <User size={16} className="input-icon" />
                  <input
                    id="su-name"
                    disabled={busy || googleBusy}
                    type="text"
                    className="glass-input"
                    placeholder="Alex Johnson"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                </div>
              </div>

              {/* Email Address */}
              <div className="glass-input-group">
                <label className="glass-label" htmlFor="su-email">
                  {isRtl ? 'البريد الإلكتروني' : 'Email Address'}
                </label>
                <div className="glass-input-wrapper">
                  <Mail size={16} className="input-icon" />
                  <input
                    id="su-email"
                    disabled={busy || googleBusy}
                    dir="ltr"
                    type="email"
                    className="glass-input"
                    placeholder="name@domain.com"
                    value={signupEmail}
                    onChange={e => setSignupEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>
              </div>

              {/* Two-Column Grid: Password & Confirm Password */}
              <div className="glass-input-grid">
                <div className="glass-input-group">
                  <label className="glass-label" htmlFor="su-pass">
                    {isRtl ? 'كلمة المرور' : 'Password'}
                  </label>
                  <div className="glass-input-wrapper">
                    <Lock size={16} className="input-icon" />
                    <input
                      id="su-pass"
                      minLength={MIN_PASSWORD_LENGTH}
                      disabled={busy || googleBusy}
                      aria-describedby="signup-password-help"
                      type={showSignupPassword ? 'text' : 'password'}
                      className="glass-input has-toggle"
                      placeholder="••••••••"
                      value={signupPassword}
                      onChange={e => setSignupPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="input-eye-btn"
                      onClick={() => setShowSignupPassword(!showSignupPassword)}
                      aria-label={isRtl ? showSignupPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور' : showSignupPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showSignupPassword}
                    >
                      {showSignupPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="glass-input-group">
                  <label className="glass-label" htmlFor="su-cpass">
                    {isRtl ? 'تأكيد كلمة المرور' : 'Confirm Password'}
                  </label>
                  <div className="glass-input-wrapper">
                    <Lock size={16} className="input-icon" />
                    <input
                      id="su-cpass"
                      disabled={busy || googleBusy}
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="glass-input has-toggle"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="input-eye-btn"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={isRtl ? showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور' : showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                      aria-pressed={showConfirmPassword}
                    >
                      {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Checkbox: Terms & Privacy Policy */}
              <p id="signup-password-help" className="glass-subtitle">{isRtl ? `استخدم كلمة مرور من ${MIN_PASSWORD_LENGTH} أحرف على الأقل، ثم أعد كتابتها للتأكيد.` : `Use at least ${MIN_PASSWORD_LENGTH} characters, then repeat your password to confirm.`}</p>
              <div className="glass-checkbox-row">
                <label className="glass-checkbox-label">
                  <input
                    type="checkbox"
                    disabled={busy || googleBusy}
                    className="glass-checkbox"
                    checked={agreeTerms}
                    onChange={e => setAgreeTerms(e.target.checked)}
                  />
                  <span className="checkbox-custom" />
                  <span className="checkbox-text">
                    {isRtl ? 'أوافق على الشروط وسياسة الخصوصية' : 'I agree to the Terms & Privacy Policy'}
                  </span>
                </label>
              </div>

              {/* Primary CTA: Create Account Button */}
              <button type="submit" className="glass-primary-btn" disabled={busy || googleBusy}>
                {busy ? (
                  <>
                    <RefreshCw size={17} className="animate-spin" />
                    <span>{isRtl ? 'جارٍ إنشاء الحساب…' : 'Creating Account…'}</span>
                  </>
                ) : (
                  <>
                    <span>{isRtl ? 'إنشاء الحساب' : 'Create Account'}</span>
                    <ArrowRight size={17} className={isRtl ? 'rotate-180' : ''} />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* SIGN IN FORM */
            <form onSubmit={handleSignIn} className="glass-form" aria-busy={busy || googleBusy}>
              {/* Username or Email */}
              <div className="glass-input-group">
                <label className="glass-label" htmlFor="si-username">
                  {isRtl ? 'اسم المستخدم أو البريد' : 'Username or Email'}
                </label>
                <div className="glass-input-wrapper">
                  <User size={16} className="input-icon" />
                  <input
                    id="si-username"
                    disabled={busy || googleBusy}
                    type="text"
                    className="glass-input"
                    placeholder="admin or name@domain.com"
                    value={loginIdentifier}
                    onChange={e => setLoginIdentifier(e.target.value)}
                    required
                    autoComplete="username"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="glass-input-group">
                <label className="glass-label" htmlFor="si-password">
                  {isRtl ? 'كلمة المرور' : 'Password'}
                </label>
                <div className="glass-input-wrapper">
                  <Lock size={16} className="input-icon" />
                  <input
                    id="si-password"
                    disabled={busy || googleBusy}
                    type={showLoginPassword ? 'text' : 'password'}
                    className="glass-input has-toggle"
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="input-eye-btn"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    aria-label={isRtl ? showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور' : showLoginPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showLoginPassword}
                  >
                    {showLoginPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {/* Password recovery */}
              <div className="glass-meta-row">
                <button
                  type="button"
                  className="glass-link-btn"
                  disabled={busy || googleBusy}
                  onClick={() => {
                    setRecoveryIdentifier(loginIdentifier.includes('@') ? loginIdentifier : '');
                    setOtpStep('request');
                    setOtpCode('');
                    setRecoveryMessage('');
                    setForgotVisible(true);
                    setError('');
                  }}
                >
                  {isRtl ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                </button>
              </div>

              {/* Primary CTA: Sign In Button */}
              <button type="submit" className="glass-primary-btn" disabled={busy || googleBusy}>
                {busy ? (
                  <>
                    <RefreshCw size={17} className="animate-spin" />
                    <span>{isRtl ? 'جارٍ تسجيل الدخول…' : 'Signing In…'}</span>
                  </>
                ) : (
                  <>
                    <span>{isRtl ? 'دخول النظام' : 'Sign In'}</span>
                    <ArrowRight size={17} className={isRtl ? 'rotate-180' : ''} />
                  </>
                )}
              </button>
            </form>
          )}

          {mode === 'signup' && !forgotVisible && <p className="glass-subtitle">{isRtl ? 'بعد إنشاء الحساب، يحدد مسؤول النظام صلاحياتك ويعتمد الجهاز قبل بدء العمل.' : 'After registration, an administrator assigns your permissions and approves your device before you can start work.'}</p>}

          {allowSocial && !forgotVisible && (
            <div>
              <div className="glass-divider"><span className="divider-line" /><span className="divider-text">{isRtl ? 'أو سجل الدخول عبر' : 'OR SIGN IN WITH'}</span><span className="divider-line" /></div>
              <GoogleSignIn lang={lang} disabled={busy || googleBusy || recoveryBusy} onCredential={credential => void executeGoogleLogin(credential)} />
              {googleBusy && <p className="glass-subtitle" role="status">{isRtl ? 'جارٍ التحقق من حساب Google…' : 'Verifying your Google account…'}</p>}
            </div>
          )}
          {/* Footer Switcher (only if allowRegister is enabled and not in forgot password mode) */}
          {allowRegister && !forgotVisible && (
            <div className="glass-card-footer">
              {mode === 'signup' ? (
                <p className="footer-switch-text">
                  {isRtl ? 'لديك حساب بالفعل؟' : 'Already have an account?'}{' '}
                  <button
                    type="button"
                    className="cyan-link"
                    disabled={busy || googleBusy}
                    onClick={() => {
                      setMode('signin');
                      setError('');
                      setSuccessMessage('');
                    }}
                  >
                    {isRtl ? 'تسجيل الدخول' : 'Sign in'}
                  </button>
                </p>
              ) : (
                <p className="footer-switch-text">
                  {isRtl ? 'ليس لديك حساب؟' : "Don't have an account?"}{' '}
                  <button
                    type="button"
                    className="cyan-link"
                    disabled={busy || googleBusy}
                    onClick={() => {
                      setMode('signup');
                      setError('');
                      setSuccessMessage('');
                    }}
                  >
                    {isRtl ? 'إنشاء حساب جديد' : 'Create Account'}
                  </button>
                </p>
              )}
            </div>
          )}

            </motion.div>
          </AnimatePresence>
        </div>
      </Interactive3DCard>


    </div>
  );
}
