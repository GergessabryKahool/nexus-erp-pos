'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, Globe, Sparkles, Server } from 'lucide-react';

export interface LoadingScreenProps {
  label?: string;
  subtitle?: string;
  fullscreen?: boolean;
  compact?: boolean;
  className?: string;
  systemName?: string;
  logoUrl?: string | null;
  lang?: 'ar' | 'en';
  onToggleLang?: () => void;
}

const translations: Record<string, { ar: string; en: string }> = {
  'جارٍ التحقق من ترخيص الموقع وجلسة الخادم...': {
    ar: 'جارٍ التحقق من ترخيص الموقع وجلسة الخادم...',
    en: 'Verifying site license and server session...',
  },
  'يتم فحص أمان الجلسة والتحقق من سلامة بيئة العمل': {
    ar: 'يتم فحص أمان الجلسة والتحقق من سلامة بيئة العمل',
    en: 'Verifying session security and environment integrity',
  },
  'جارٍ تهيئة بيانات النظام...': {
    ar: 'جارٍ تهيئة بيانات النظام...',
    en: 'Initializing system data...',
  },
  'يتم إعداد الصلاحيات، كتالوج المنتجات، ومساحة العمل': {
    ar: 'يتم إعداد الصلاحيات، كتالوج المنتجات، ومساحة العمل',
    en: 'Preparing permissions, catalog, and workspace',
  },
  'جارٍ تحميل البيانات...': {
    ar: 'جارٍ تحميل البيانات...',
    en: 'Loading data...',
  },
  'جارٍ تحميل الصفحة...': {
    ar: 'جارٍ تحميل الصفحة...',
    en: 'Loading page...',
  },
  'جارٍ تحميل الشاشة...': {
    ar: 'جارٍ تحميل الشاشة...',
    en: 'Loading workspace...',
  },
  'الرجاء الانتظار، يتم تجهيز بيئة العمل': {
    ar: 'الرجاء الانتظار، يتم تجهيز بيئة العمل',
    en: 'Please wait, preparing workspace',
  },
  'الرجاء الانتظار، يتم تجهيز المحتوى': {
    ar: 'الرجاء الانتظار، يتم تجهيز المحتوى',
    en: 'Please wait, preparing content',
  },
  'لوحة الباك إند — جارٍ التحميل...': {
    ar: 'لوحة الباك إند — جارٍ التحميل...',
    en: 'Backend Portal — Loading...',
  },
  'يتم فحص الصلاحيات والاتصال بقاعدة البيانات': {
    ar: 'يتم فحص الصلاحيات والاتصال بقاعدة البيانات',
    en: 'Checking permissions and database connection',
  },
  'صفحة السيلز — جارٍ التحميل...': {
    ar: 'صفحة السيلز — جارٍ التحميل...',
    en: 'Sales Portal — Loading...',
  },
  'يتم جلب بيانات المخازن والأوردرات من الخادم': {
    ar: 'يتم جلب بيانات المخازن والأوردرات من الخادم',
    en: 'Fetching warehouses and orders from server',
  },
};

function translateText(text: string, targetLang: 'ar' | 'en'): string {
  if (!text) return '';
  if (targetLang === 'ar') return text;
  const trimmed = text.trim();
  if (translations[trimmed]) return translations[trimmed].en;
  for (const [key, val] of Object.entries(translations)) {
    if (trimmed.startsWith(key.replace(/\.+$/, '')) || trimmed === key) {
      return val.en;
    }
  }
  return text;
}

function formatBrandName(name: string, targetLang: 'ar' | 'en'): string {
  const clean = (name || '').trim();
  if (!clean) return targetLang === 'ar' ? 'نيكسوس' : 'Nexus';
  if (/^(zain|nexus)$/i.test(clean)) return targetLang === 'ar' ? 'نيكسوس' : 'Nexus';
  if (clean === 'زين' || clean === 'نيكسوس') return targetLang === 'ar' ? 'نيكسوس' : 'Nexus';
  return clean;
}

