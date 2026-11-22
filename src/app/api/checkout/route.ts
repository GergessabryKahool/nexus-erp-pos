import { NextResponse } from 'next/server';
import { assertActorBranch, assertActorPermission, assertWarehouseAccess, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { parseCheckoutRequest } from '@/lib/domain/checkout-request';
import { completeCheckout } from '@/lib/domain/checkout';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('sales.create');
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('checkout.create', actor.id, 120, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many checkout requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    const input = parseCheckoutRequest(await readJsonObject(request));
    assertActorBranch(actor, input.sale.branchId);
    await assertWarehouseAccess(actor, input.sale.warehouseId);
    if (input.sale.items.some(item => (item.discount ?? 0) > 0)) assertActorPermission(actor, 'sales.discount');
    const result = await completeCheckout(input, actor);
    broadcastRealtimeEvent('sale:completed', { branchId: input.sale.branchId, saleId: result.sale.id });
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return jsonError(error); }
}
