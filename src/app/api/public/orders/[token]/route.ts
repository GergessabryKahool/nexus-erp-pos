import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/server/http';
import { enforceApplicationLicense } from '@/lib/security/license';
import { publicOrderTracking } from '@/lib/server/public-customer-experience';

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    await enforceApplicationLicense();
    const { token } = await context.params;
    return NextResponse.json(await publicOrderTracking(token), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
