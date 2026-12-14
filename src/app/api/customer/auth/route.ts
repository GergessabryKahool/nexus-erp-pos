import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { revokeCustomerSession, requestCustomerOtp, verifyCustomerOtp, normalizeCustomerPhone, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS } from '@/lib/server/customer-portal';
import { authCookieOptions } from '@/lib/security/cookies';
import { customerMessageProviderConfigured } from '@/lib/server/customer-messages';
import { enforceApplicationLicense } from '@/lib/security/license';
import { enumValue, strictFields } from '@/lib/domain/request-validation';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';

export async function GET() {
  return NextResponse.json({ messageDeliveryConfigured: customerMessageProviderConfigured() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJsonObject(request, 8192);
    const action = enumValue(body.action, ['request', 'verify', 'logout'], 'Customer authentication action');
    strictFields(body, action === 'request' ? ['action', 'phone'] : action === 'verify' ? ['action', 'phone', 'code'] : ['action']);
    if (action === 'request' || action === 'verify') await enforceApplicationLicense();
    const ip = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
    if (action === 'request') {
      const phone = normalizeCustomerPhone(body.phone);
      const ipQuota = await consumeRequestQuota('customer.auth.request.ip', ip || 'public-unresolved', ip ? 15 : 60, 15 * 60_000);
      const phoneQuota = await consumeRequestQuota('customer.auth.request.phone', phone, 5, 15 * 60_000);
      if (!ipQuota.allowed || !phoneQuota.allowed) {
        return NextResponse.json({ error: 'تم تجاوز الحد الأقصى لطلبات رمز التحقق. يرجى الانتظار قليلًا.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
      }
      return NextResponse.json(await requestCustomerOtp(phone, request), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'verify') {
      const phone = normalizeCustomerPhone(body.phone);
      const ipQuota = await consumeRequestQuota('customer.auth.verify.ip', ip || 'public-unresolved', ip ? 20 : 60, 15 * 60_000);
      const phoneQuota = await consumeRequestQuota('customer.auth.verify.phone', phone, 10, 15 * 60_000);
      if (!ipQuota.allowed || !phoneQuota.allowed) {
        return NextResponse.json({ error: 'تم تجاوز الحد الأقصى لمحاولات التحقق. يرجى الانتظار قليلًا.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
      }
      const session = await verifyCustomerOtp(phone, body.code);
      if (!('token' in session) || typeof session.token !== 'string') throw new Error('VALIDATION:تعذر إنشاء جلسة العميل.');
      const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
      response.cookies.set(CUSTOMER_COOKIE, session.token, authCookieOptions(request, CUSTOMER_SESSION_SECONDS));
      return response;
    }
    if (action === 'logout') {
      await revokeCustomerSession(request);
      const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
      response.cookies.set(CUSTOMER_COOKIE, '', authCookieOptions(request, 0));
      return response;
    }
    throw new Error('VALIDATION:عملية تسجيل الدخول غير صحيحة.');
  } catch (error) { return jsonError(error); }
}
