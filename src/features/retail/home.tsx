'use client';

import { useEffect, useState, useRef } from "react";
import dynamic from 'next/dynamic';
import PreLoginLicense, { type PreLoginLicenseState, type DeviceLicenseState } from '@/components/prelogin-license';
import { getDeviceIdentity } from '@/lib/client/device-fingerprint';
import LoadingScreen from '@/components/loading-screen';
import type { ServerActor, ServerBootstrap, Lang } from '@/features/retail/models';
import { readJSON } from '@/features/retail/utilities';
import { MaintenanceScreen, BackendLogin } from '@/features/retail/login-screen';
const RetailHome=dynamic(()=>import('@/features/retail/retail-home').then(module=>module.RetailHome),{loading:()=> <LoadingScreen />});

export default function Home() {
    const [actor, setActor] = useState<ServerActor | null>(null);
    const [checking, setChecking] = useState(true);
    const [licenseState, setLicenseState] = useState<PreLoginLicenseState | null>(null);
    const [deviceState, setDeviceState] = useState<DeviceLicenseState | null>(null);
    const [licenseCheckError, setLicenseCheckError] = useState('');
    const [bootstrap, setBootstrap] = useState<ServerBootstrap | null>(null);
    const [backendError, setBackendError] = useState('');
    const [maintenance, setMaintenance] = useState(false);
    // The server and first client render must show the same loading text.
    // Browser preferences are applied only after hydration.
    const [systemName, setSystemName] = useState<string>('Nexus');
    const [brandLogoUrl, setBrandLogoUrl] = useState<string | null>(null);
    const [brandTagline, setBrandTagline] = useState<string>('');
    const [allowSelfRegistration, setAllowSelfRegistration] = useState<boolean>(true);
    const [lang, setLang] = useState<Lang>('ar');
    useEffect(() => {
        try {
            const name = localStorage.getItem('gerges_system_name');
            if (name) setSystemName(name);
            const cachedLogo = localStorage.getItem('gerges_brand_logo');
            if (cachedLogo) setBrandLogoUrl(cachedLogo);
            const stored = localStorage.getItem('gerges-lang');
            const language = stored === 'ar' || stored === 'en' ? stored : JSON.parse(stored || '"ar"');
            if (language === 'ar' || language === 'en') setLang(language);
        } catch { /* Invalid browser preferences retain the server defaults. */ }
    }, []);
    const bootstrapRequest = useRef(0);
    const catalogRequested = useRef(false);
    const toggleLang = () => {
        const next = lang === 'ar' ? 'en' : 'ar';
        setLang(next);
        if (typeof window !== 'undefined') {
            localStorage.setItem('gerges-lang', next);
            document.documentElement.lang = next;
            document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
        }
    };
    const hydrateBootstrap = async (currentActor?: ServerActor, includeCatalog = Boolean(bootstrap?.catalogLoaded) || catalogRequested.current) => {
        if (includeCatalog)
            catalogRequested.current = true;
        const requestNumber = ++bootstrapRequest.current;
        const selectedName = readJSON<string>('gerges-branch', 'كل الفروع');
        const selectedId = bootstrap?.branches.find(branch => branch.name === selectedName)?.id;
        const params = new URLSearchParams(selectedId ? { branchId: selectedId } : { branchName: selectedName });
        params.set('catalog', includeCatalog ? 'full' : 'summary');
        const boot = await fetch('/api/bootstrap?' + params.toString(), { credentials: 'include', cache: 'no-store' });
        if (requestNumber !== bootstrapRequest.current)
            return;
        if (!boot.ok) {
            if (boot.status === 401) {
                setActor(null);
                setBootstrap(null);
                window.dispatchEvent(new Event('gerges-session-changed'));
                throw new Error('SESSION_REQUIRED');
            }
            const payload = await boot.json().catch(() => ({}));
            throw new Error(payload?.error || (lang === 'ar' ? 'تعذر تحميل بيانات الخادم الأساسية.' : 'Failed to load core server bootstrap.'));
        }
        const b = await boot.json() as ServerBootstrap;
        if (requestNumber !== bootstrapRequest.current)
            return;
        catalogRequested.current = Boolean(b.catalogLoaded);
        setBootstrap(b);
        if (b.appSettings?.company) {
            setSystemName(b.appSettings.company);
            localStorage.setItem('gerges_system_name', b.appSettings.company);
        }
        setBackendError('');
        localStorage.removeItem('gerges-server-bootstrap');
        localStorage.removeItem('gerges-server-actor');
        if (Array.isArray(b.branches) && b.branches.length) {
            const names = ['كل الفروع', ...b.branches.map(x => x.name)];
            localStorage.setItem('gerges-branches', JSON.stringify(Array.from(new Set(names))));
        }
        localStorage.removeItem('gerges-users');
        return b;
    };
    useEffect(() => {
        let alive = true;
        const check = async () => {
            let license: PreLoginLicenseState;
            try {
                const response = await fetch('/api/license', { cache: 'no-store' });
                const payload = await response.json().catch(() => ({}));
                if (!response.ok)
                    throw new Error(payload.error || 'تعذر التحقق من ترخيص الموقع.');
                license = payload as PreLoginLicenseState;
                if (alive) {
                    setLicenseState(license);
                    setLicenseCheckError('');
                }
            }
            catch (error) {
                if (alive) {
                    setActor(null);
                    setBootstrap(null);
                    setLicenseCheckError(error instanceof Error ? error.message : 'تعذر التحقق من ترخيص الموقع.');
                    setChecking(false);
                }
                return;
            }
            if (license.enforcement === 'required' && license.status !== 'active') {
                if (alive) {
                    setActor(null);
                    setBootstrap(null);
                    setMaintenance(false);
                    setChecking(false);
                }
                return;
            }
            // Check per-device / per-browser authorization
            try {
                const devIdent = getDeviceIdentity();
                const devRes = await fetch('/api/device/status', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(devIdent),
                });
                if (devRes.ok) {
                    const devData = (await devRes.json()) as DeviceLicenseState;
                    if (alive)
                        setDeviceState(devData);
                }
            }
            catch (devErr) {
                console.error('Device status check failed:', devErr);
            }
            try {
                const [status, me] = await Promise.all([
                    fetch('/api/system/status', { cache: 'no-store' }).catch(() => null),
                    fetch('/api/me', { credentials: 'include', cache: 'no-store' }),
                ]);
                const statusData = status?.ok ? await status.json().catch(() => null) as {
                    enabled?: boolean;
                    systemName?: string;
                    logoUrl?: string | null;
                    brandTagline?: string;
                    showLogoOnLogin?: boolean;
                    allowSelfRegistration?: boolean;
                } | null : null;
                if (alive) {
                    setMaintenance(statusData?.enabled === true);
                    if (statusData?.systemName) {
                        setSystemName(statusData.systemName);
                        localStorage.setItem('gerges_system_name', statusData.systemName);
                    }
                    if (statusData) {
                        const visibleLogo = statusData.showLogoOnLogin !== false ? (statusData.logoUrl || null) : null;
                        setBrandLogoUrl(visibleLogo);
                        if (visibleLogo) localStorage.setItem('gerges_brand_logo', visibleLogo);
                        else localStorage.removeItem('gerges_brand_logo');
                        if (typeof statusData.brandTagline === 'string') setBrandTagline(statusData.brandTagline);
                        if (typeof statusData.allowSelfRegistration === 'boolean') setAllowSelfRegistration(statusData.allowSelfRegistration);
                    }
                }
                if (!me.ok) {
                    if (alive) {
                        setActor(null);
                        setBootstrap(null);
                        setBackendError('');
                    }
                    return;
                }
                const data = await me.json().catch(() => ({}));
                if (!data.actor) {
                    if (alive) {
                        setActor(null);
                        setBootstrap(null);
                    }
                    return;
                }
                if (!alive)
                    return;
                const a = data.actor as ServerActor;
                setActor(a);
                if (a.permissions.length === 0) {
                    if (alive) {
                        setBootstrap(null);
                        setBackendError('');
                    }
                    return;
                }
                try {
                    await hydrateBootstrap(a, false);
                }
                catch (error) {
                    if (alive && error instanceof Error && error.message !== 'SESSION_REQUIRED') {
                        setBackendError(error.message);
                    }
                }
            }
            catch {
                if (alive) {
                    setActor(null);
                    setBootstrap(null);
                }
            }
            finally {
                if (alive)
                    setChecking(false);
            }
        };
        void check();
        return () => { alive = false; };
    }, []);
    useEffect(() => {
        const refresh = () => {
            if (!actor)
                return;
            void hydrateBootstrap(actor).catch(error => {
                setBackendError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر تحديث بيانات الخادم.' : 'Failed to refresh server data.'));
            });
        };
        window.addEventListener('gerges-bootstrap-refresh', refresh);
        return () => window.removeEventListener('gerges-bootstrap-refresh', refresh);
    }, [actor, bootstrap]);
    const loginDone = async (a: ServerActor) => {
        ++bootstrapRequest.current;
        setBootstrap(null);
        setActor(a);
        window.dispatchEvent(new Event('gerges-session-changed'));
        setBackendError('');
        if (a.permissions.length === 0) return;
        try {
            await hydrateBootstrap(a, false);
        }
        catch (error) {
            if (error instanceof Error && error.message !== 'SESSION_REQUIRED') {
                setBackendError(error.message);
            }
        }
    };
    const refreshPendingActor = async () => {
        setBackendError('');
        try {
            const me = await fetch('/api/me', { credentials: 'include', cache: 'no-store' });
            if (me.status === 401) {
                setActor(null);
                setBootstrap(null);
                return;
            }
            const data = await me.json().catch(() => ({}));
            if (data?.actor) {
                await loginDone(data.actor as ServerActor);
            }
        } catch (error) {
            setBackendError(error instanceof Error ? error.message : (lang === 'ar' ? 'تعذر التحقق من الصلاحيات.' : 'Failed to refresh permissions.'));
        }
    };
    const logout = async () => {
        const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' } }).catch(() => null);
        if (!response?.ok) {
            setBackendError(lang === 'ar' ? 'تعذر تسجيل الخروج. أعد المحاولة.' : 'Failed to sign out. Please try again.');
            return;
        }
        ++bootstrapRequest.current;
        setActor(null);
        setBootstrap(null);
        catalogRequested.current = false;
        setBackendError('');
        window.dispatchEvent(new Event('gerges-session-changed'));
    };
    if (checking) {
        return (<LoadingScreen fullscreen systemName={systemName} logoUrl={brandLogoUrl} lang={lang} onToggleLang={toggleLang} label={lang === 'ar' ? 'جارٍ التحقق من ترخيص الموقع وجلسة الخادم...' : 'Verifying site license and server session...'} subtitle={lang === 'ar' ? 'يتم فحص أمان الجلسة والتحقق من سلامة بيئة العمل' : 'Verifying session security and environment integrity'}/>);
    }
    if (licenseCheckError)
        return (<div className="glassy-auth-container" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="glassy-bg-art" aria-hidden="true">
        <div className="wave-layer wave-1"/>
        <div className="wave-layer wave-2"/>
        <div className="wave-layer wave-3"/>
        <div className="radial-glow glow-cyan"/>
        <div className="radial-glow glow-blue"/>
      </div>
      <div className="glass-card-wrapper max-w-md w-full relative z-10 p-4">
        <div className="corner-bracket-top-left"/>
        <div className="corner-bracket-bottom-right"/>
        <div className="glass-card text-center">
          <div className="glass-card-topbar">
            <div className="glass-badge">
              <span className="badge-dot"/>
              <span>{lang === 'ar' ? 'Nexus POS • فحص الترخيص' : 'Nexus POS • License Check'}</span>
            </div>
          </div>
          <div className="glass-card-header">
            <h1 className="glass-title">
              {lang === 'ar' ? 'تعذر التحقق من' : 'Site Verification'} <span className="cyan-gradient-text">{lang === 'ar' ? 'الموقع' : 'Failed'}</span>
            </h1>
            <p className="glass-subtitle" role="alert">{licenseCheckError}</p>
          </div>
          <button className="glass-primary-btn mt-4" onClick={() => window.location.reload()}>
            <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</span>
          </button>
        </div>
      </div>
    </div>);
    if (licenseState?.enforcement === 'required' && licenseState.status !== 'active') {
        return <PreLoginLicense state={licenseState} onActivated={() => window.location.reload()}/>;
    }
    if (deviceState && deviceState.enforcement === 'required' && !deviceState.authorized) {
        return (<PreLoginLicense state={licenseState || {
                enforcement: 'required',
                status: 'active',
                fingerprint: null,
                publicKeyConfigured: true,
                instanceSecretConfigured: true,
                expiresAt: null,
            }} deviceState={deviceState} onActivated={() => window.location.reload()}/>);
    }
    if (!actor && maintenance)
        return <MaintenanceScreen onAuthenticated={(a) => { void loginDone(a); }} lang={lang} systemName={systemName} logoUrl={brandLogoUrl}/>;
    if (!actor)
        return <BackendLogin onAuthenticated={(a) => { void loginDone(a); }} systemName={systemName} logoUrl={brandLogoUrl} allowRegister={allowSelfRegistration} subtitle={brandTagline || undefined} lang={lang} onToggleLang={toggleLang}/>;
    if (!bootstrap) {
        if (actor.permissions.length === 0) {
            return (<div className="glassy-auth-container" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
              <div className="glassy-bg-art" aria-hidden="true">
                <div className="wave-layer wave-1"/>
                <div className="wave-layer wave-2"/>
                <div className="wave-layer wave-3"/>
                <div className="radial-glow glow-cyan"/>
                <div className="radial-glow glow-blue"/>
              </div>
              <div className="glass-card-wrapper max-w-md w-full relative z-10 p-4">
                <div className="corner-bracket-top-left"/>
                <div className="corner-bracket-bottom-right"/>
                <div className="glass-card text-center">
                  <div className="glass-card-topbar">
                    <div className="glass-badge">
                      <span className="badge-dot"/>
                      <span>{lang === 'ar' ? `${systemName} • مستخدم عادي` : `${systemName} • Normal User`}</span>
                    </div>
                  </div>
                  <div className="glass-card-header">
                    <h1 className="glass-title">
                      {lang === 'ar' ? 'أهلاً بك،' : 'Welcome,'} <span className="cyan-gradient-text">{actor.displayName || actor.username}</span>
                    </h1>
                    <p className="glass-subtitle" dir="ltr">@{actor.username}</p>
                    <p className="glass-subtitle">
                      {lang === 'ar'
                        ? 'حسابك مسجل ويعمل حالياً كمستخدم عادي بـ 0 صلاحيات. تواصل مع مسؤول النظام لمنحك صلاحيات العمل من لوحة الباك إند، ثم اضغط تحديث.'
                        : 'Your account is active as a normal user with 0 permissions. Ask an administrator to assign your permissions from the backend portal, then click refresh.'}
                    </p>
                  </div>
                  {backendError && <div className="glass-alert glass-alert-error" role="alert"><span>{backendError}</span></div>}
                  <div style={{ display: 'grid', gap: '0.75rem', marginTop: '1.25rem' }}>
                    <button type="button" className="glass-primary-btn" onClick={() => void refreshPendingActor()}>
                      <span>{lang === 'ar' ? 'تحديث والتحقق من الصلاحيات' : 'Refresh Permissions'}</span>
                    </button>
                    <button type="button" className="glass-secondary-btn" onClick={() => void logout()}>
                      <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>);
        }
        if (!backendError) {
            return (<LoadingScreen fullscreen systemName={systemName} lang={lang} onToggleLang={toggleLang} label={lang === 'ar' ? 'جارٍ تهيئة بيانات النظام...' : 'Initializing system data...'} subtitle={lang === 'ar' ? 'يتم إعداد الصلاحيات، كتالوج المنتجات، ومساحة العمل' : 'Preparing permissions, product catalog, and workspace'}/>);
        }
        return <div className="server-shell"><div className="server-card"><h1>{lang === 'ar' ? 'تحميل بيانات النظام' : 'System Data Loading'}</h1><p role="alert">{backendError}</p><div className="page-actions"><button onClick={() => void loginDone(actor)}>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</button>{actor.permissions.includes('system.admin') && <a className="primary" href="/backend">{lang === 'ar' ? 'لوحة الإدارة والترخيص' : 'Admin & License Portal'}</a>}<button onClick={() => void logout()}>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</button></div></div></div>;
    }
    return <>{backendError && <div className="backend-load-warning" role="alert">{backendError}</div>}<RetailHome serverBootstrap={bootstrap} onLoadCatalog={() => hydrateBootstrap(actor, true)}/></>;
}