export default function LoadingScreen({
  label = 'جارٍ تحميل البيانات...',
  subtitle = 'الرجاء الانتظار، يتم تجهيز بيئة العمل',
  fullscreen = false,
  compact = false,
  className = '',
  systemName: propSystemName,
  logoUrl: propLogoUrl,
  lang: propLang,
  onToggleLang,
}: LoadingScreenProps) {
  const [activeLang, setActiveLang] = useState<'ar' | 'en'>(propLang || 'ar');
  const [activeSystemName, setActiveSystemName] = useState<string>(propSystemName || 'نيكسوس');
  const [activeLogoUrl, setActiveLogoUrl] = useState<string | null>(propLogoUrl ?? null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
    if (propLogoUrl !== undefined) {
      setActiveLogoUrl(propLogoUrl);
      return;
    }
    try {
      const cached = localStorage.getItem('gerges_brand_logo');
      if (cached) setActiveLogoUrl(cached);
    } catch {}
  }, [propLogoUrl]);

  useEffect(() => {
    if (propLang) {
      setActiveLang(propLang);
      return;
    }
    try {
      const stored = localStorage.getItem('gerges-lang');
      if (stored === 'en' || stored === 'ar') setActiveLang(stored);
    } catch {}
  }, [propLang]);

  useEffect(() => {
    if (propSystemName) {
      setActiveSystemName(propSystemName);
      return;
    }
    try {
      const stored = localStorage.getItem('gerges_system_name');
      if (stored) { setActiveSystemName(stored); return; }
      const settingsRaw = localStorage.getItem('gerges-settings');
      if (settingsRaw) {
        const parsed = JSON.parse(settingsRaw);
        if (parsed.company) setActiveSystemName(parsed.company);
      }
    } catch {}
  }, [propSystemName]);

  const handleToggleLang = () => {
    const next = activeLang === 'ar' ? 'en' : 'ar';
    setActiveLang(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('gerges-lang', next);
      document.documentElement.lang = next;
      document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
      window.dispatchEvent(new CustomEvent('gerges-lang-change', { detail: next }));
    }
    if (onToggleLang) onToggleLang();
  };

  const currentBrand = formatBrandName(activeSystemName, activeLang);
  const displayLabel = translateText(label, activeLang);
  const displaySubtitle = translateText(subtitle, activeLang);

  if (compact) {
    return (
      <div className={`modern-loading-compact ${className}`} role="status" aria-live="polite">
        <div className="modern-compact-spinner" aria-hidden="true" />
        <span>{displayLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={`modern-loading-backdrop ${fullscreen ? 'fullscreen' : 'workspace-loader'} ${className}`}
      role="status"
      aria-live="polite"
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
    >
      {/* Ambient Lighting Spheres */}
      <div className="loading-ambient-stage" aria-hidden="true">
        <div className="loading-ambient-glow loading-glow-1" />
        <div className="loading-ambient-glow loading-glow-2" />
      </div>

      {/* Floating Modern Glass Card */}
      <div
        className="modern-loading-card-stage"
      >
        <div className="modern-loading-card">
          {/* Top Bar: System Status Badge & Language Switcher */}
          <div className="modern-loading-topbar">
            <div className="modern-loading-badge">
              <span className="pulse-dot" />
              <span>{currentBrand} • {activeLang === 'ar' ? 'نظام السحاب الذكي الموثق' : 'Enterprise Secure Cloud'}</span>
            </div>

            {fullscreen && (
              <button
                type="button"
                onClick={handleToggleLang}
                className="modern-loading-lang-btn"
                aria-label={activeLang === 'ar' ? 'Switch to English' : 'التحويل إلى العربية'}
              >
                <Globe size={13} />
                <span>{activeLang === 'ar' ? 'English' : 'العربية'}</span>
              </button>
            )}
          </div>

          {/* Central Animated Core Emblem */}
          <div className="modern-loading-emblem-stage" aria-hidden="true">
            <div className="emblem-orbital-ring ring-outer" />
            <div className="emblem-orbital-ring ring-inner" />
            <div className="emblem-core-box">
              {activeLogoUrl && !logoFailed
                ? <img src={activeLogoUrl} alt={currentBrand} style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 8 }} onError={() => setLogoFailed(true)} />
                : <Sparkles size={26} />}
            </div>
          </div>

          {/* Loading Title */}
          <h2 className="modern-loading-title">
            {displayLabel}
          </h2>

          {/* Subtitle */}
          {displaySubtitle && (
            <p className="modern-loading-subtitle">{displaySubtitle}</p>
          )}

          {/* Modern Silky Laser Progress Bar */}
          <div className="modern-loading-progress-track" aria-hidden="true">
            <div className="modern-loading-progress-bar" />
          </div>

          {/* Meta System Footer */}
          <div className="modern-loading-meta" aria-hidden="true">
            <div className="modern-loading-meta-item">
              <Server size={13} style={{ color: '#2563eb' }} />
              <span>{activeLang === 'ar' ? 'جارٍ الاتصال بالخادم' : 'Connecting to server'}</span>
            </div>
            <div className="modern-loading-meta-item">
              <ShieldCheck size={13} style={{ color: '#10b981' }} />
              <span>{activeLang === 'ar' ? 'تجهيز مساحة العمل' : 'Preparing workspace'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
