'use client';

import { useEffect, useState, useRef, useCallback } from "react";
import dynamic from 'next/dynamic';
import ServerDashboard from "@/components/server-dashboard";
import ActiveShifts from '@/components/active-shifts';
import { connectedView } from "@/lib/view-routing";
import { Settings as SettingsIcon } from "lucide-react";
import LoadingScreen from '@/components/loading-screen';
import LastSaleToast, { type LastSaleToastData } from '@/components/last-sale-toast';
import type { ServerBootstrap, Lang, User, Settings } from '@/features/retail/models';
import { seedUsers, defaultSettings, readJSON, writeJSON, brandDisplay } from '@/features/retail/utilities';
import { appearanceColorVariables, findAppearancePreset } from '@/features/retail/appearance-colors';
import { appearanceColorKeys } from '@/features/retail/appearance-presets';
import { readStoredTheme } from '@/lib/client/theme';
import { resolveWorkspaceTab, syncWorkspaceHistory, workspaceFromSearch } from '@/lib/client/workspace-navigation';
import { shellHomeDestination } from '@/features/retail/shell-navigation';
import { canOpenWorkspace } from '@/lib/client/navigation-access';
import { SupportCenter, ServerTransfers, ServerOnline, ServerInventory, ServerModule, ServerProducts, ServerSettings, ServerRestaurant, ServerResourcePage, ShiftWorkspace, ServerProductImport, ServerLabels, ServerBackup, WalletPaymentsPanel, ServerAction, ServerAccount, ServerPurchases, ServerWorkflowPage, ServerInvoice } from '@/features/retail/workspace-loaders';
import { ErrorState, workspaceLoading } from '@/features/retail/ui-states';
import { Sidebar } from '@/features/retail/sidebar';
import { Header } from '@/features/retail/header';
const NotificationsPage=dynamic(()=>import('@/features/retail/notifications').then(module=>module.NotificationsPage),{loading:workspaceLoading});
const POSPage=dynamic(()=>import('@/features/retail/pos-workspace').then(module=>module.POSPage),{loading:workspaceLoading});
const SalesReturnsPage=dynamic(()=>import('@/features/retail/sales-returns').then(module=>module.SalesReturnsPage),{loading:workspaceLoading});
const OnlineImportPage=dynamic(()=>import('@/features/retail/online-import').then(module=>module.OnlineImportPage),{loading:workspaceLoading});
const ReportsPage=dynamic(()=>import('@/features/retail/reports').then(module=>module.ReportsPage),{loading:workspaceLoading});
const DesignControls=dynamic(()=>import('@/features/retail/appearance').then(module=>module.DesignControls),{loading:workspaceLoading});

