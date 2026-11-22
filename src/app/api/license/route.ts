import { NextResponse } from 'next/server';
import { currentLicenseState } from '@/lib/security/license';
import { activateLicenseCode, LicenseAlreadyActiveError } from '@/lib/security/license-activation';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';

function publicState(state: Awaited<ReturnType<typeof currentLicenseState>>) {
  return {
    enforcement: state.enforcement,
    status: state.status,
    fingerprint: state.status === 'active' ? null : state.fingerprint,
    publicKeyConfigured: state.publicKeyConfigured,
    instanceSecretConfigured: state.instanceSecretConfigured,
    expiresAt: state.license?.expiresAt ?? null,
  };
}

export async function GET() {
  try {
    return NextResponse.json(publicState(await currentLicenseState()), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const state = await currentLicenseState();
    if (state.status === 'active') {
      return NextResponse.json({ error: 'هذا التثبيت مفعّل بالفعل.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
    }
    const quota = await consumeRequestQuota('license.prelogin', state.installationId, 5, 15 * 60_000);
    const clientAddress = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS) || 'unresolved';
    const addressQuota = await consumeRequestQuota('license.prelogin.address', clientAddress, 10, 15 * 60_000);
    if (!quota.allowed || !addressQuota.allowed) {
      return NextResponse.json({ error: 'محاولات التفعيل كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
    }
    const body = await readJsonObject(request);
    const activated = await activateLicenseCode(body.code, null, 'pre-login', true);
    return NextResponse.json(publicState(activated), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof LicenseAlreadyActiveError) {
      return NextResponse.json({ error: error.message }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
    }
    return jsonError(error);
  }
}
