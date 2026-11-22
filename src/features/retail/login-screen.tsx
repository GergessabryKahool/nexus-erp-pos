'use client';

import { Settings as SettingsIcon } from "lucide-react";
import GlassyAuthForm from '@/components/glassy-auth-form';
import type { ServerActor, Lang } from '@/features/retail/models';

export function BackendLogin({ onAuthenticated, systemName = 'نيكسوس', lang = 'ar', onToggleLang, }: {
    onAuthenticated: (actor: ServerActor) => void;
    systemName?: string;
    lang?: Lang;
    onToggleLang?: () => void;
}) {
    return (<GlassyAuthForm onAuthenticated={onAuthenticated} systemName={systemName} lang={lang} onToggleLang={onToggleLang}/>);
}

export function MaintenanceScreen({ onAuthenticated, lang = 'ar' }: {
    onAuthenticated: (actor: ServerActor) => void;
    lang?: Lang;
}) {
    const ar = lang !== 'en';
    return <div className="maintenance-screen" dir={ar ? 'rtl' : 'ltr'}>
    <div className="maintenance-box">
      <div className="maintenance-icon"><SettingsIcon size={28}/></div>
      <span className="backend-eyebrow">Nexus ERP POS</span>
      <h1>{ar ? 'الموقع تحت الصيانة' : 'System Maintenance'}</h1>
      <p>{ar ? 'نعمل حاليًا على تحسين النظام. يرجى المحاولة مرة أخرى بعد قليل.' : 'System upgrades are currently underway. Please check back shortly.'}</p>
      <details><summary>{ar ? 'دخول المسؤول' : 'Administrator sign-in'}</summary><BackendLogin onAuthenticated={onAuthenticated} lang={lang}/></details>
    </div>
  </div>;
}
