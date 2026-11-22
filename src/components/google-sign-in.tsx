'use client';

import Script from 'next/script';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCspNonce } from '@/components/csp-nonce';

type CredentialResponse = { credential: string };
type GoogleIdentity = {
  initialize(options: { client_id: string; callback: (response: CredentialResponse) => void; auto_select: boolean }): void;
  renderButton(element: HTMLElement, options: { theme: 'outline'; size: 'large'; text: 'signin_with'; locale: string; width: number }): void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentity } };
  }
}

type Props = {
  lang: 'ar' | 'en';
  disabled?: boolean;
  onCredential: (credential: string) => void;
  clientId?: string;
};

/** Google owns account selection; only its signed ID token reaches the server. */
export default function GoogleSignIn({ lang, disabled = false, onCredential, clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID }: Props) {
  const nonce = useCspNonce();
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const disabledRef = useRef(disabled);
  const mounted = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  callback.current = onCredential;
  disabledRef.current = disabled;

  const render = useCallback(() => {
    const identity = window.google?.accounts?.id;
    if (!mounted.current || !clientId || !identity || !container.current) return;
    container.current.replaceChildren();
    identity.initialize({
      client_id: clientId,
      auto_select: false,
      callback: response => {
        if (mounted.current && !disabledRef.current && typeof response.credential === 'string' && response.credential) callback.current(response.credential);
      },
    });
    identity.renderButton(container.current, { theme: 'outline', size: 'large', text: 'signin_with', locale: lang, width: 300 });
    setReady(true);
    setFailed(false);
  }, [clientId, lang]);

  useEffect(() => {
    mounted.current = true;
    render();
    return () => { mounted.current = false; container.current?.replaceChildren(); };
  }, [render]);

  if (!clientId?.trim()) return <p className="glass-subtitle" role="status">{lang === 'ar' ? 'تسجيل الدخول عبر Google غير متاح حالياً. استخدم بيانات حسابك.' : 'Google sign-in is unavailable. Use your account credentials.'}</p>;

  return <div aria-busy={disabled}>
    <Script id="google-identity-services" src="https://accounts.google.com/gsi/client" nonce={nonce} strategy="afterInteractive" onReady={render} onError={() => setFailed(true)} />
    <div ref={container} style={{ display: 'flex', justifyContent: 'center', pointerEvents: disabled ? 'none' : undefined, opacity: disabled ? 0.6 : 1 }} inert={disabled} />
    {!ready && !failed && <p className="glass-subtitle" role="status">{lang === 'ar' ? 'جارٍ تجهيز تسجيل الدخول عبر Google…' : 'Loading Google sign-in…'}</p>}
    {failed && <p className="glass-subtitle" role="alert">{lang === 'ar' ? 'تعذر الاتصال بـ Google. استخدم بيانات حسابك أو أعد تحميل الصفحة.' : 'Google could not be reached. Use your account credentials or reload the page.'}</p>}
  </div>;
}
