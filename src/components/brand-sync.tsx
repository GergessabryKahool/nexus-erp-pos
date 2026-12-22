'use client';

import { useEffect } from 'react';

export type ClientBranding = {
  company: string;
  browserTitle: string;
  brandTagline: string;
  footerText: string;
  showFooter: boolean;
  brandThemeColor: string;
  showLogoOnLogin: boolean;
  showLogoOnReceipts: boolean;
  hasCustomLogo: boolean;
  hasCustomFavicon: boolean;
  logoVersion: string;
  faviconVersion: string;
  logoUrl: string | null;
  faviconUrl: string;
  allowSelfRegistration: boolean;
  enableAiAssistant: boolean;
  announcementEnabled: boolean;
  announcementText: string;
  announcementTone: 'info' | 'warning' | 'success';
};

function upsertHeadLink(rel: string, href: string, type?: string) {
  let link = document.head.querySelector<HTMLLinkElement>(`link[data-brand-dynamic="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    link.dataset.brandDynamic = rel;
    document.head.appendChild(link);
  }
  link.href = href;
  if (type) link.type = type;
  else link.removeAttribute('type');
}

function applyFaviconAndMeta(branding: ClientBranding) {
  if (typeof document === 'undefined') return;

  const iconHref = branding.hasCustomFavicon ? branding.faviconUrl : '/icon.svg';
  const iconType = branding.hasCustomFavicon ? 'image/png' : 'image/svg+xml';

  // Remove stale static icon links when replacing dynamically so browsers pick the fresh favicon immediately.
  document.head
    .querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')
    .forEach(node => {
      if (!node.dataset.brandDynamic) node.remove();
    });

  upsertHeadLink('icon', iconHref, iconType);
  upsertHeadLink('shortcut icon', branding.hasCustomFavicon ? branding.faviconUrl : '/favicon.ico');
  upsertHeadLink('apple-touch-icon', branding.hasCustomFavicon ? branding.faviconUrl : '/apple-touch-icon.png');

  if (branding.brandThemeColor && /^#[0-9a-fA-F]{6}$/u.test(branding.brandThemeColor)) {
    let meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = branding.brandThemeColor;
  }

  if (branding.browserTitle && document.title !== branding.browserTitle) {
    document.title = branding.browserTitle;
  }

  try {
    if (branding.company) localStorage.setItem('gerges_system_name', branding.company);
    if (branding.logoUrl) localStorage.setItem('gerges_brand_logo', branding.logoUrl);
    else localStorage.removeItem('gerges_brand_logo');
  } catch {
    // Ignore restricted storage environments.
  }
}

export default function BrandSync({ onBranding }: { onBranding?: (branding: ClientBranding) => void }) {
  useEffect(() => {
    let alive = true;
    const sync = async (applyDom: boolean) => {
      try {
        const response = await fetch('/api/branding', { cache: 'no-store' });
        if (!response.ok) return;
        const branding = (await response.json()) as ClientBranding;
        if (!alive) return;
        onBranding?.(branding);
        if (applyDom) {
          applyFaviconAndMeta(branding);
        } else {
          try {
            if (branding.company) localStorage.setItem('gerges_system_name', branding.company);
            if (branding.logoUrl) localStorage.setItem('gerges_brand_logo', branding.logoUrl);
            else localStorage.removeItem('gerges_brand_logo');
          } catch {}
        }
      } catch {
        // Keep server-rendered metadata on transient network failures.
      }
    };

    void sync(false);
    const onRefresh = () => { void sync(true); };
    window.addEventListener('gerges-branding-refresh', onRefresh);
    window.addEventListener('gerges-bootstrap-refresh', onRefresh);
    return () => {
      alive = false;
      window.removeEventListener('gerges-branding-refresh', onRefresh);
      window.removeEventListener('gerges-bootstrap-refresh', onRefresh);
    };
  }, [onBranding]);

  return null;
}
