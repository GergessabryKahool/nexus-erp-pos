'use client';

import { type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import LoadingScreen from '@/components/loading-screen';

export const workspaceLoading = () => {
    const en = typeof document !== 'undefined' && document.documentElement.lang === 'en';
    return (
        <LoadingScreen
            label={en ? 'Loading workspace...' : 'جارٍ تحميل الشاشة...'}
            subtitle={en ? 'Please wait while preparing the workspace' : 'الرجاء الانتظار، يتم تجهيز بيئة العمل'}
        />
    );
};

export function ErrorState({ title, message, action, actionLabel, lang = 'ar' }: {
    title: string;
    message: string;
    action?: () => void;
    actionLabel?: string;
    lang?: 'ar' | 'en';
}) {
    return <div className="state-panel error-state" role="alert"><div className="state-icon"><AlertTriangle size={18}/></div><div><h3>{title}</h3><p>{message}</p>{action && <button className="primary" onClick={action}>{actionLabel || (lang === 'ar' ? 'إعادة المحاولة' : 'Retry')}</button>}</div></div>;
}

export function Field({ label, children }: {
    label: string;
    children: ReactNode;
}) { return <label className="field"><span>{label}</span>{children}</label>; }
