'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onlinePages, canOpenOnline } from "@/lib/online-config";
import { ChevronLeft, LayoutGrid, LogOut, Search, X } from "lucide-react";
import type { Lang, Settings, Node } from '@/features/retail/models';
import { brandDisplay } from '@/features/retail/utilities';
import { groupNavigation, menuItems, flatten, tr } from '@/features/retail/navigation';
import { shellHomeDestination } from '@/features/retail/shell-navigation';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';
import { accessibleNavigation } from '@/lib/client/navigation-access';

export function Sidebar({ lang, expanded, setExpanded, active, setActive, mobile, setMobile, company, logo, systemMode, permissions }: {
    lang: Lang;
    expanded: Set<string>;
    setExpanded: React.Dispatch<React.SetStateAction<Set<string>>>;
    active: string;
    setActive: (id: string) => void;
    mobile: boolean;
    setMobile: (v: boolean) => void;
    company: string;
    logo?: string;
    systemMode: Settings['systemMode'];
    permissions: string[];
}) {
    const [query, setQuery] = useState('');
    const [openGroup, setOpenGroup] = useState<string | null>(null);
    const [lastGroup, setLastGroup] = useState<string | null>(null);
    const [lastMobile, setLastMobile] = useState(false);
    const [drawerPresent, setDrawerPresent] = useState(false);
    const [logoutError, setLogoutError] = useState('');
    const [logoFailed, setLogoFailed] = useState(false);
    useEffect(() => { setLogoFailed(false); }, [logo]);
    const searchRef = useRef<HTMLInputElement>(null);
    const drawerOpen = mobile || openGroup !== null;
    useEffect(() => {
        if (openGroup !== null) setLastGroup(openGroup);
    }, [openGroup]);
    useEffect(() => {
        if (drawerOpen) setLastMobile(mobile);
    }, [drawerOpen, mobile]);
    useEffect(() => {
        if (drawerOpen) {
            setDrawerPresent(true);
            return;
        }
        if (document.documentElement.classList.contains('no-animations') || (window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-override'))) {
            setDrawerPresent(false);
            setQuery('');
            return;
        }
        const timer = window.setTimeout(() => { setDrawerPresent(false); setQuery(''); }, 260);
        return () => window.clearTimeout(timer);
    }, [drawerOpen]);
    const closeDrawer = useCallback(() => { setOpenGroup(null); setMobile(false); }, [setMobile]);
    const drawerRef = useDialogAccessibility<HTMLElement>(drawerOpen, closeDrawer, { initialFocus: 'input' });
    const brandWords = brandDisplay(company).split(/\s+/);
    const permissionsKey = useMemo(() => permissions.slice().sort().join(','), [permissions]);
    const visibleTop = useMemo(() => accessibleNavigation(groupNavigation(menuItems
        .filter(n => n.id !== 'online' || canOpenOnline(permissions))
        .filter(n => n.id !== 'notifications' || permissions.includes('system.admin') || permissions.includes('notifications.view') || ['support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'].some(permission => permissions.includes(permission)))
        .map(n => n.id === 'online' ? { ...n, children: n.children?.filter(child => permissions.includes('system.admin') || permissions.includes(onlinePages.find(page => page.id === child.id)?.permission || 'online.view')) } : n)
        .filter(n => systemMode === 'hybrid' || (systemMode === 'restaurant' ? ['dashboard', 'pos', 'restaurant', 'online', 'branches', 'reports', 'shifts', 'contacts', 'crm', 'accounting', 'finance-center', 'hr', 'settings', 'support'].includes(n.id) : n.id !== 'restaurant'))
        .filter(n => n.id !== 'support' || permissions.includes('system.admin') || ['support.view', 'support.create', 'support.reply', 'support.manage', 'support.approve', 'support.assign'].some(permission => permissions.includes(permission)))
        .map(n => n.id === 'settings' ? { ...n, children: n.children?.filter(child => {
            const admin = permissions.includes('system.admin');
            const canEditSiteSettings = admin || ['settings.identity', 'settings.tax', 'settings.sales', 'settings.receipts', 'settings.operations', 'settings.inventory'].some(permission => permissions.includes(permission));
            const canEditOperations = admin || permissions.includes('settings.operations');
            const canEditPosPolicies = admin || ['settings.sales', 'settings.receipts', 'settings.operations'].some(permission => permissions.includes(permission));
            const canAccessBackend = admin || permissions.includes('backend.view');
            return (child.id !== 'backend' || canAccessBackend)
                && (child.id !== 'settings-general' || canEditSiteSettings)
                && (child.id !== 'settings-system' || canEditOperations)
                && (child.id !== 'settings-pos' || canEditPosPolicies)
                && (child.id !== 'settings-users' ||
                    (admin || (permissions.includes('backend.users') && (permissions.includes('users.view') || permissions.includes('users.manage')))));
        }) } : n)), permissions), [permissionsKey, systemMode]);
    const flat = useMemo(() => flatten(visibleTop), [visibleTop]);
    const queryText = query.trim().toLowerCase();
    const matchedIds = useMemo(() => queryText ? new Set(flat.filter(item => !item.node.groupOnly && tr(item.node, lang).toLowerCase().includes(queryText)).flatMap(item => item.trail.map(node => node.id))) : null, [queryText, flat, lang]);
    const activeAncestors = useMemo(() => flat.find(item => item.id === active)?.trail.slice(0, -1).map(node => node.id) || [], [flat, active]);
    const activeAncestorsKey = activeAncestors.join('|');
    useEffect(() => {
        if (!activeAncestors.length)
            return;
        setExpanded(current => {
            let missing = false;
            for (const id of activeAncestors) {
                if (!current.has(id)) {
                    missing = true;
                    break;
                }
            }
            if (!missing)
                return current;
            return new Set([...current, ...activeAncestors]);
        });
    }, [activeAncestorsKey, setExpanded]);
    const toggle = (id: string) => setExpanded(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; });
    const render = (nodes: Node[], depth = 0) => nodes.map((n, index) => {
        const I = n.icon;
        const open = matchedIds ? matchedIds.has(n.id) : expanded.has(n.id);
        const activeHere = !n.groupOnly && active === n.id;
        if (matchedIds && !matchedIds.has(n.id))
            return null;
        return <div key={n.id} className="desco-nav-item" style={{ '--nav-item-index': Math.min(index, 7) } as React.CSSProperties}>
      <div className="desco-nav-row-wrap"><button type="button" className={`nav-row ${activeHere ? 'active' : ''} depth-${depth} ${n.groupOnly ? 'nav-group' : ''}`} style={{ width: '100%', color: 'inherit', textAlign: 'inherit', fontWeight: 'inherit', letterSpacing: 'inherit' }} aria-current={activeHere ? 'page' : undefined} aria-expanded={n.groupOnly && n.children ? open : undefined} aria-controls={n.groupOnly && n.children ? `nav-submenu-${n.id}` : undefined} onClick={() => { if (!n.groupOnly) {
            if (n.id === 'backend') {
                window.location.href = '/backend';
                return;
            }
            setActive(n.id);
            closeDrawer();
        } else if (n.children) toggle(n.id); }}>
        {I && <I size={17} aria-hidden="true"/>}<span className="nav-label">{tr(n, lang)}</span>{n.children && n.groupOnly && <ChevronLeft className={`chev ${open ? 'rot' : ''}`} size={15} aria-hidden="true"/>}
      </button>{n.children && !n.groupOnly && <button type="button" className={`desco-submenu-toggle ${open ? 'is-expanded' : ''} ${activeHere ? 'active' : ''}`} aria-expanded={open} aria-controls={`nav-submenu-${n.id}`} aria-label={`${lang === 'ar' ? 'القوائم الفرعية: ' : 'Submenus: '}${tr(n, lang)}`} title={open ? (lang === 'ar' ? 'طي القائمة الفرعية' : 'Collapse submenu') : (lang === 'ar' ? 'فتح القائمة الفرعية' : 'Expand submenu')} onClick={() => toggle(n.id)}><ChevronLeft className={`chev ${open ? 'rot' : ''}`} size={16} strokeWidth={2.4} aria-hidden="true"/></button>}</div>{n.children && <div className={`desco-submenu-shell ${open ? 'is-expanded' : ''}`} inert={!open} aria-hidden={!open}><div className="submenu" id={`nav-submenu-${n.id}`}>{render(n.children, depth + 1)}</div></div>}
    </div>;
    });
    const displayGroup = openGroup ?? lastGroup;
    const selectedGroup = visibleTop.find(node => node.id === displayGroup);
    const drawerNodes = queryText || (drawerOpen ? mobile : lastMobile) || displayGroup === 'all' ? visibleTop : selectedGroup?.children || (selectedGroup ? [selectedGroup] : visibleTop);
    const drawerTitle = selectedGroup ? tr(selectedGroup, lang) : lang === 'ar' ? 'مساحة العمل' : 'Workspace';
    return <><aside className={`sidebar desco-sidebar ${mobile ? 'mobile-open' : ''}`} aria-label={lang === 'ar' ? 'أقسام مساحة العمل' : 'Workspace sections'}>
      <div className="desco-sidebar-top"><button className="desco-rail-button desco-dock-home" type="button" title={brandDisplay(company)} onClick={() => { setActive(shellHomeDestination(permissions, systemMode)); closeDrawer(); window.scrollTo(0, 0); }} aria-label={lang === 'ar' ? 'العودة إلى الرئيسية' : 'Go to home'}>{logo && !logoFailed ? <img src={logo} alt="" onError={() => setLogoFailed(true)}/> : <span className="desco-dock-monogram">{brandWords.map(word => word[0]).join('').slice(0, 2).toUpperCase()}</span>}</button></div>
      <nav className="desco-rail-nav">{visibleTop.map(node => { const Icon = node.icon || LayoutGrid; const current = active === node.id || activeAncestors.includes(node.id); return <button type="button" key={node.id} className={`desco-rail-button ${current ? 'active' : ''} ${openGroup === node.id ? 'selected' : ''}`} title={tr(node, lang)} aria-label={tr(node, lang)} aria-current={current ? 'page' : undefined} aria-expanded={node.children ? drawerOpen && openGroup === node.id : undefined} aria-controls={node.children ? 'desco-navigation-drawer' : undefined} onClick={() => { if (!node.children && !node.groupOnly) { setActive(node.id); closeDrawer(); return; } setQuery(''); setOpenGroup(current => current === node.id ? null : node.id); }}><Icon size={21} aria-hidden="true"/></button>; })}</nav>
      <div className="desco-sidebar-bottom"><button type="button" className="desco-rail-button" title={lang === 'ar' ? 'بحث في كل القوائم' : 'Search all menus'} aria-label={lang === 'ar' ? 'بحث في كل القوائم' : 'Search all menus'} aria-controls="desco-navigation-drawer" aria-expanded={drawerOpen && openGroup === 'all'} onClick={() => { setOpenGroup('all'); setQuery(''); }}><Search size={20}/></button><button type="button" className="desco-rail-button desco-logout" title={lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'} aria-label={lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'} onClick={() => { setLogoutError(''); fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' } }).then(response => { if (response.ok)
        window.location.reload();
    else
        setLogoutError(lang === 'ar' ? 'تعذر تسجيل الخروج. أعد المحاولة.' : 'Could not sign out. Try again.'); }).catch(() => setLogoutError(lang === 'ar' ? 'تعذر الاتصال بالخادم لتسجيل الخروج.' : 'Could not reach the server to sign out.')); }}><LogOut size={20}/></button></div>
      {logoutError && <div role="alert" className="server-error" style={{ position: 'fixed', bottom: 16, insetInlineStart: 96, zIndex: 200 }}>{logoutError}</div>}
    </aside>{(drawerOpen || drawerPresent) && <><button type="button" className={`desco-nav-backdrop ${drawerOpen ? 'is-open' : 'is-closing'}`} aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close navigation'} aria-hidden={!drawerOpen} inert={!drawerOpen} tabIndex={-1} onClick={closeDrawer}/><section className={`desco-nav-drawer ${drawerOpen ? 'is-open' : 'is-closing'} ${mobile ? 'mobile-open' : ''}`} id="desco-navigation-drawer" ref={drawerRef} tabIndex={-1} role={drawerOpen ? 'dialog' : undefined} aria-modal={drawerOpen ? true : undefined} aria-hidden={!drawerOpen} inert={!drawerOpen} aria-labelledby="desco-drawer-title" dir={lang === 'ar' ? 'rtl' : 'ltr'}><div className="desco-drawer-heading"><div><small>{brandDisplay(company)}</small><h2 id="desco-drawer-title" key={drawerTitle} className="desco-drawer-title">{drawerTitle}</h2></div><button type="button" className="icon-btn desco-drawer-close" onClick={closeDrawer} aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close navigation'} title={lang === 'ar' ? 'إغلاق القائمة' : 'Close navigation'}><X size={18} strokeWidth={2.4} aria-hidden="true"/></button></div><div className="side-search"><Search size={16}/><input ref={searchRef} aria-label={lang === 'ar' ? 'بحث في كل القوائم' : 'Search all menus'} value={query} onChange={event => setQuery(event.target.value)} placeholder={lang === 'ar' ? 'ابحث عن أي شاشة…' : 'Find any screen…'}/></div><nav className="nav-scroll" aria-label={drawerTitle} key={displayGroup}>{queryText && !matchedIds?.size ? <div className="nav-empty-state">{lang === 'ar' ? 'لا توجد عناصر مطابقة' : 'No matching items'}</div> : render(drawerNodes)}</nav></section></>}</>;
}
