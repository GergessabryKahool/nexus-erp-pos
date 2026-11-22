import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { customerAccount, customerIdentity, linkCustomerGiftCard, submitCustomerReview } from '@/lib/server/customer-portal';
import { enforceApplicationLicense } from '@/lib/security/license';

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
    const body = await readJsonObject(request) as Record<string, unknown>;
    if (body.action === 'link-gift-card') {
      await linkCustomerGiftCard(identity.id, body.code);
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (body.action === 'review') {
      return NextResponse.json(await submitCustomerReview(identity.id, body.saleId, body.rating, body.comment), { status: 201, headers: { 'Cache-Control': 'no-store' } });
    }
    throw new Error('VALIDATION:عملية الحساب غير صحيحة.');
  } catch (error) { return jsonError(error); }
}
