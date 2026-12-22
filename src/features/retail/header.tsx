'use client';

import { useEffect, useMemo, useState, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Bell, Globe2, Menu, RefreshCw, Moon, Sparkles, Sun } from "lucide-react";
import type { Lang, User, ServerNotification } from '@/features/retail/models';
import { readJSON, defaultBranches, notificationDestinations, brandDisplay, writeJSON } from '@/features/retail/utilities';
import { flat, tr } from '@/features/retail/navigation';
import { activeShellShortcut, shellHomeDestination, shellShortcuts, type ShellMode } from '@/features/retail/shell-navigation';
import { subscribeSharedRealtime } from '@/lib/client/use-realtime-refresh';

export function Header({ lang, setLang, branch, setBranch, onMenu, menuOpen = false, user, theme, setTheme, company, logo, onProfile, active = 'dashboard', go, systemMode = 'hybrid' }: {
    lang: Lang;
    setLang: (x: Lang) => void;
    branch: string;
    setBranch: (x: string) => void;
    onMenu: () => void;
    menuOpen?: boolean;
    user: User;
    theme: 'light' | 'dark';
    setTheme: (x: 'light' | 'dark') => void;
    company: string;
    logo?: string;
    onProfile: () => void;
    active?: string;
    go?: (id: string) => void;
    systemMode?: ShellMode;
}) {
    const branchList = readJSON<string[]>('gerges-branches', defaultBranches);
    const activeBranches = Array.from(new Set(['كل الفروع', ...branchList.filter(x => x !== 'كل الفروع')]));
    const [notifications, setNotifications] = useState<ServerNotification[]>([]);
    const [notificationOpen, setNotificationOpen] = useState(false);
    const [notificationPresent, setNotificationPresent] = useState(false);
    const [notificationLoading, setNotificationLoading] = useState(false);
    const [notificationError, setNotificationError] = useState('');
    const [hasAvatar, setHasAvatar] = useState(false);
    const [avatarVersion, setAvatarVersion] = useState(0);
    const [avatarImageFailed, setAvatarImageFailed] = useState(false);
    const [logoImageFailed, setLogoImageFailed] = useState(false);
    useEffect(() => { setLogoImageFailed(false); }, [logo]);
    const notificationRef = useRef<HTMLDivElement>(null);
    const notificationPanelRef = useRef<HTMLElement>(null);
    const [panelStyle, setPanelStyle] = useState<CSSProperties | undefined>(undefined);
    const notificationRequest = useRef<AbortController | null>(null);

    useEffect(() => {
        if (notificationOpen) {
            setNotificationPresent(true);
            return;
        }
        if (document.documentElement.classList.contains('no-animations') || (window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-override'))) {
            setNotificationPresent(false);
            return;
        }
        const timer = window.setTimeout(() => setNotificationPresent(false), 180);
        return () => window.clearTimeout(timer);
    }, [notificationOpen]);

    const canViewNotifications = user.permissions.includes('system.admin') || user.permissions.includes('notifications.view') || ['support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'].some(permission => user.permissions.includes(permission));

    useEffect(() => {
        let activeFlag = true;
        const refreshAvatar = async () => {
            try {
                const response = await fetch('/api/account/avatar', { method: 'HEAD', credentials: 'include', cache: 'no-store' });
                if (activeFlag) {
                    setHasAvatar(response.ok);
                    setAvatarVersion(Date.now());
                    setAvatarImageFailed(false);
                }
            } catch {
                if (activeFlag) setHasAvatar(false);
            }
        };
        void refreshAvatar();
        window.addEventListener('gerges-avatar-refresh', refreshAvatar);
        return () => {
            activeFlag = false;
            window.removeEventListener('gerges-avatar-refresh', refreshAvatar);
        };
    }, []);

    const loadNotifications = async () => {
        if (notificationRequest.current) return;
        const controller = new AbortController();
        notificationRequest.current = controller;
        setNotificationLoading(true);
        setNotificationError('');
        try {
            const response = await fetch('/api/notifications', { credentials: 'include', cache: 'no-store', signal: controller.signal });
            const data = await response.json().catch(() => ({})) as {
                notifications?: ServerNotification[];
                error?: string;
            };
            if (!response.ok) throw new Error(data.error || 'تعذر تحميل الإشعارات.');
            if (controller.signal.aborted) return;
            setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        } catch (cause) {
            if (!controller.signal.aborted) setNotificationError(cause instanceof Error ? cause.message : 'تعذر تحميل الإشعارات.');
        } finally {
            if (notificationRequest.current === controller) notificationRequest.current = null;
            if (!controller.signal.aborted) setNotificationLoading(false);
        }
    };

    useEffect(() => {
        if (!canViewNotifications) return;
        const refresh = () => { if (!document.hidden) void loadNotifications(); };
        refresh();
        const unsubscribe = subscribeSharedRealtime(type => {
            if (/^(notification:|support:|payment:|wallet:|inventory:)/.test(type)) {
                refresh();
            }
        });
        const timer = window.setInterval(refresh, 60000);
        window.addEventListener('gerges-notifications-refresh', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(timer);
            unsubscribe();
            window.removeEventListener('gerges-notifications-refresh', refresh);
            document.removeEventListener('visibilitychange', refresh);
            notificationRequest.current?.abort();
            notificationRequest.current = null;
        };
    }, [canViewNotifications]);

    useEffect(() => {
        if (!notificationOpen) return;
        const updatePosition = () => {
            const trigger = notificationRef.current;
            if (!trigger) return;
            const rect = trigger.getBoundingClientRect();
            const vw = window.innerWidth;
            const top = Math.min(window.innerHeight - 160, Math.max(12, Math.round(rect.bottom + 12)));
            if (vw <= 540) {
                setPanelStyle({ top, left: 10, right: 10, width: 'auto' });
            } else {
                const panelWidth = Math.min(380, vw - 24);
                const right = Math.max(12, Math.min(vw - panelWidth - 12, Math.round(vw - rect.right)));
                setPanelStyle({ top, right, left: 'auto', width: panelWidth });
            }
        };
        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        const closeOutside = (event: PointerEvent) => {
            if (event.target instanceof Node && !notificationRef.current?.contains(event.target) && !notificationPanelRef.current?.contains(event.target))
                setNotificationOpen(false);
        };
        const closeEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setNotificationOpen(false);
                notificationRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
            }
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeEscape);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeEscape);
        };
    }, [notificationOpen]);

    useEffect(() => {
        setNotificationOpen(false);
    }, [active]);

    const markNotificationRead = async (notification: ServerNotification) => {
        if (!notification.readAt) {
            try {
                const response = await fetch('/api/notifications', {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: notification.id })
                });
                const data = await response.json().catch(() => ({})) as { error?: string };
                if (!response.ok) throw new Error(data.error || 'تعذر تحديث حالة الإشعار.');
                setNotifications(current => current.map(item => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item));
                window.dispatchEvent(new Event('gerges-notifications-refresh'));
            } catch (cause) {
                setNotificationError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة الإشعار.');
                return false;
            }
        }
        return true;
    };

    const openNotification = async (notification: ServerNotification) => {
        if (!await markNotificationRead(notification)) return;
        setNotificationOpen(false);
        const destination = notification.entityType ? notificationDestinations[notification.entityType.toLowerCase()] : undefined;
        if (destination === 'support' && notification.entityId) {
            try { sessionStorage.setItem('gerges-open-support-ticket', notification.entityId); } catch { }
            window.dispatchEvent(new CustomEvent('gerges-support-open', { detail: notification.entityId }));
            window.dispatchEvent(new CustomEvent('gerges-go', { detail: destination }));
        } else if (destination) {
            window.dispatchEvent(new CustomEvent('gerges-go', { detail: destination }));
        } else {
            window.dispatchEvent(new CustomEvent('gerges-go', { detail: 'notifications' }));
        }
    };

    const unreadCount = notifications.filter(item => !item.readAt).length;
    const displayName = user.name || user.username || (lang === 'ar' ? 'المستخدم' : 'User');
    const displayUsername = user.username ? `@${user.username}` : '';
    const currentTrail = useMemo(() => {
        if (!active || active === 'dashboard')
            return [{ id: 'dashboard', ar: 'لوحة التحكم', en: 'Dashboard' }];
        if (active === 'profile')
            return [{ id: 'profile', ar: 'الملف الشخصي', en: 'Profile' }];
        if (active === 'notifications')
            return [{ id: 'notifications', ar: 'مركز الإشعارات', en: 'Notifications' }];
        if (active === 'support')
            return [{ id: 'support', ar: 'الدعم الفني', en: 'Support' }];
        const match = flat.find(item => item.id === active);
        if (match && match.trail.length > 0) return match.trail;
        return [{ id: active, ar: 'لوحة التحكم', en: 'Dashboard' }];
    }, [active]);
    const shortcuts = shellShortcuts(user.permissions, systemMode);
    const activeShortcut = activeShellShortcut(active);
    const navigate = (id: string) => go ? go(id) : window.dispatchEvent(new CustomEvent('gerges-go', { detail: id }));

    const portalTarget = typeof document !== 'undefined'
        ? (document.querySelector('.desco-shell') || document.body)
        : null;

    const notificationPanel = (notificationOpen || notificationPresent) ? (
        <section
            ref={notificationPanelRef}
            className={`notification-panel ${notificationOpen ? 'is-open' : 'is-closing'}`}
            id="notification-menu"
            style={panelStyle}
            aria-hidden={!notificationOpen}
            inert={!notificationOpen}
            aria-label={lang === 'ar' ? 'آخر الإشعارات' : 'Recent notifications'}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
        >
            <div className="notification-panel-head">
                <div>
                    <strong>{lang === 'ar' ? 'الإشعارات' : 'Notifications'}</strong>
                    <span>{lang === 'ar' ? `${unreadCount} غير مقروء` : `${unreadCount} unread`}</span>
                </div>
                <button
                    type="button"
                    className={`notification-refresh ${notificationLoading ? 'is-loading' : ''}`}
                    aria-disabled={notificationLoading}
                    aria-busy={notificationLoading}
                    onClick={() => void loadNotifications()}
                    aria-label={lang === 'ar' ? 'تحديث الإشعارات' : 'Refresh notifications'}
                >
                    <RefreshCw size={15}/>
                </button>
            </div>
            {notificationError && <p className="notification-inline-error" role="alert">{notificationError}</p>}
            <div className="notification-preview-list">
                {notificationLoading && notifications.length === 0 ? (
                    <p className="notification-empty">{lang === 'ar' ? 'جارٍ تحميل الإشعارات…' : 'Loading notifications…'}</p>
                ) : (
                    notifications.slice(0, 6).map(item => (
                        <button type="button" className={`notification-preview ${item.readAt ? '' : 'unread'}`} key={item.id} onClick={() => void openNotification(item)}>
                            <span className={`notification-severity severity-${item.severity.toLowerCase()}`}/>
                            <span className="notification-preview-copy">
                                <strong>{item.title}</strong>
                                <span>{item.body}</span>
                                <small>{new Date(item.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB')}</small>
                            </span>
                            {!item.readAt && <i className="notification-unread-dot"/>}
                        </button>
                    ))
                )}
                {!notificationLoading && notifications.length === 0 && (
                    <p className="notification-empty">{lang === 'ar' ? 'لا توجد إشعارات جديدة.' : 'You are all caught up.'}</p>
                )}
            </div>
            <button
                type="button"
                className="notification-view-all"
                onClick={() => {
                    setNotificationOpen(false);
                    window.dispatchEvent(new CustomEvent('gerges-go', { detail: 'notifications' }));
                }}
            >
                {lang === 'ar' ? 'عرض مركز الإشعارات' : 'View all notifications'}
            </button>
        </section>
    ) : null;

    return <header className="header desco-header" dir="ltr">
      <div className="desco-brand"><button type="button" className="mobile-menu" onClick={onMenu} aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'} aria-controls="desco-navigation-drawer" aria-expanded={menuOpen}><Menu size={20}/></button><button type="button" className="desco-brand-button" onClick={() => navigate(shellHomeDestination(user.permissions, systemMode))} aria-label={lang === 'ar' ? 'العودة إلى الرئيسية' : 'Go to home'}><span className={`desco-brand-symbol${logo && !logoImageFailed ? ' has-custom-logo' : ''}`}>{logo && !logoImageFailed ? <img src={logo} alt="" className="desco-brand-logo-img" onError={() => setLogoImageFailed(true)} /> : <Sparkles size={23}/>}</span><span className="desco-brand-copy" dir={lang === 'ar' ? 'rtl' : 'ltr'}><strong>{brandDisplay(company)}</strong><small key={`${active}-${lang}`} className="desco-current-location">{tr(currentTrail[currentTrail.length - 1], lang)}</small></span></button></div>
      <nav className="desco-header-tabs" aria-label={lang === 'ar' ? 'التنقل السريع' : 'Quick navigation'} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{shortcuts.map(item => <button type="button" key={item.id} className={`desco-topnav-link ${activeShortcut === item.id ? 'active' : ''}`} aria-current={activeShortcut === item.id ? 'page' : undefined} onClick={() => navigate(item.destination)}>{lang === 'ar' ? item.ar : item.en}</button>)}</nav>
      <div className="head-actions desco-header-actions"><select className="desco-branch-select" aria-label={lang === 'ar' ? 'الفرع الحالي' : 'Current branch'} title={lang === 'ar' ? 'الفرع الحالي' : 'Current branch'} dir={lang === 'ar' ? 'rtl' : 'ltr'} value={branch} onChange={e => { setBranch(e.target.value); writeJSON('gerges-branch', e.target.value); window.dispatchEvent(new Event('gerges-bootstrap-refresh')); }}>{activeBranches.map(b => <option key={b} value={b}>{lang === 'en' && b === 'كل الفروع' ? 'All branches' : b}</option>)}</select><button type="button" className="lang-switch" onClick={() => { const next = lang === 'ar' ? 'en' : 'ar'; document.documentElement.lang = next; setLang(next); }} title={lang === 'ar' ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'} aria-label={lang === 'ar' ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}><Globe2 size={16}/><span className="desco-action-label">{lang === 'ar' ? 'EN' : 'ع'}</span></button><button type="button" className="icon-btn" onClick={() => { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); localStorage.setItem('gerges-theme', next); document.documentElement.dataset.theme = next; }} title={theme === 'light' ? (lang === 'ar' ? 'التبديل إلى الوضع الداكن' : 'Switch to dark mode') : (lang === 'ar' ? 'التبديل إلى الوضع الفاتح' : 'Switch to light mode')} aria-label={lang === 'ar' ? 'تبديل الوضع' : 'Toggle theme'}>{theme === 'light' ? <Moon key="moon" className="desco-theme-icon" size={17}/> : <Sun key="sun" className="desco-theme-icon" size={17}/>}</button>{canViewNotifications && <div className="notification-control" ref={notificationRef} onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget) && !notificationPanelRef.current?.contains(event.relatedTarget)) setNotificationOpen(false); }}>
    <button type="button" className={`icon-btn notification-trigger ${notificationOpen ? 'selected' : ''}`} onClick={() => { const next = !notificationOpen; setNotificationOpen(next); if (next) void loadNotifications(); }} aria-label={lang === 'ar' ? 'الإشعارات' : 'Notifications'} aria-expanded={notificationOpen} aria-controls="notification-menu">
      <Bell size={17}/>{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {notificationPanel && (portalTarget ? createPortal(notificationPanel, portalTarget) : notificationPanel)}
  </div>}<button type="button" className="header-user-btn" title={`${displayName}${displayUsername ? ` (${displayUsername})` : ''}`} onClick={onProfile} aria-label={lang === 'ar' ? `ملف المستخدم: ${displayName}` : `User profile: ${displayName}`}><div className="avatar">{hasAvatar && !avatarImageFailed ? <img src={`/api/account/avatar?v=${avatarVersion}`} alt="" onError={() => setAvatarImageFailed(true)}/> : displayName.slice(0, 2).toUpperCase()}</div><div className="header-user-meta"><span className="header-user-name">{displayName}</span>{displayUsername && <span className="header-user-handle">{displayUsername}</span>}</div></button></div></header>;
}
