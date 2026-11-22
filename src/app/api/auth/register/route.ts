import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { authCookieOptions } from '@/lib/security/cookies';
import { BACKEND_ACCESS_COOKIE } from '@/lib/security/backend-access';
import { assertAuthFields, authEmail, authString, deviceFingerprintValue } from '@/lib/security/auth-input';
import { newPasswordValue } from '@/lib/security/password-policy';
import { SESSION_COOKIE } from '@/lib/security/session';
import { registerWithEmailPassword } from '@/lib/server/oauth-auth';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request, 16 * 1024);
    assertAuthFields(body, ['name', 'email', 'password', 'deviceFingerprint']);

    const clientAddress = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    const quotaKey = clientAddress || 'register-quota';
    const quota = await consumeRequestQuota('register.user', quotaKey, 15, 15 * 60_000);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد محاولات التسجيل المسموح بها. يرجى الانتظار 15 دقيقة.' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } }
      );
    }

    const result = await registerWithEmailPassword({
      name: authString(body.name, 'Name', 100), email: authEmail(body.email), password: newPasswordValue(body.password),
      deviceFingerprint: deviceFingerprintValue(body.deviceFingerprint),
    });

    const response = NextResponse.json({
      ok: true,
      registered: true,
      user: result.user,
      isSystemAdmin: result.isSystemAdmin,
    });

    response.cookies.set(SESSION_COOKIE, result.session.token, authCookieOptions(request, result.session.maxAge));
    response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));

    return response;
  } catch (error) {
    return jsonError(error);
  }
}
