'use client';

import { Settings as SettingsIcon } from "lucide-react";
import GlassyAuthForm from '@/components/glassy-auth-form';
import type { ServerActor, Lang } from '@/features/retail/models';

export function BackendLogin({ onAuthenticated, systemName = 'نيكسوس', logoUrl, allowRegister = true, subtitle, lang = 'ar', onToggleLang, }: {
    onAuthenticated: (actor: ServerActor) => void;
    systemName?: string;
    logoUrl?: string | null;
    allowRegister?: boolean;
    subtitle?: string;
    lang?: Lang;
    onToggleLang?: () => void;
}) {
    return (<GlassyAuthForm onAuthenticated={onAuthenticated} systemName={systemName} logoUrl={logoUrl} allowRegister={allowRegister} subtitle={subtitle} lang={lang} onToggleLang={onToggleLang}/>);
}

export function MaintenanceScreen({ onAuthenticated, lang = 'ar', systemName = 'Nexus POS', logoUrl }: {
    onAuthenticated: (actor: ServerActor) => void;
    lang?: Lang;
    systemName?: string;
    logoUrl?: string | null;
}) {
    const ar = lang !== 'en';
    return <div className="maintenance-screen" dir={ar ? 'rtl' : 'ltr'}>
    <div className="maintenance-box">
      <div className="maintenance-icon">{logoUrl ? <img src={logoUrl} alt={systemName} style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 8 }} /> : <SettingsIcon size={28}/>}</div>
      <span className="backend-eyebrow">{systemName}</span>
      <h1>{ar ? 'الموقع تحت الصيانة' : 'System Maintenance'}</h1>
      <p>{ar ? 'نعمل حاليًا على تحسين النظام. يرجى المحاولة مرة أخرى بعد قليل.' : 'System upgrades are currently underway. Please check back shortly.'}</p>
      <details><summary>{ar ? 'دخول المسؤول' : 'Administrator sign-in'}</summary><BackendLogin onAuthenticated={onAuthenticated} systemName={systemName} logoUrl={logoUrl} allowRegister={false} lang={lang}/></details>
    </div>
  </div>;
}
