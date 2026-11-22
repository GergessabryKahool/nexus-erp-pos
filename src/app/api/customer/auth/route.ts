import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { revokeCustomerSession, requestCustomerOtp, verifyCustomerOtp, CUSTOMER_COOKIE, CUSTOMER_SESSION_SECONDS } from '@/lib/server/customer-portal';
import { authCookieOptions } from '@/lib/security/cookies';
import { customerMessageProviderConfigured } from '@/lib/server/customer-messages';
import { enforceApplicationLicense } from '@/lib/security/license';
import { enumValue, strictFields } from '@/lib/domain/request-validation';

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
    if (action === 'request') {
      return NextResponse.json(await requestCustomerOtp(body.phone, request), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'verify') {
      const session = await verifyCustomerOtp(body.phone, body.code);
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
