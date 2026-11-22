"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import GlassyAuthForm, { type ServerActor } from '@/components/glassy-auth-form';
import LoadingScreen from '@/components/loading-screen';
import { safeNextPath } from '@/lib/client/safe-next-path';

// Reads `?next=` on the client only (avoids a Suspense boundary for useSearchParams) and validates it.
const returnPath = () => typeof window === 'undefined' ? '/' : safeNextPath(new URLSearchParams(window.location.search).get('next'));

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [lang, setLang] = useState<'ar' | 'en'>('ar');

  useEffect(() => {
    let alive = true;
    fetch('/api/me', { credentials: 'include' })
      .then(res => res.json())
      .then(data => {
        if (!alive) return;
        if (data?.actor) {
          router.replace(returnPath());
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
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
        label={lang === 'ar' ? 'جارٍ التحقق من الجلسة...' : 'Checking session...'}
        subtitle={lang === 'ar' ? 'يرجى الانتظار' : 'Please wait'}
      />
    );
  }

  return (
    <GlassyAuthForm
      onAuthenticated={(_actor: ServerActor) => {
        router.push(returnPath());
      }}
      systemName="Nexus ERP POS"
      lang={lang}
      onToggleLang={() => setLang(prev => (prev === 'ar' ? 'en' : 'ar'))}
    />
  );
}
