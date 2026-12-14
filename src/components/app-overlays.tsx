'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sparkles } from 'lucide-react';

function AssistantLauncher({ onOpen, pending = false }: { onOpen?: () => void; pending?: boolean }) {
  return <button type="button" className="ai-chatbot-fab" onClick={onOpen} disabled={pending} aria-label={pending ? 'جارٍ تجهيز المساعد الذكي' : 'المساعد الذكي'} aria-haspopup="dialog" aria-busy={pending} title="المساعد الذكي لنظام Nexus"><span className="ai-chatbot-fab-icon"><Sparkles size={24}/></span><span className="ai-chatbot-fab-label">{pending ? 'جارٍ التجهيز…' : 'المساعد الذكي'}</span><span className="ai-chatbot-online-pulse"/></button>;
}

const AiChatbot=dynamic(()=>import('@/components/ai-chatbot'),{ssr:false,loading:()=> <AssistantLauncher pending/>});

export default function AppOverlays() {
  const pathname = usePathname();
  const [activated, setActivated] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const applyMotion = () => {
      let preferences: { showAnimations?: boolean; respectReducedMotion?: boolean } = {};
      try { preferences = JSON.parse(localStorage.getItem('gerges-settings') || '{}') || {}; } catch {}
      const enabled = preferences.showAnimations !== false;
      const override = enabled && preferences.respectReducedMotion === false;
      document.documentElement.classList.toggle('no-animations', !enabled);
      document.documentElement.classList.toggle('motion-override', override);
      document.documentElement.classList.toggle('motion-enabled', enabled && (!reduced.matches || override));
    };
    const onStorage = (event: StorageEvent) => { if (event.key === 'gerges-settings' || event.key === null) applyMotion(); };
    applyMotion();
    reduced.addEventListener('change', applyMotion);
    window.addEventListener('storage', onStorage);
    window.addEventListener('gerges-motion-preferences', applyMotion);
    return () => {
      reduced.removeEventListener('change', applyMotion);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('gerges-motion-preferences', applyMotion);
    };
  }, []);
  const isPublicRoute = pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/license') || pathname.startsWith('/customer') || pathname.startsWith('/book') || pathname.startsWith('/reviews') || pathname.startsWith('/track') || pathname.startsWith('/reservation');
  if (isPublicRoute) return null;
  return activated ? <AiChatbot initialOpen/> : <AssistantLauncher onOpen={() => setActivated(true)}/>;
}
