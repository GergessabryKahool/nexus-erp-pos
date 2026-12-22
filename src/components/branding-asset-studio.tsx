'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import { CheckCircle2, Globe, Image as ImageIcon, RefreshCw, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import { serverApi } from '@/lib/client-api';

type BrandingState = {
  hasCustomLogo: boolean;
  hasCustomFavicon: boolean;
  logoUrl: string | null;
  faviconUrl: string;
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Failed to read file.'));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export default function BrandingAssetStudio({
  lang,
  company,
  browserTitle,
  themeColor,
  onChanged,
}: {
  lang: 'ar' | 'en';
  company: string;
  browserTitle: string;
  themeColor: string;
  onChanged?: () => void;
}) {
  const ar = lang === 'ar';
  const [brand, setBrand] = useState<BrandingState>({
    hasCustomLogo: false,
    hasCustomFavicon: false,
    logoUrl: null,
    faviconUrl: '/icon.svg',
  });
  const [busyKind, setBusyKind] = useState<'logo' | 'favicon' | 'copy' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBranding = async () => {
    try {
      const response = await fetch('/api/branding', { cache: 'no-store' });
      if (!response.ok) return;
      const payload = (await response.json()) as Partial<BrandingState>;
      setBrand({
        hasCustomLogo: Boolean(payload.hasCustomLogo),
        hasCustomFavicon: Boolean(payload.hasCustomFavicon),
        logoUrl: payload.logoUrl || null,
        faviconUrl: payload.faviconUrl || '/icon.svg',
      });
    } catch {
      // Non-fatal on initial load.
    }
  };

  useEffect(() => {
    void loadBranding();
  }, []);

  const broadcastRefresh = () => {
    window.dispatchEvent(new Event('gerges-branding-refresh'));
    window.dispatchEvent(new Event('gerges-bootstrap-refresh'));
    onChanged?.();
  };

  async function handleUpload(kind: 'logo' | 'favicon', event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busyKind) return;

    setError('');
    setNotice('');

    const allowedTypes = kind === 'favicon'
      ? ['image/png', 'image/jpeg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon']
      : ['image/png', 'image/jpeg', 'image/webp'];
    const isIcoName = kind === 'favicon' && /\.ico$/i.test(file.name);
    if (!allowedTypes.includes(file.type) && !isIcoName) {
      setError(
        ar
          ? (kind === 'favicon' ? 'استخدم صورة PNG أو JPEG أو WebP أو ICO لأيقونة المتصفح.' : 'استخدم صورة PNG أو JPEG أو WebP للشعار.')
          : (kind === 'favicon' ? 'Use a PNG, JPEG, WebP, or ICO image for the favicon.' : 'Use a PNG, JPEG, or WebP image for the logo.'),
      );
      return;
    }

    const maxBytes = kind === 'favicon' ? 1_000_000 : 1_500_000;
    if (file.size > maxBytes) {
      setError(
        ar
          ? `الحد الأقصى لحجم الملف هو ${kind === 'favicon' ? '1 ميجابايت' : '1.5 ميجابايت'}.`
          : `Maximum file size is ${kind === 'favicon' ? '1 MB' : '1.5 MB'}.`,
      );
      return;
    }

    setBusyKind(kind);
    try {
      let dataUrl = await readFileAsDataUrl(file);
      if (isIcoName && dataUrl.startsWith('data:application/octet-stream;base64,')) {
        dataUrl = dataUrl.replace('data:application/octet-stream;base64,', 'data:image/x-icon;base64,');
      }
      const endpoint = kind === 'logo' ? '/api/branding/logo' : '/api/branding/favicon';
      await serverApi(endpoint, { method: 'POST', body: JSON.stringify({ imageDataUrl: dataUrl }) });
      await loadBranding();
      broadcastRefresh();
      setNotice(
        kind === 'logo'
          ? (ar ? 'تم تحديث شعار المنشأة وتطبيقه فورًا في كل شاشات النظام.' : 'Company logo updated and applied across the system.')
          : (ar ? 'تم تحديث أيقونة المتصفح (Favicon) فورًا.' : 'Browser favicon updated immediately.'),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر رفع الصورة.' : 'Could not upload image.'));
    } finally {
      setBusyKind(null);
    }
  }

  async function handleReset(kind: 'logo' | 'favicon') {
    if (busyKind) return;
    setBusyKind(kind);
    setError('');
    setNotice('');
    try {
      const endpoint = kind === 'logo' ? '/api/branding/logo' : '/api/branding/favicon';
      await serverApi(endpoint, { method: 'DELETE' });
      await loadBranding();
      broadcastRefresh();
      setNotice(
        kind === 'logo'
          ? (ar ? 'تمت استعادة الشعار الافتراضي.' : 'Default logo restored.')
          : (ar ? 'تمت استعادة الـ Favicon الافتراضي.' : 'Default favicon restored.'),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر استعادة الافتراضي.' : 'Could not reset asset.'));
    } finally {
      setBusyKind(null);
    }
  }

  async function handleCopyLogoToFavicon() {
    if (busyKind || !brand.hasCustomLogo) return;
    setBusyKind('copy');
    setError('');
    setNotice('');
    try {
      await serverApi('/api/branding/favicon', { method: 'POST', body: JSON.stringify({ fromLogo: true }) });
      await loadBranding();
      broadcastRefresh();
      setNotice(ar ? 'تم تحويل الشعار الحالي إلى Favicon بنجاح.' : 'Current logo applied as the browser favicon.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر نسخ الشعار إلى Favicon.' : 'Could not apply logo as favicon.'));
    } finally {
      setBusyKind(null);
    }
  }

  const displayTitle = (browserTitle || company || 'Nexus POS').trim();
  const safeTheme = /^#[0-9a-fA-F]{6}$/u.test(themeColor) ? themeColor : '#0284c7';

  return (
    <div className="branding-studio">
      {/* Live Browser Tab Preview */}
      <div className="branding-tab-preview" aria-label={ar ? 'معاينة تبويب المتصفح' : 'Browser tab preview'}>
        <div className="branding-tab-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="branding-tab-pill" style={{ borderTopColor: safeTheme }}>
          <img src={brand.faviconUrl} alt="" className="branding-tab-favicon" />
          <span className="branding-tab-title">{displayTitle}</span>
        </div>
        <span className="branding-tab-badge">
          <Globe size={13} />
          {ar ? 'معاينة التبويب' : 'Tab preview'}
        </span>
      </div>

      {error && <div className="server-error" role="alert">{error}</div>}
      {notice && <div className="server-success" role="status"><CheckCircle2 size={15} />{notice}</div>}

      <div className="branding-assets-grid">
        {/* Logo Tile */}
        <div className="branding-asset-tile">
          <div className="branding-asset-head">
            <div className="branding-asset-preview logo-preview">
              {brand.logoUrl ? (
                <img src={brand.logoUrl} alt={company} />
              ) : (
                <div className="branding-asset-fallback">
                  <Sparkles size={24} />
                </div>
              )}
            </div>
            <div className="branding-asset-copy">
              <b>{ar ? 'شعار المنشأة (Logo)' : 'Company Logo'}</b>
              <small>
                {ar
                  ? 'يظهر في الشريط العلوي والقائمة الجانبية وشاشة الدخول والفواتير. PNG / JPEG / WebP حتى 1.5MB.'
                  : 'Shown in the header, sidebar, login screen, and receipts. PNG / JPEG / WebP up to 1.5 MB.'}
              </small>
            </div>
          </div>
          <div className="branding-asset-actions">
            <label className={`branding-upload-btn primary ${busyKind ? 'is-disabled' : ''}`}>
              {busyKind === 'logo' ? <RefreshCw size={14} className="site-settings-spin-icon" /> : <Upload size={14} />}
              <span>{busyKind === 'logo' ? (ar ? 'جارٍ الرفع…' : 'Uploading…') : (ar ? 'رفع شعار' : 'Upload logo')}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={Boolean(busyKind)}
                onChange={event => void handleUpload('logo', event)}
                hidden
              />
            </label>
            {brand.hasCustomLogo && (
              <>
                <button
                  type="button"
                  disabled={Boolean(busyKind)}
                  onClick={() => void handleCopyLogoToFavicon()}
                  title={ar ? 'تحويل الشعار الحالي إلى أيقونة المتصفح' : 'Convert current logo into browser favicon'}
                >
                  <Wand2 size={14} />
                  <span>{busyKind === 'copy' ? (ar ? 'جارٍ التحويل…' : 'Applying…') : (ar ? 'تعيين كـ Favicon' : 'Use as Favicon')}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyKind)}
                  onClick={() => void handleReset('logo')}
                >
                  <Trash2 size={14} />
                  <span>{ar ? 'استعادة الافتراضي' : 'Reset'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Favicon Tile */}
        <div className="branding-asset-tile">
          <div className="branding-asset-head">
            <div className="branding-asset-preview favicon-preview">
              <img src={brand.faviconUrl} alt="Favicon 32px" className="favicon-size-lg" />
              <img src={brand.faviconUrl} alt="Favicon 16px" className="favicon-size-sm" />
            </div>
            <div className="branding-asset-copy">
              <b>{ar ? 'أيقونة المتصفح (Favicon)' : 'Browser Favicon'}</b>
              <small>
                {ar
                  ? 'تظهر في تبويب المتصفح والمفضلة وشاشة الهاتف. يُفضل صورة مربعة PNG / WebP / ICO حتى 1MB.'
                  : 'Shown in browser tabs, bookmarks, and mobile shortcuts. Square PNG / WebP / ICO up to 1 MB.'}
              </small>
            </div>
          </div>
          <div className="branding-asset-actions">
            <label className={`branding-upload-btn primary ${busyKind ? 'is-disabled' : ''}`}>
              {busyKind === 'favicon' ? <RefreshCw size={14} className="site-settings-spin-icon" /> : <ImageIcon size={14} />}
              <span>{busyKind === 'favicon' ? (ar ? 'جارٍ الرفع…' : 'Uploading…') : (ar ? 'رفع Favicon' : 'Upload favicon')}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                disabled={Boolean(busyKind)}
                onChange={event => void handleUpload('favicon', event)}
                hidden
              />
            </label>
            {brand.hasCustomFavicon && (
              <button
                type="button"
                disabled={Boolean(busyKind)}
                onClick={() => void handleReset('favicon')}
              >
                <Trash2 size={14} />
                <span>{ar ? 'استعادة الافتراضي' : 'Reset'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
