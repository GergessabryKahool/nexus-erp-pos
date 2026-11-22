import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { enforceApplicationLicense } from '@/lib/security/license';
import { cancelPublicReservation, publicReservationStatus } from '@/lib/server/public-customer-experience';

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    await enforceApplicationLicense();
    const { token } = await context.params;
    return NextResponse.json(await publicReservationStatus(token), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    assertSameOrigin(request);
    await enforceApplicationLicense();
    const { token } = await context.params;
    return NextResponse.json(await cancelPublicReservation(token), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
