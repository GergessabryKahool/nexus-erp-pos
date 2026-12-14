import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/server/http';
import { enforceApplicationLicense } from '@/lib/security/license';
import { publicOrderTracking } from '@/lib/server/public-customer-experience';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    await enforceApplicationLicense();
    const ip = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const quota = await consumeRequestQuota('public.orders.track', ip || 'public-unresolved', ip ? 60 : 180, 60_000);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'Too many tracking requests. Please try again shortly.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } });
    }
    const { token } = await context.params;
    return NextResponse.json(await publicOrderTracking(token), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
