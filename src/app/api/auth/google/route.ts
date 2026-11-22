import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { authCookieOptions } from '@/lib/security/cookies';
import { SESSION_COOKIE } from '@/lib/security/session';
import { BACKEND_ACCESS_COOKIE } from '@/lib/security/backend-access';
import { authenticateGoogleUser } from '@/lib/server/oauth-auth';
import { assertAuthFields, authString, deviceFingerprintValue } from '@/lib/security/auth-input';
import { GoogleIdentityError } from '@/lib/security/google-id-token';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request, 24 * 1024);
    assertAuthFields(body, ['credential', 'deviceFingerprint']);
    const credential = authString(body.credential, 'Google credential', 16_384);
    const deviceFingerprint = deviceFingerprintValue(body.deviceFingerprint);

    const clientAddress = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const quotaKey = clientAddress || 'google-auth';
    const quota = await consumeRequestQuota('login.google', quotaKey, 30, 15 * 60_000);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: 'تجاوزت عدد محاولات الدخول المسموح بها عبر Google. يرجى الانتظار قليلاً.' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } }
      );
    }

    const result = await authenticateGoogleUser({ credential, deviceFingerprint });

    const response = NextResponse.json({
      ok: true,
      registered: result.registered,
      isSystemAdmin: result.isSystemAdmin,
      user: result.user,
    });

    response.cookies.set(SESSION_COOKIE, result.session.token, authCookieOptions(request, result.session.maxAge));
    response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));

    return response;
  } catch (error) {
    if (error instanceof GoogleIdentityError) return NextResponse.json({ error: 'تعذر التحقق من هوية حساب Google.' }, { status: 401 });
    return jsonError(error);
  }
}
