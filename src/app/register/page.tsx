"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import GlassyAuthForm, { type ServerActor } from '@/components/glassy-auth-form';
import LoadingScreen from '@/components/loading-screen';

export default function RegisterPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [systemName, setSystemName] = useState('Nexus POS');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [tagline, setTagline] = useState<string | undefined>(undefined);
  const [allowRegister, setAllowRegister] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/api/me', { credentials: 'include' }).then(res => res.json()).catch(() => ({})),
      fetch('/api/branding', { cache: 'no-store' }).then(res => res.ok ? res.json() : null).catch(() => null),
    ]).then(([data, branding]) => {
      if (!alive) return;
      if (branding) {
        if (branding.company) setSystemName(branding.company);
        setLogoUrl(branding.showLogoOnLogin !== false ? (branding.logoUrl || null) : null);
        if (branding.brandTagline) setTagline(branding.brandTagline);
        if (typeof branding.allowSelfRegistration === 'boolean') setAllowRegister(branding.allowSelfRegistration);
      }
      if (data?.actor) {
        router.replace('/');
      } else {
        setChecking(false);
      }
    }).catch(() => {
      if (alive) setChecking(false);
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
        label={lang === 'ar' ? 'جارٍ فحص الجلسة...' : 'Checking session...'}
        subtitle={lang === 'ar' ? 'يرجى الانتظار' : 'Please wait'}
      />
    );
  }

  return (
    <GlassyAuthForm
      initialMode="signup"
      allowRegister={allowRegister}
      onAuthenticated={(_actor: ServerActor) => {
        router.push('/');
      }}
      systemName={systemName}
      logoUrl={logoUrl}
      subtitle={tagline}
      lang={lang}
      onToggleLang={() => setLang(prev => (prev === 'ar' ? 'en' : 'ar'))}
    />
  );
}
