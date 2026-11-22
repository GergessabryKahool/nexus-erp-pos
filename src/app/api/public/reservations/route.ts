import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { createPublicReservation, publicReservationBranches } from '@/lib/server/public-customer-experience';
import { flushCustomerMessages } from '@/lib/server/customer-messages';
import { enforceApplicationLicense } from '@/lib/security/license';

export async function GET() {
  try {
    await enforceApplicationLicense();
    return NextResponse.json({ branches: await publicReservationBranches() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await enforceApplicationLicense();
    const result = await createPublicReservation(await readJsonObject(request), request);
    await flushCustomerMessages(20);
    return NextResponse.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
