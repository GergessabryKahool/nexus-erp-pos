import { NextResponse } from 'next/server';
import { requireActor, assertActorBranch } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject, requiredUuid } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { onlineAccess } from '@/lib/domain/online';
import {
  bindTurboShipment,
  carrierCode,
  syncTurboOrder,
  createTurboShipment,
  cancelTurboShipment,
  turboLocations,
} from '@/lib/server/turbo';

export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    onlineAccess(actor, 'online.dispatch');
    const { searchParams } = new URL(request.url);
    const gov = searchParams.get('government');
    if(gov!==null&&!/^\d{1,5}$/.test(gov))throw new Error('VALIDATION:Invalid government identifier.');
    const governmentId = gov ? Number(gov) : undefined;
    const locations = await turboLocations(governmentId);
    return NextResponse.json({ locations });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireActor();
    onlineAccess(actor, 'online.dispatch');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const id = requiredUuid(body.orderId, 'Order');

    const row = (await query<{ branch_id: string }>('SELECT branch_id FROM online_orders WHERE id = $1', [id])).rows[0];
    if (!row) throw new Error('VALIDATION:الطلب غير موجود.');
    assertActorBranch(actor, row.branch_id);

    if (body.action === 'create') {
      const options = {
        weight: body.weight ? Number(body.weight) : 1,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        isFragile: Boolean(body.isFragile),
        deliveryType: body.deliveryType ? Number(body.deliveryType) : 0,
        government: typeof body.government === 'string' ? body.government.trim() : undefined,
        area: typeof body.area === 'string' ? body.area.trim() : undefined,
        address: typeof body.address === 'string' ? body.address.trim() : undefined,
        phone2: typeof body.phone2 === 'string' ? body.phone2.trim() : undefined,
      };
      const result = await createTurboShipment(actor, id, options);
      return NextResponse.json(result);
    }

    if (body.action === 'cancel') {
      const result = await cancelTurboShipment(actor, id);
      return NextResponse.json(result);
    }

    if (body.action === 'bind') {
      return NextResponse.json(await bindTurboShipment(actor, id, carrierCode(body.carrierCode)));
    }

    if (body.action === 'sync') {
      return NextResponse.json(await syncTurboOrder(id, true));
    }

    throw new Error('VALIDATION:إجراء شحن غير صالح.');
  } catch (error) {
    return jsonError(error);
  }
}

