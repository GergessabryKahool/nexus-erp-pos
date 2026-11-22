import { NextResponse } from 'next/server';
import { currentActor } from '@/lib/server/auth';
import { jsonError } from '@/lib/server/http';
import { enforceApplicationLicense } from '@/lib/security/license';

export async function GET() {
  try {
    const actor = await currentActor();
    if (!actor) return NextResponse.json({ actor: null }, { status: 401 });
    await enforceApplicationLicense();
    return NextResponse.json({ actor });
  } catch (error) { return jsonError(error); }
}