export function RetailHome({ serverBootstrap, onLoadCatalog }: {
    serverBootstrap?: ServerBootstrap | null;
    onLoadCatalog: () => Promise<ServerBootstrap | undefined>;
}) {
    useEffect(() => {
        document.documentElement.dataset.shell = 'desco';
        return () => { delete document.documentElement.dataset.shell; };
    }, []);
    const [preferenceSaveError, setPreferenceSaveError] = useState(false);
    const [preferenceSaving, setPreferenceSaving] = useState(false);
    const [preferenceRetry, setPreferenceRetry] = useState(0);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState('');
    const [ready, setReady] = useState(false);
    const [lang, setLang] = useState<Lang>('ar');
    const [theme, setTheme] = useState<'light' | 'dark'>('dark');
    const homeDestination = shellHomeDestination(serverBootstrap?.actor.permissions || [], serverBootstrap?.appSettings?.systemMode || defaultSettings.systemMode);
    const [active, setActive] = useState(homeDestination);
    const [expanded, setExpanded] = useState(new Set<string>(['nav-sales', 'nav-inventory']));
    const [branch, setBranch] = useState('كل الفروع');
    const [mobile, setMobile] = useState(false);
    const [users, setUsers] = useState<User[]>(seedUsers);
    const [settings, setSettings] = useState<Settings>(defaultSettings);
    const [profile, setProfile] = useState(false);
    const [lastInvoice, setLastInvoice] = useState<LastSaleToastData | null>(null);
    const [previewSaleId, setPreviewSaleId] = useState<string>('');
    const [dismissedAnnouncement, setDismissedAnnouncement] = useState<string>('');
    const go = useCallback((id: string) => {
        const destination = resolveWorkspaceTab(id);
        if (!destination) return;
        if (destination === 'backend') { window.location.href = '/backend'; return; }
        syncWorkspaceHistory(window.history, window.location.href, destination, homeDestination);
        setActive(destination);
        setMobile(false);
        window.scrollTo(0, 0);
    }, [homeDestination]);
    const catalogRequest = useRef(onLoadCatalog);
    const catalogRequestVersion = useRef(0);
    const catalogView = connectedView(active)?.view;
    const needsCatalog = canOpenWorkspace(active,serverBootstrap?.actor.permissions || []) && (['pos', 'pos-new', 'report-online-import'].includes(active) || ['restaurant', 'purchases', 'labels'].includes(catalogView || ''));
    useEffect(() => { catalogRequest.current = onLoadCatalog; }, [onLoadCatalog]);
    const loadCatalog = useCallback(async () => {
        const requestVersion = ++catalogRequestVersion.current;
        setCatalogError('');
        setCatalogLoading(true);
        try {
            await catalogRequest.current();
        } catch (cause) {
            if (requestVersion === catalogRequestVersion.current)
                setCatalogError(cause instanceof Error ? cause.message : 'تعذر تحميل كتالوج المنتجات.');
        } finally {
            if (requestVersion === catalogRequestVersion.current)
                setCatalogLoading(false);
        }
    }, []);
    useEffect(() => {
        if (!ready || !needsCatalog || serverBootstrap?.catalogLoaded) {
            ++catalogRequestVersion.current;
            setCatalogLoading(false);
            setCatalogError('');
            return;
        }
        void loadCatalog();
        return () => { ++catalogRequestVersion.current; };
    }, [ready, active, needsCatalog, serverBootstrap?.catalogLoaded, loadCatalog]);
    useEffect(() => { setLang(readJSON('gerges-lang', 'ar')); const savedTheme = serverBootstrap?.preferences?.theme ?? readStoredTheme(); setTheme(savedTheme); document.documentElement.dataset.theme = savedTheme; setBranch(readJSON('gerges-branch', 'كل الفروع')); setUsers(seedUsers); localStorage.removeItem('gerges-users'); setSettings({ ...defaultSettings, ...serverBootstrap?.appSettings, ...serverBootstrap?.preferences?.appearance }); setLang(serverBootstrap?.preferences?.language || readJSON('gerges-lang', 'ar')); setReady(true); }, []);
    useEffect(() => {
        const restoreWorkspace = () => {
            const destination = workspaceFromSearch(window.location.search, homeDestination);
            if (destination === 'backend') { window.location.href = '/backend'; return; }
            syncWorkspaceHistory(window.history, window.location.href, destination, homeDestination, 'replace');
            setActive(destination);
            setMobile(false);
        };
        restoreWorkspace();
        window.addEventListener('popstate', restoreWorkspace);
        return () => window.removeEventListener('popstate', restoreWorkspace);
    }, [homeDestination]);
    useEffect(() => { const h = (e: Event) => { const id = (e as CustomEvent).detail; if (typeof id === 'string') go(id); }; window.addEventListener('gerges-go', h); return () => window.removeEventListener('gerges-go', h); }, [go]);
    useEffect(() => {
        const onSelectBranch = (e: Event) => {
            const nextBranch = (e as CustomEvent).detail;
            if (typeof nextBranch === 'string' && nextBranch.trim()) {
                setBranch(nextBranch);
                writeJSON('gerges-branch', nextBranch);
                window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
            }
        };
        window.addEventListener('gerges-select-branch', onSelectBranch);
        return () => window.removeEventListener('gerges-select-branch', onSelectBranch);
    }, []);
    useEffect(() => { if (ready) {
        writeJSON('gerges-settings', settings);
        window.dispatchEvent(new Event('gerges-motion-preferences'));
    } }, [settings, ready]);
    useEffect(() => { if (!ready)
        return; const root = document.documentElement; const dark = theme === 'dark'; localStorage.setItem('gerges-lang', lang); root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr'; localStorage.setItem('gerges-theme', theme); root.dataset.theme = theme; if (dark) {
        root.style.setProperty('--gold', '#fbbf24');
        root.style.setProperty('--muted', '#94a3b8');
        root.style.setProperty('--line', 'rgba(148, 163, 184, 0.12)');
        root.style.setProperty('--control-bg', 'rgba(30, 41, 59, 0.75)');
        root.style.setProperty('--surface-soft', 'rgba(30, 41, 59, 0.45)');
        root.style.setProperty('--surface-strong', 'rgba(30, 41, 59, 0.8)');
        root.style.setProperty('--focus-ring', 'rgba(96, 165, 250, 0.35)');
    }
    else {
        root.style.setProperty('--gold', '#d97706');
        root.style.setProperty('--muted', '#57534e');
        root.style.setProperty('--line', 'rgba(231, 229, 228, 0.9)');
        root.style.setProperty('--control-bg', 'rgba(255, 255, 255, 0.98)');
        root.style.setProperty('--surface-soft', 'rgba(245, 245, 244, 0.85)');
        root.style.setProperty('--surface-strong', 'rgba(231, 229, 228, 0.95)');
        root.style.setProperty('--focus-ring', 'rgba(29, 78, 216, 0.25)');
    }
        for (const [property, value] of Object.entries(appearanceColorVariables(theme, settings))) root.style.setProperty(property, value);
        root.style.setProperty('--state-ok-bg', 'rgba(16, 185, 129, 0.2)'); root.style.setProperty('--state-warn-bg', 'rgba(245, 158, 11, 0.2)'); root.style.setProperty('--state-error-bg', 'rgba(239, 68, 68, 0.2)'); root.style.setProperty('--radius', `${settings.borderRadius || 20}px`); root.style.setProperty('--font-family', `${settings.fontFamily || 'Cairo'}, Tahoma, Arial, sans-serif`); root.style.setProperty('--font-scale', String(settings.fontScale / 100)); root.style.setProperty('--sidebar-width', `${settings.sidebarWidth || 290}px`); root.style.setProperty('--content-max-width', settings.contentWidth === 'full' ? 'none' : settings.contentWidth === 'standard' ? '1280px' : '1750px'); root.style.setProperty('--control-radius', `${settings.controlRadius || 12}px`); root.classList.toggle('compact-layout', settings.compactLayout); root.classList.toggle('no-animations', !settings.showAnimations); root.classList.toggle('motion-override', Boolean(settings.showAnimations && settings.respectReducedMotion === false)); }, [lang, theme, settings, ready]);
    useEffect(() => { if (serverBootstrap)
        setSettings(current => ({ ...current, ...serverBootstrap.appSettings, ...serverBootstrap.preferences?.appearance })); }, [serverBootstrap?.appSettings, serverBootstrap?.preferences]);
    useEffect(() => {
        if (!ready) return;
        const preset = findAppearancePreset(settings);
        if (preset) {
            const activeColors = preset.colors[theme];
            const needsSync = appearanceColorKeys.some(k => settings[k] !== activeColors[k]);
            if (needsSync) {
                setSettings(current => ({ ...current, ...activeColors }));
            }
        }
    }, [theme, ready]);
    useEffect(() => {
        if (!ready)
            return;
        let current = true;
        const timer = setTimeout(async () => {
            setPreferenceSaving(true);
            const controller = new AbortController();
            const requestTimeout = setTimeout(() => controller.abort(), 15000);
            try {
                const response = await fetch('/api/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appearance: settings, language: lang, theme }), signal: controller.signal });
                if (!response.ok)
                    throw new Error('Preference save failed');
                if (current)
                    setPreferenceSaveError(false);
            }
            catch {
                if (current)
                    setPreferenceSaveError(true);
            }
            finally {
                clearTimeout(requestTimeout);
                if (current)
                    setPreferenceSaving(false);
            }
        }, 600);
        return () => { current = false; clearTimeout(timer); };
    }, [settings, lang, theme, ready, preferenceRetry]);
    const user: User = serverBootstrap ? { id: 1, name: serverBootstrap.actor.displayName, username: serverBootstrap.actor.username, role: 'Server RBAC', branch: serverBootstrap.actor.branchId || '', active: true, permissions: serverBootstrap.actor.permissions } : users[0] || seedUsers[0];
    if (!ready)
        return <LoadingScreen fullscreen systemName={settings.company || 'نيكسوس'} lang={lang} onToggleLang={() => setLang(l => l === 'ar' ? 'en' : 'ar')} label={lang === 'ar' ? `${settings.company || 'نيكسوس'} — جارٍ تحميل النظام` : `${settings.company || 'Nexus'} — Loading system`} subtitle={lang === 'ar' ? 'الرجاء الانتظار، يتم تجهيز بيئة العمل والتحقق من الجلسة' : 'Please wait, preparing workspace and verifying session'}/>;
    const selectedBranchId = branch === 'كل الفروع' ? undefined : serverBootstrap?.branches.find(item => item.name === branch)?.id;
    const serverView = connectedView(active);
    const content = !canOpenWorkspace(active,user.permissions) ? <ErrorState title={lang === 'ar' ? 'ليس لديك صلاحية لهذه الشاشة' : 'You do not have access to this workspace'} message={lang === 'ar' ? 'اختر شاشة متاحة من القائمة أو تواصل مع المسؤول.' : 'Choose an available workspace or contact your administrator.'} action={() => go(homeDestination)} actionLabel={lang === 'ar' ? 'العودة للرئيسية' : 'Go to home'}/> : active === 'support' && serverBootstrap ? <SupportCenter lang={lang} branches={serverBootstrap.branches} branchId={selectedBranchId} actorBranchId={serverBootstrap.actor.branchId} actorId={serverBootstrap.actor.id} permissions={serverBootstrap.actor.permissions}/> : active === 'notifications' ? <NotificationsPage lang={lang}/> : serverView && serverBootstrap ? (serverView.view === 'transfers' ? <ServerTransfers key={serverView.view} lang={lang} nodeId={active} permissions={serverBootstrap.actor.permissions}/> : serverView.view === 'online' ? <ServerOnline key={serverView.view} lang={lang} nodeId={active === 'online' ? 'online-dashboard' : active} permissions={serverBootstrap.actor.permissions}/> : serverView.view === 'inventory-control' ? <ServerInventory key={serverView.view} lang={lang} nodeId={active} permissions={serverBootstrap.actor.permissions}/> : ['loyalty', 'rewards', 'giftcards', 'campaigns', 'batches', 'supplier-returns'].includes(serverView.view) ? <ServerModule key={serverView.view} module={serverView.view} lang={lang} permissions={user.permissions}/> : serverView.view === 'products' ? <ServerProducts key={serverView.view} lang={lang} bootstrap={serverBootstrap} initialCreate={['product-add', 'warehouse-product-add'].includes(active)} initialFilter={active === 'product-archive' ? 'archived' : 'active'}/> : serverView.view === 'settings' ? <ServerSettings lang={lang}/> : serverView.view === 'restaurant' ? <ServerRestaurant key={serverView.view} lang={lang} bootstrap={serverBootstrap} nodeId={active}/> : serverView.view === 'recipes' ? <><ServerResourcePage resource='recipes' lang={lang}/><ServerResourcePage resource='recipe-items' lang={lang}/></> : serverView.view === 'shifts' ? <ShiftWorkspace lang={lang} serverBootstrap={serverBootstrap}/> : serverView.view === 'product-import' ? <ServerProductImport lang={lang} branches={serverBootstrap.branches}/> : serverView.view === 'labels' ? <ServerLabels lang={lang} bootstrap={serverBootstrap}/> : serverView.view === 'backup' ? <ServerBackup lang={lang}/> : serverView.view === 'wallet-payments' ? <WalletPaymentsPanel lang={lang} permissions={serverBootstrap.actor.permissions}/> : serverView.kind === 'action' ? <ServerAction key={serverView.view} action={serverView.view} lang={lang}/> : serverView.view === 'account' ? <ServerAccount lang={lang}/> : serverView.view === 'purchases' ? <ServerPurchases lang={lang} bootstrap={serverBootstrap}/> : serverView.kind === 'resource' ? <ServerResourcePage key={serverView.view} resource={serverView.view} lang={lang}/> : <ServerWorkflowPage key={serverView.view} view={serverView.view} lang={lang} bootstrap={serverBootstrap} branchId={selectedBranchId} nodeId={active}/>)
        : active === 'dashboard' ? <ServerDashboard lang={lang} go={go} permissions={serverBootstrap?.actor.permissions || []} branchId={selectedBranchId}/>
            : ['pos', 'pos-new'].includes(active) ? <POSPage lang={lang} products={[]} settings={settings} serverBootstrap={serverBootstrap} branchId={selectedBranchId} onDone={inv => setLastInvoice(inv)}/>
                : ['shifts', 'shift-open', 'shift-current', 'shift-close', 'shift-history', 'open-shifts', 'shift-history2', 'shift-match', 'cash-in', 'cash-out', 'cash-review', 'pos-shifts', 'pos-cash'].includes(active) ? <ShiftWorkspace lang={lang} serverBootstrap={serverBootstrap}/>
                    : ['pos-returns', 'sales-return-new', 'sales-return-review'].includes(active) ? <SalesReturnsPage lang={lang} active={active} branchId={selectedBranchId}/>
                        : active === 'report-online-import' ? <OnlineImportPage lang={lang} serverBootstrap={serverBootstrap}/>
                            : ['reports', 'report-daily', 'report-branch-sales', 'report-products', 'report-margin', 'report-payment-methods', 'report-shifts', 'report-cash', 'report-cashier-drawer', 'report-cash-difference', 'report-returns', 'report-online-orders', 'report-online-sales', 'report-online-returns', 'report-online-profit'].includes(active) ? <ReportsPage lang={lang} reportId={active === 'reports' ? 'report-daily' : active} branches={serverBootstrap?.branches || []}/>
                                : active === 'backend' ? <div className="page"><a className="primary" href="/backend">{lang === 'ar' ? 'فتح إدارة الباك إند' : 'Open backend administration'}</a></div>
                                    : <ErrorState title={lang === 'ar' ? 'الشاشة غير متاحة' : 'Page unavailable'} message={lang === 'ar' ? 'تعذر الوصول إلى شاشة مرتبطة بالخادم. أعد تحميل الصفحة.' : 'A connected workspace could not be loaded. Reload this page.'} action={() => window.location.reload()}/>;
    const retryCatalog = () => { if (needsCatalog) void loadCatalog(); };
    const keyedContent = <div key={active} className="page-transition-enter" style={{ display: 'contents' }}>{needsCatalog && catalogLoading ? <LoadingScreen label={lang === 'ar' ? 'جارٍ تجهيز بيانات المنتجات' : 'Loading product data'} subtitle={lang === 'ar' ? 'يتم مزامنة الأصناف والأسعار مع الخادم' : 'Synchronizing catalog items with the server'}/> : needsCatalog && catalogError ? <ErrorState title={lang === 'ar' ? 'تعذر تحميل بيانات الصفحة' : 'Page data could not be loaded'} message={catalogError} action={retryCatalog} actionLabel={lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}/> : content}</div>;
    const preferenceSaveStatus = preferenceSaveError && <div className="server-error preferences-save-status" role="alert"><span>{lang === 'ar' ? 'تعذر حفظ التفضيلات. إعدادات العرض الحالية ما زالت مطبقة.' : 'Preferences could not be saved. Your current display settings are still applied.'}</span><button type="button" disabled={preferenceSaving} onClick={() => { setPreferenceSaving(true); setPreferenceRetry(value => value + 1); }}>{preferenceSaving ? (lang === 'ar' ? 'جارٍ إعادة المحاولة…' : 'Retrying…') : (lang === 'ar' ? 'إعادة المحاولة' : 'Retry')}</button></div>;
    const announcementText = (settings.announcementText || '').trim();
    const showAnnouncement = Boolean(settings.announcementEnabled && announcementText && dismissedAnnouncement !== announcementText);
    const announcementTone = settings.announcementTone === 'warning' || settings.announcementTone === 'success' ? settings.announcementTone : 'info';
    const customFooter = (settings.footerText || '').trim();
    return <div className="app desco-shell"><Sidebar permissions={user.permissions} systemMode={settings.systemMode} lang={lang} expanded={expanded} setExpanded={setExpanded} active={active} setActive={go} mobile={mobile} setMobile={setMobile} company={settings.company} logo={settings.logo}/><main className="content"><Header lang={lang} setLang={setLang} branch={branch} setBranch={setBranch} onMenu={() => setMobile(current => !current)} menuOpen={mobile} user={user} theme={theme} setTheme={setTheme} company={settings.company} logo={settings.logo} systemMode={settings.systemMode} onProfile={() => go('profile')} active={active} go={go}/>{lastInvoice && <LastSaleToast sale={lastInvoice} lang={lang} onClose={() => setLastInvoice(null)} onViewInvoice={saleId => setPreviewSaleId(saleId)}/>}{previewSaleId && <ServerInvoice key={previewSaleId} saleId={previewSaleId} lang={lang} onClose={() => setPreviewSaleId('')}/>}<div className="workspace">{showAnnouncement && <div className={`system-announcement-banner tone-${announcementTone}`} role="status"><span>{announcementText}</span><button type="button" onClick={() => setDismissedAnnouncement(announcementText)} aria-label={lang === 'ar' ? 'إخفاء الإعلان' : 'Dismiss announcement'}>×</button></div>}{preferenceSaveStatus}<ActiveShifts lang={lang} branchId={selectedBranchId} canView={user.permissions.includes('cash.view') || user.permissions.includes('system.admin')} onOpen={() => go('shifts')}/>{['settings', 'settings-general'].includes(active) && <details className="account-appearance-disclosure"><summary>{lang === 'ar' ? 'تخصيص مظهر حسابك' : 'Customize your account appearance'}<small>{lang === 'ar' ? 'تفضيلات شخصية محفوظة لحسابك فقط' : 'Personal preferences saved for your account only'}</small></summary><DesignControls lang={lang} theme={theme} settings={settings} setSettings={setSettings}/></details>}{keyedContent}</div>{settings.showFooter !== false && <footer>{customFooter ? <>{customFooter} • </> : null}{brandDisplay(settings.company)} • POS & Inventory • {theme === 'dark' ? (lang === 'ar' ? 'الوضع الداكن' : 'Dark mode') : (lang === 'ar' ? 'الوضع الفاتح' : 'Light mode')} • {lang === 'ar' ? 'العمليات المعتمدة محفوظة في قاعدة البيانات' : 'Connected operations saved in the database'} • {lang === 'ar' ? 'تصميم وتطوير: ' : 'Design by '}<a href="https://gergessabrykahool.github.io/Gerges-sabry/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary, #9bbcff)', textDecoration: 'underline', fontWeight: 600 }}>Gerges Sabry</a></footer>}</main></div>;
}
