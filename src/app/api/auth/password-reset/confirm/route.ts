import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { passwordResetInput } from '@/lib/security/auth-input';
import { fingerprintResetEmail, hashPasswordResetToken } from '@/lib/security/password-reset';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { confirmPasswordRecovery } from '@/lib/server/password-recovery';
import { authCookieOptions } from '@/lib/security/cookies';
import { SESSION_COOKIE } from '@/lib/security/session';
import { BACKEND_ACCESS_COOKIE } from '@/lib/security/backend-access';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = passwordResetInput(await readJsonObject(request, 16 * 1024));
    const address = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS) || 'unresolved';
    const addressQuota = await consumeRequestQuota('password-reset.confirm.address', address, 30, 15 * 60_000);
    const subject = input.method === 'otp' ? fingerprintResetEmail(input.email)
      : input.method === 'token' ? hashPasswordResetToken(input.token) : 'master-key';
    const artifactQuota = await consumeRequestQuota(`password-reset.confirm.${input.method}`, subject, input.method === 'master' ? 5 : 10, 15 * 60_000);
    if (!addressQuota.allowed || !artifactQuota.allowed) {
      return NextResponse.json({ error: 'محاولات استرداد كثيرة. يرجى الانتظار 15 دقيقة.' }, { status: 429, headers: { 'Retry-After': '900' } });
    }
    await confirmPasswordRecovery(input);
    const response = NextResponse.json({ ok: true, message: 'تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بها.' });
    response.cookies.set(SESSION_COOKIE, '', authCookieOptions(request, 0));
    response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));
    return response;
  } catch (error) { return jsonError(error); }
}
