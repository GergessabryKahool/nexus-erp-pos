import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, requireAnyPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { transitionRestaurantOrder } from '@/lib/domain/restaurant';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAnyPermission('restaurant.orders','restaurant.kitchen','restaurant.delivery');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const status = requiredString(body.status, 'Status');
    const actor = await requireAnyPermission('restaurant.orders', ...(['PREPARING', 'READY'].includes(status) ? ['restaurant.kitchen' as const] : status === 'OUT_FOR_DELIVERY' ? ['restaurant.delivery' as const] : []));
    const { id } = await context.params;
    const orderId = requiredUuid(id, 'Restaurant order');
    const order = await query<{ branch_id: string }>(
      'SELECT branch_id FROM restaurant_orders WHERE id = $1',
      [orderId],
    );
    if (!order.rows[0]) throw new Error('VALIDATION:Restaurant order was not found.');
    assertActorBranch(actor, order.rows[0].branch_id);
    const result = await transitionRestaurantOrder(orderId, status, actor.id);
    broadcastRealtimeEvent('kitchen:update', { orderId, status, actorId: actor.id, branchId: order.rows[0].branch_id });
    return NextResponse.json(result);
  } catch (error) { return jsonError(error); }
}
