import { NextResponse } from 'next/server';
import { getPublicBrandingSafe } from '@/lib/server/branding';
import { jsonError } from '@/lib/server/http';

export async function GET() {
  try {
    const branding = await getPublicBrandingSafe();
    return NextResponse.json(branding, {
      headers: {
        'Cache-Control': 'public, max-age=5, stale-while-revalidate=15',
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
