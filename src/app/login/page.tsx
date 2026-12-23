"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import GlassyAuthForm, { type ServerActor } from '@/components/glassy-auth-form';
import LoadingScreen from '@/components/loading-screen';
import PreLoginLicense, { type DeviceLicenseState, type PreLoginLicenseState } from '@/components/prelogin-license';
import { checkPreLoginAccess } from '@/lib/client/prelogin-gate';
import { safeNextPath } from '@/lib/client/safe-next-path';

// Reads `?next=` on the client only (avoids a Suspense boundary for useSearchParams) and validates it.
const returnPath = () => typeof window === 'undefined' ? '/' : safeNextPath(new URLSearchParams(window.location.search).get('next'));

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [licenseState, setLicenseState] = useState<PreLoginLicenseState | null>(null);
  const [deviceState, setDeviceState] = useState<DeviceLicenseState | null>(null);
  const [gateError, setGateError] = useState('');
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [systemName, setSystemName] = useState('Nexus POS');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | undefined>(undefined);
  const [allowRegister, setAllowRegister] = useState(true);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const [gate, branding] = await Promise.all([
        checkPreLoginAccess(),
        fetch('/api/branding', { cache: 'no-store' }).then(res => res.ok ? res.json() : null).catch(() => null),
      ]);
      if (!alive) return;
      if (branding) {
        if (branding.company) setSystemName(branding.company);
        setLogoUrl(branding.showLogoOnLogin !== false ? (branding.logoUrl || null) : null);
        if (branding.brandTagline) setTagline(branding.brandTagline);
        if (typeof branding.allowSelfRegistration === 'boolean') setAllowRegister(branding.allowSelfRegistration);
      }
      if (!gate.ok) {
        setGateError(gate.error);
        setChecking(false);
        return;
      }
      setLicenseState(gate.license);
      setDeviceState(gate.device);
      if (gate.blockedBy) {
        setChecking(false);
        return;
      }
      const data = await fetch('/api/me', { credentials: 'include', cache: 'no-store' }).then(res => res.json()).catch(() => ({}));
      if (!alive) return;
      if (data?.actor) {
        router.replace(returnPath());
      } else {
        setChecking(false);
      }
    };
    void run().catch(() => {
      if (alive) {
        setGateError('تعذر التحقق من حالة الترخيص والجهاز.');
        setChecking(false);
      }
    });

    return () => {
      alive = false;
    };
  }, [router]);

  if (checking) {
    return (
      <LoadingScreen
        fullscreen
        systemName={systemName}
        logoUrl={logoUrl}
        label={lang === 'ar' ? 'جارٍ التحقق من الترخيص والجهاز...' : 'Checking license and device...'}
        subtitle={lang === 'ar' ? 'يرجى الانتظار' : 'Please wait'}
      />
    );
  }

  if (gateError) {
    return (
      <div className="glassy-auth-container" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="glassy-bg-art" aria-hidden="true">
          <div className="wave-layer wave-1" />
          <div className="wave-layer wave-2" />
          <div className="wave-layer wave-3" />
          <div className="radial-glow glow-cyan" />
          <div className="radial-glow glow-blue" />
        </div>
        <div className="glass-card-wrapper max-w-md w-full relative z-10 p-4">
          <div className="corner-bracket-top-left" />
          <div className="corner-bracket-bottom-right" />
          <div className="glass-card text-center">
            <div className="glass-card-header">
              <h1 className="glass-title">
                {lang === 'ar' ? 'تعذر التحقق من' : 'Verification'}{' '}
                <span className="cyan-gradient-text">{lang === 'ar' ? 'الموقع' : 'Failed'}</span>
              </h1>
              <p className="glass-subtitle" role="alert">{gateError}</p>
            </div>
            <button type="button" className="glass-primary-btn mt-4" onClick={() => window.location.reload()}>
              <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (licenseState?.enforcement === 'required' && licenseState.status !== 'active') {
    return <PreLoginLicense state={licenseState} onActivated={() => window.location.reload()} />;
  }

  if (deviceState && deviceState.enforcement === 'required' && !deviceState.authorized) {
    return (
      <PreLoginLicense
        state={licenseState || {
          enforcement: 'required',
          status: 'active',
          fingerprint: null,
          publicKeyConfigured: true,
          instanceSecretConfigured: true,
          expiresAt: null,
        }}
        deviceState={deviceState}
        onActivated={() => window.location.reload()}
      />
    );
  }

  return (
    <GlassyAuthForm
      onAuthenticated={(_actor: ServerActor) => {
        router.push(returnPath());
      }}
      systemName={systemName}
      logoUrl={logoUrl}
      subtitle={tagline}
      allowRegister={allowRegister}
      lang={lang}
      onToggleLang={() => setLang(prev => (prev === 'ar' ? 'en' : 'ar'))}
    />
  );
}
