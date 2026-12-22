import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { AuthorizationError, requirePermission } from '@/lib/server/auth';
import { copyLogoToFavicon, deleteBrandAsset, getBrandAssetSafe, saveBrandAsset } from '@/lib/server/branding';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { normalizeBrandAssetDataUrl } from '@/lib/server/images';

let cachedDefaultSvg: Buffer | null = null;
async function defaultFaviconSvg(): Promise<Buffer> {
  if (cachedDefaultSvg) return cachedDefaultSvg;
  try {
    cachedDefaultSvg = await readFile(path.join(process.cwd(), 'public', 'icon.svg'));
    return cachedDefaultSvg;
  } catch {
    return Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0284c7"/><path d="M18 46V18h8l12 16V18h8v28h-8L26 30v16h-8z" fill="#fff"/></svg>',
      'utf8',
    );
  }
}

export async function GET(request: Request) {
  try {
    const asset = await getBrandAssetSafe('favicon');
    const cacheControl = new URL(request.url).searchParams.has('v')
      ? 'public, max-age=300, stale-while-revalidate=600'
      : 'no-store';

    if (!asset) {
      const svg = await defaultFaviconSvg();
      return new Response(new Uint8Array(svg), {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (request.headers.get('if-none-match') === asset.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: asset.etag,
          'Cache-Control': cacheControl,
        },
      });
    }

    return new Response(new Uint8Array(asset.data), {
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': cacheControl,
        ETag: asset.etag,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function HEAD() {
  try {
    const asset = await getBrandAssetSafe('favicon');
    return new Response(null, {
      status: asset ? 204 : 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('system.admin');
    if (actor.branchId) throw new AuthorizationError('Only global administrators can update site branding.');
    assertSameOrigin(request);
    const body = await readJsonObject(request, 2_000_000);
    const saved = body.fromLogo === true
      ? await copyLogoToFavicon(actor.id)
      : await saveBrandAsset('favicon', await normalizeBrandAssetDataUrl(body.imageDataUrl, 'favicon', 1_000_000), actor.id);
    const version = String(new Date(saved.updatedAt).getTime());
    return NextResponse.json(
      { ok: true, faviconUrl: `/api/branding/favicon?v=${version}`, version, ...saved },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await requirePermission('system.admin');
    if (actor.branchId) throw new AuthorizationError('Only global administrators can update site branding.');
    assertSameOrigin(request);
    await deleteBrandAsset('favicon', actor.id);
    return NextResponse.json({ ok: true, faviconUrl: '/icon.svg' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}
