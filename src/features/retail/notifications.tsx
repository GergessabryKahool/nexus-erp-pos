'use client';

import { useEffect, useRef, useState } from "react";
import { Bell, Check, RefreshCw } from "lucide-react";
import type { Lang, ServerNotification } from '@/features/retail/models';
import { notificationDestinations } from '@/features/retail/utilities';

export function NotificationsPage({ lang }: {
    lang: Lang;
}) {
    const [notes, setNotes] = useState<ServerNotification[]>([]);
    const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const mutating = useRef(false);
    const ar = lang === 'ar';
    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const response = await fetch('/api/notifications', { credentials: 'include', cache: 'no-store' });
            const data = await response.json().catch(() => ({})) as {
                notifications?: ServerNotification[];
                error?: string;
            };
            if (!response.ok)
                throw new Error(data.error || (ar ? 'تعذر تحميل الإشعارات.' : 'Could not load notifications.'));
            setNotes(Array.isArray(data.notifications) ? data.notifications : []);
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحميل الإشعارات.' : 'Could not load notifications.'));
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => { void load(); }, []);
    const unread = notes.filter(note => !note.readAt).length;
    const visible = notes.filter(note => filter === 'unread' ? !note.readAt : filter === 'critical' ? note.severity === 'CRITICAL' : true);
    const markOne = async (note: ServerNotification) => {
        if (mutating.current || loading) return;
        mutating.current = true; setBusy(true); setError('');
        try {
            if (!note.readAt) {
                const response = await fetch('/api/notifications', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: note.id }) });
                const data = await response.json().catch(() => ({})) as {
                    error?: string;
                };
                if (!response.ok)
                    throw new Error(data.error || (ar ? 'تعذر تحديث الإشعار.' : 'Could not update notification.'));
                setNotes(current => current.map(item => item.id === note.id ? { ...item, readAt: new Date().toISOString() } : item));
                window.dispatchEvent(new Event('gerges-notifications-refresh'));
            }
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحديث الإشعار.' : 'Could not update notification.'));
            return;
        } finally {
            mutating.current = false; setBusy(false);
        }
        const destination = note.entityType ? notificationDestinations[note.entityType.toLowerCase()] : undefined;
        if (destination === 'support' && note.entityId) {
            try {
                sessionStorage.setItem('gerges-open-support-ticket', note.entityId);
            }
            catch { }
            ;
            window.dispatchEvent(new CustomEvent('gerges-support-open', { detail: note.entityId }));
            window.dispatchEvent(new CustomEvent('gerges-go', { detail: destination }));
        }
        else if (destination)
            window.dispatchEvent(new CustomEvent('gerges-go', { detail: destination }));
    };
    const markAll = async () => {
        if (mutating.current || loading || !unread) return;
        mutating.current = true;
        setBusy(true);
        setError('');
        try {
            const response = await fetch('/api/notifications', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
            const data = await response.json().catch(() => ({})) as {
                error?: string;
            };
            if (!response.ok)
                throw new Error(data.error || (ar ? 'تعذر تحديث الإشعارات.' : 'Could not update notifications.'));
            setNotes(current => current.map(note => ({ ...note, readAt: note.readAt || new Date().toISOString() })));
            window.dispatchEvent(new Event('gerges-notifications-refresh'));
        }
        catch (cause) {
            setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تحديث الإشعارات.' : 'Could not update notifications.'));
        }
        finally {
            setBusy(false);
            mutating.current = false;
        }
    };
    return <div className="page notification-page" dir={ar ? 'rtl' : 'ltr'}>
  <div className="page-title"><div><div className="trail">{ar ? 'مركز التنبيهات' : 'Notification center'}</div><h1>{ar ? 'الإشعارات والتنبيهات' : 'Notifications'}</h1><p>{ar ? 'تابع تنبيهات النظام واحفظ حالة القراءة على حسابك.' : 'Review system alerts and keep your read status synced to your account.'}</p></div><div className="page-actions"><button onClick={() => void load()} disabled={loading || busy}><RefreshCw size={16}/>{ar ? 'تحديث' : 'Refresh'}</button><button onClick={() => void markAll()} disabled={loading || busy || unread === 0}><Check size={16}/>{busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'تحديد الكل كمقروء' : 'Mark all read')}</button></div></div>
  <div className="notification-summary"><div><span>{ar ? 'كل التنبيهات' : 'All notifications'}</span><strong>{notes.length}</strong></div><div><span>{ar ? 'غير مقروء' : 'Unread'}</span><strong>{unread}</strong></div><div><span>{ar ? 'حرجة' : 'Critical'}</span><strong>{notes.filter(note => note.severity === 'CRITICAL').length}</strong></div></div>
  <div className="toolbar notification-filters" role="group" aria-label={ar ? 'تصفية الإشعارات' : 'Filter notifications'}>
   <button aria-pressed={filter === 'all'} className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>{ar ? 'الكل' : 'All'} <span>{notes.length}</span></button>
   <button aria-pressed={filter === 'unread'} className={filter === 'unread' ? 'selected' : ''} onClick={() => setFilter('unread')}>{ar ? 'غير مقروء' : 'Unread'} <span>{unread}</span></button>
   <button aria-pressed={filter === 'critical'} className={filter === 'critical' ? 'selected' : ''} onClick={() => setFilter('critical')}>{ar ? 'حرجة' : 'Critical'} <span>{notes.filter(note => note.severity === 'CRITICAL').length}</span></button>
  </div>
  {error && <div className="notification-page-error" role="alert">{error}</div>}
  {busy&&<p role="status">{ar?'جارٍ تحديث حالة القراءة…':'Updating read status…'}</p>}{loading ? <div className="notification-empty-state" role="status"><RefreshCw size={22}/><strong>{ar ? 'جارٍ تحميل الإشعارات…' : 'Loading notifications…'}</strong></div> :
            visible.length === 0 ? error ? <div className="notification-empty-state"><strong>{ar?'لم يتم تحميل التنبيهات':'Notifications could not load'}</strong><p>{ar?'اضغط تحديث لإعادة المحاولة.':'Click Refresh to retry.'}</p></div> : <div className="notification-empty-state"><span className="notification-empty-icon"><Bell size={22}/></span><strong>{filter === 'unread' ? (ar ? 'أنت على اطلاع — لا توجد إشعارات غير مقروءة' : 'You are all caught up') : (ar ? 'لا توجد إشعارات لعرضها' : 'No notifications to show')}</strong><p>{ar ? 'ستظهر هنا إشعارات النظام الموجهة لحسابك أو لجميع المستخدمين.' : 'System notifications for your account will appear here.'}</p></div> :
                <div className="notification-card-list">{visible.map(note => <article className={`notification-card ${note.readAt ? 'is-read' : 'is-unread'}`} key={note.id}>
    <span className={`notification-severity severity-${note.severity.toLowerCase()}`} aria-label={note.severity}/>
    <div className="notification-card-content"><div className="notification-card-heading"><span className={`notification-priority priority-${note.severity.toLowerCase()}`}>{note.severity === 'CRITICAL' ? (ar ? 'حرج' : 'Critical') : note.severity === 'WARNING' ? (ar ? 'تنبيه' : 'Warning') : (ar ? 'معلومات' : 'Info')}</span>{!note.readAt && <span className="notification-new">{ar ? 'جديد' : 'New'}</span>}</div>
     <h2>{note.title}</h2><p>{note.body}</p><time dateTime={note.createdAt}>{new Date(note.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-GB')}</time>
    </div>
    <div className="notification-card-actions"><button className="notification-open-action" disabled={loading || busy || Boolean(note.readAt && !(note.entityType && notificationDestinations[note.entityType.toLowerCase()]))} onClick={() => void markOne(note)}>{note.entityType && notificationDestinations[note.entityType.toLowerCase()] ? (ar ? 'فتح المرتبط' : 'Open related') : (note.readAt ? (ar ? 'تمت القراءة' : 'Read') : (ar ? 'تحديد كمقروء' : 'Mark read'))}</button></div>
   </article>)}</div>}
 </div>;
}
