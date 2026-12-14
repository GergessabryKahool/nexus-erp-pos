import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { customerAccount, customerIdentity, linkCustomerGiftCard, submitCustomerReview } from '@/lib/server/customer-portal';
import { enforceApplicationLicense } from '@/lib/security/license';
import { enumValue, strictFields } from '@/lib/domain/request-validation';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

export async function GET(request: Request) {
  try {
    await enforceApplicationLicense();
    const identity = await customerIdentity(request);
    if (!identity) return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json(await customerAccount(identity.id), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await enforceApplicationLicense();
    const identity = await customerIdentity(request);
    if (!identity) return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const quota = await consumeRequestQuota('customer.account.write', identity.id, 20, 15 * 60_000);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'تم تجاوز الحد الأقصى للطلبات. يرجى المحاولة لاحقًا.' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '900' } });
    }
    const body = await readJsonObject(request, 16_384);
    const action = enumValue(body.action, ['link-gift-card', 'review'], 'Customer account action');
    if (action === 'link-gift-card') {
      strictFields(body, ['action', 'code']);
      await linkCustomerGiftCard(identity.id, body.code);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    strictFields(body, ['action', 'saleId', 'rating', 'comment']);
    return NextResponse.json(await submitCustomerReview(identity.id, body.saleId, body.rating, body.comment), { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
