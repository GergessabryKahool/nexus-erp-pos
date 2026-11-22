import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { onlineAccess, saveCourier } from '@/lib/domain/online';
import { query } from '@/lib/server/db';

export async function GET() {
  try {
    const actor = await requireActor();
    onlineAccess(actor);
    const canSeeFinance = actor.permissions.includes('system.admin') || actor.permissions.includes('online.finance');
    const result = await query(
      `SELECT id, branch_id, name, phone, active, provider_code, ${canSeeFinance ? 'balance' : 'NULL::numeric AS balance'}
       FROM online_couriers
       WHERE ($1::uuid IS NULL OR branch_id=$1)
       ORDER BY name`,
      [actor.branchId]
    );
    return NextResponse.json({ couriers: result.rows });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    return NextResponse.json(await saveCourier(await readJsonObject(request), actor));
  } catch (error) {
    return jsonError(error);
  }
}

