import { createHash } from 'node:crypto';
import { query, transaction } from '@/lib/server/db';
import { memoryCache } from '@/lib/server/memory-cache';
import { getApplicationSettingsSafe } from '@/lib/server/application-settings';
import {
  normalizeBrandAssetBuffer,
  type BrandAssetKind,
  type NormalizedBrandAsset,
} from '@/lib/server/images';

const ASSET_SETTING_KEY: Record<BrandAssetKind, string> = {
  logo: 'branding_asset_logo',
  favicon: 'branding_asset_favicon',
};

type StoredBrandAssetRow = {
  dataBase64: string;
  contentType: 'image/webp' | 'image/png';
  width: number;
  height: number;
  bytes: number;
  updatedAt: string;
};

export type StoredBrandAsset = {
  data: Buffer;
  contentType: 'image/webp' | 'image/png';
  width: number;
  height: number;
  updatedAt: string;
  etag: string;
};

export type PublicBranding = {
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

export async function getBrandAsset(kind: BrandAssetKind): Promise<StoredBrandAsset | null> {
  return memoryCache.getOrSet(`branding:asset:${kind}`, async () => {
    const row = (await query<{ value: Partial<StoredBrandAssetRow> | null }>(
      'SELECT value FROM settings WHERE key=$1 AND branch_id IS NULL LIMIT 1',
      [ASSET_SETTING_KEY[kind]],
    )).rows[0];
    const value = row?.value;
    if (!value || typeof value.dataBase64 !== 'string' || !value.dataBase64) return null;
    const data = Buffer.from(value.dataBase64, 'base64');
    if (!data.length) return null;
    const contentType = value.contentType === 'image/png' ? 'image/png' : 'image/webp';
    const updatedAt = typeof value.updatedAt === 'string' && value.updatedAt ? value.updatedAt : new Date(0).toISOString();
    const etag = `"${createHash('sha256').update(data).digest('hex').slice(0, 24)}"`;
    return {
      data,
      contentType,
      width: Number(value.width || 0),
      height: Number(value.height || 0),
      updatedAt,
      etag,
    };
  }, 60_000, 'settings');
}

export async function getBrandAssetSafe(kind: BrandAssetKind): Promise<StoredBrandAsset | null> {
  try {
    return await getBrandAsset(kind);
  } catch {
    return null;
  }
}

export async function saveBrandAsset(
  kind: BrandAssetKind,
  asset: NormalizedBrandAsset,
  actorId: string,
): Promise<{ updatedAt: string; width: number; height: number; bytes: number }> {
  const updatedAt = new Date().toISOString();
  const payload: StoredBrandAssetRow = {
    dataBase64: asset.data.toString('base64'),
    contentType: asset.contentType,
    width: asset.width,
    height: asset.height,
    bytes: asset.data.length,
    updatedAt,
  };
  const auditAction = kind === 'logo' ? 'BRANDING_LOGO_UPDATED' : 'BRANDING_FAVICON_UPDATED';

  await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('settings.branding'))");
    await client.query(
      `INSERT INTO settings(branch_id, key, value, updated_by, updated_at)
       VALUES(NULL, $1, $2::jsonb, $3, now())
       ON CONFLICT(branch_id, key) DO UPDATE
       SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
      [ASSET_SETTING_KEY[kind], JSON.stringify(payload), actorId],
    );
    await client.query(
      `INSERT INTO audit_logs(user_id, action, entity_type, after_data)
       VALUES($1, $2, 'settings', $3::jsonb)`,
      [actorId, auditAction, JSON.stringify({ kind, contentType: asset.contentType, width: asset.width, height: asset.height, bytes: asset.data.length })],
    );
  });

  memoryCache.invalidateTag('settings');
  memoryCache.invalidateTag('system');
  return { updatedAt, width: asset.width, height: asset.height, bytes: asset.data.length };
}

export async function deleteBrandAsset(kind: BrandAssetKind, actorId: string): Promise<boolean> {
  const auditAction = kind === 'logo' ? 'BRANDING_LOGO_REMOVED' : 'BRANDING_FAVICON_REMOVED';
  let removed = false;

  await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('settings.branding'))");
    const result = await client.query(
      'DELETE FROM settings WHERE branch_id IS NULL AND key=$1',
      [ASSET_SETTING_KEY[kind]],
    );
    removed = (result.rowCount ?? 0) > 0;
    if (removed) {
      await client.query(
        `INSERT INTO audit_logs(user_id, action, entity_type, after_data)
         VALUES($1, $2, 'settings', $3::jsonb)`,
        [actorId, auditAction, JSON.stringify({ kind })],
      );
    }
  });

  memoryCache.invalidateTag('settings');
  memoryCache.invalidateTag('system');
  return removed;
}

export async function copyLogoToFavicon(actorId: string) {
  const logo = await getBrandAsset('logo');
  if (!logo) throw new Error('VALIDATION:Upload a company logo first before converting it to a favicon.');
  const normalized = await normalizeBrandAssetBuffer(logo.data, 'favicon');
  return saveBrandAsset('favicon', normalized, actorId);
}

export async function getPublicBranding(): Promise<PublicBranding> {
  return memoryCache.getOrSet('branding:public', async () => {
    const [app, assetMeta] = await Promise.all([
      getApplicationSettingsSafe(),
      query<{ key: string; updatedAt: string | null }>(
        `SELECT key, COALESCE(value->>'updatedAt', to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS "updatedAt"
         FROM settings
         WHERE branch_id IS NULL AND key IN ('branding_asset_logo', 'branding_asset_favicon')`,
      ).catch(() => ({ rows: [] as Array<{ key: string; updatedAt: string | null }> })),
    ]);

    const logoRow = assetMeta.rows.find(r => r.key === ASSET_SETTING_KEY.logo);
    const faviconRow = assetMeta.rows.find(r => r.key === ASSET_SETTING_KEY.favicon);
    const logoVersion = logoRow?.updatedAt ? String(new Date(logoRow.updatedAt).getTime() || Date.now()) : '';
    const faviconVersion = faviconRow?.updatedAt ? String(new Date(faviconRow.updatedAt).getTime() || Date.now()) : '';
    const hasCustomLogo = Boolean(logoRow);
    const hasCustomFavicon = Boolean(faviconRow);

    const tone = app.announcementTone === 'warning' || app.announcementTone === 'success' ? app.announcementTone : 'info';
    const themeColor = /^#[0-9a-fA-F]{6}$/u.test(String(app.brandThemeColor || '')) ? String(app.brandThemeColor) : '#0284c7';

    return {
      company: (app.company || 'Nexus POS').trim() || 'Nexus POS',
      browserTitle: (app.browserTitle || '').trim() || `${(app.company || 'Nexus POS').trim() || 'Nexus POS'} — Retail & Restaurant`,
      brandTagline: (app.brandTagline || '').trim() || 'نظام إدارة المبيعات والمخزون والمحاسبة والمطاعم',
      footerText: (app.footerText || '').trim(),
      showFooter: app.showFooter !== false,
      brandThemeColor: themeColor,
      showLogoOnLogin: app.showLogoOnLogin !== false,
      showLogoOnReceipts: app.showLogoOnReceipts !== false,
      hasCustomLogo,
      hasCustomFavicon,
      logoVersion,
      faviconVersion,
      logoUrl: hasCustomLogo ? `/api/branding/logo?v=${logoVersion}` : null,
      faviconUrl: hasCustomFavicon ? `/api/branding/favicon?v=${faviconVersion}` : '/icon.svg',
      allowSelfRegistration: app.allowSelfRegistration !== false,
      enableAiAssistant: app.enableAiAssistant !== false,
      announcementEnabled: app.announcementEnabled === true && Boolean((app.announcementText || '').trim()),
      announcementText: (app.announcementText || '').trim(),
      announcementTone: tone,
    };
  }, 30_000, 'settings');
}

export async function getPublicBrandingSafe(): Promise<PublicBranding> {
  try {
    return await getPublicBranding();
  } catch {
    return {
      company: 'Nexus POS',
      browserTitle: 'Nexus POS — Retail & Restaurant',
      brandTagline: 'نظام إدارة المبيعات والمخزون والمحاسبة والمطاعم',
      footerText: '',
      showFooter: true,
      brandThemeColor: '#0284c7',
      showLogoOnLogin: true,
      showLogoOnReceipts: true,
      hasCustomLogo: false,
      hasCustomFavicon: false,
      logoVersion: '',
      faviconVersion: '',
      logoUrl: null,
      faviconUrl: '/icon.svg',
      allowSelfRegistration: true,
      enableAiAssistant: true,
      announcementEnabled: false,
      announcementText: '',
      announcementTone: 'info',
    };
  }
}
