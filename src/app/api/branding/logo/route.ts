import { NextResponse } from 'next/server';
import { AuthorizationError, requirePermission } from '@/lib/server/auth';
import { deleteBrandAsset, getBrandAssetSafe, saveBrandAsset } from '@/lib/server/branding';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { normalizeBrandAssetDataUrl } from '@/lib/server/images';

export async function GET(request: Request) {
  try {
    const asset = await getBrandAssetSafe('logo');
    if (!asset) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    const cacheControl = new URL(request.url).searchParams.has('v')
      ? 'public, max-age=300, stale-while-revalidate=600'
      : 'no-store';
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
    const asset = await getBrandAssetSafe('logo');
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
    const body = await readJsonObject(request, 2_500_000);
    const normalized = await normalizeBrandAssetDataUrl(body.imageDataUrl, 'logo', 1_500_000);
    const saved = await saveBrandAsset('logo', normalized, actor.id);
    const version = String(new Date(saved.updatedAt).getTime());
    return NextResponse.json(
      { ok: true, logoUrl: `/api/branding/logo?v=${version}`, version, ...saved },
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
    await deleteBrandAsset('logo', actor.id);
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}
