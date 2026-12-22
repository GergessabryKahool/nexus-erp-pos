import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { normalizeBrandAssetDataUrl, normalizeBrandAssetBuffer } from '../src/lib/server/images';
import {
  APPLICATION_SETTING_DEFAULTS,
  APPLICATION_SETTING_GROUPS,
  validateApplicationSetting,
} from '../src/lib/server/application-settings';
import { createSession, readSession } from '../src/lib/security/session';

process.env.SESSION_SECRET = 'unit-test-only-strong-session-secret-at-least-thirty-two-characters';

test('default static favicon.ico is a valid multi-resolution binary ICO alongside SVG and Apple icon', async () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const [ico, svg, apple] = await Promise.all([
    readFile(path.join(publicDir, 'favicon.ico')),
    readFile(path.join(publicDir, 'icon.svg'), 'utf8'),
    readFile(path.join(publicDir, 'apple-touch-icon.png')),
  ]);

  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  assert.ok(svg.includes('<svg') && svg.includes('viewBox="0 0 512 512"'));

  const appleMeta = await sharp(apple).metadata();
  assert.equal(appleMeta.format, 'png');
  assert.equal(appleMeta.width, 180);
  assert.equal(appleMeta.height, 180);
});

test('brand asset normalization sanitizes logos to WebP and favicons (including PNG-in-ICO) to 128x128 PNG', async () => {
  const png = await sharp({
    create: { width: 800, height: 400, channels: 4, background: { r: 2, g: 132, b: 199, alpha: 1 } },
  }).png().toBuffer();
  const pngDataUrl = `data:image/png;base64,${png.toString('base64')}`;

  const logo = await normalizeBrandAssetDataUrl(pngDataUrl, 'logo');
  assert.equal(logo.contentType, 'image/webp');
  assert.equal(logo.data.toString('ascii', 8, 12), 'WEBP');
  assert.ok(logo.width <= 512 && logo.height <= 512);

  const favicon = await normalizeBrandAssetDataUrl(pngDataUrl, 'favicon');
  assert.equal(favicon.contentType, 'image/png');
  assert.equal(favicon.width, 128);
  assert.equal(favicon.height, 128);

  // Convert uploaded logo buffer directly into a favicon (1-click server action).
  const copiedFavicon = await normalizeBrandAssetBuffer(logo.data, 'favicon');
  assert.equal(copiedFavicon.contentType, 'image/png');
  assert.equal(copiedFavicon.width, 128);
  assert.equal(copiedFavicon.height, 128);

  // Accept real PNG-in-ICO files for favicons.
  const icoBytes = await readFile(path.resolve(process.cwd(), 'public', 'favicon.ico'));
  const icoFavicon = await normalizeBrandAssetDataUrl(`data:image/x-icon;base64,${icoBytes.toString('base64')}`, 'favicon');
  assert.equal(icoFavicon.contentType, 'image/png');
  assert.equal(icoFavicon.width, 128);
  assert.equal(icoFavicon.height, 128);

  // Reject SVG XSS payloads, ICO for logo, corrupted ICO, and oversized files.
  await assert.rejects(normalizeBrandAssetDataUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=', 'logo'));
  await assert.rejects(normalizeBrandAssetDataUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=', 'favicon'));
  await assert.rejects(normalizeBrandAssetDataUrl(`data:image/x-icon;base64,${icoBytes.toString('base64')}`, 'logo'));
  await assert.rejects(normalizeBrandAssetDataUrl('data:image/x-icon;base64,AAAA', 'favicon'));
  await assert.rejects(normalizeBrandAssetDataUrl(pngDataUrl, 'favicon', 16));
});

test('application settings preserve granular non-admin groups and restrict new branding/admin groups to system.admin', () => {
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.identity.keys], ['company', 'legalName', 'phone', 'email', 'address']);
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.tax.keys], ['tax']);
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.sales.keys], ['maxDiscount', 'allowCredit', 'customerRequired']);
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.receipts.keys], ['receiptFooter', 'printAfterSale']);
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.operations.keys], ['systemMode', 'holdSales', 'barcodeAutoFocus']);
  assert.deepEqual([...APPLICATION_SETTING_GROUPS.inventory.keys], ['allowNegativeStock']);

  for (const adminGroup of ['branding', 'adminSecurity', 'adminOperations'] as const) {
    assert.equal(APPLICATION_SETTING_GROUPS[adminGroup].permission, 'system.admin');
    assert.equal(APPLICATION_SETTING_GROUPS[adminGroup].adminOnly, true);
  }

  // Every default key validates cleanly.
  for (const [key, value] of Object.entries(APPLICATION_SETTING_DEFAULTS)) {
    assert.doesNotThrow(() => validateApplicationSetting(key, value), `Default for ${key} should be valid`);
  }

  // Strict bounds & format checks on new admin settings.
  validateApplicationSetting('brandThemeColor', '#1E40AF');
  validateApplicationSetting('sessionTimeoutHours', 4);
  validateApplicationSetting('maxFailedLoginAttempts', 8);
  validateApplicationSetting('lockoutDurationMinutes', 30);
  validateApplicationSetting('announcementTone', 'warning');
  validateApplicationSetting('invoicePrefix', 'NEX-2026_');

  assert.throws(() => validateApplicationSetting('brandThemeColor', 'red'), /hex theme color/);
  assert.throws(() => validateApplicationSetting('brandThemeColor', 'url(javascript:alert(1))'), /hex theme color/);
  assert.throws(() => validateApplicationSetting('sessionTimeoutHours', 0), /between 1 and 8/);
  assert.throws(() => validateApplicationSetting('sessionTimeoutHours', 24), /between 1 and 8/);
  assert.throws(() => validateApplicationSetting('sessionTimeoutHours', 2.5), /between 1 and 8/);
  assert.throws(() => validateApplicationSetting('maxFailedLoginAttempts', 2), /between 3 and 20/);
  assert.throws(() => validateApplicationSetting('maxFailedLoginAttempts', 25), /between 3 and 20/);
  assert.throws(() => validateApplicationSetting('lockoutDurationMinutes', 1), /between 5 and 120/);
  assert.throws(() => validateApplicationSetting('announcementTone', 'danger'), /announcement tone/);
  assert.throws(() => validateApplicationSetting('invoicePrefix', '<script>'), /Invoice prefix/);
  assert.throws(() => validateApplicationSetting('unknownAdminField', true), /Unknown setting/);
});

test('custom session timeout respects configured hours within the 1-8 hour security ceiling', () => {
  const shortSession = createSession('user-1', 'pw-hash', undefined, 2 * 3600);
  assert.equal(shortSession.maxAge, 7200);
  assert.ok(readSession(shortSession.token));

  const clampedLow = createSession('user-1', 'pw-hash', undefined, 60);
  assert.equal(clampedLow.maxAge, 3600);
  assert.ok(readSession(clampedLow.token));

  const clampedHigh = createSession('user-1', 'pw-hash', undefined, 48 * 3600);
  assert.equal(clampedHigh.maxAge, 8 * 3600);
  assert.ok(readSession(clampedHigh.token));
});
