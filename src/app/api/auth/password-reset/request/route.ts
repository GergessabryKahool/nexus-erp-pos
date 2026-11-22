import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { assertAuthFields, authEmail } from '@/lib/security/auth-input';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';
import { requestPasswordRecovery } from '@/lib/server/password-recovery';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request, 16 * 1024);
    assertAuthFields(body, ['email']);
    const email = authEmail(body.email);
    const address = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS) || 'unresolved';
    const emailQuota = await consumeRequestQuota('password-reset.email', email, 5, 15 * 60_000);
    const addressQuota = await consumeRequestQuota('password-reset.address', address, 30, 15 * 60_000);
    if (!emailQuota.allowed || !addressQuota.allowed) {
      return NextResponse.json({ error: 'محاولات كثيرة لإرسال الكود. يرجى الانتظار 15 دقيقة.' }, { status: 429, headers: { 'Retry-After': '900' } });
    }
    await requestPasswordRecovery(email);
    return NextResponse.json({
      ok: true, email,
      message: 'إذا كان البريد الإلكتروني مسجلاً في النظام، فسيتم إرسال كود التحقق إليه.',
    });
  } catch (error) { return jsonError(error); }
}
