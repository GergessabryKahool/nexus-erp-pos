import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertActorBranch, requireAnyPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString } from '@/lib/server/http';
import { createRestaurantOrder } from '@/lib/domain/restaurant';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';
import { parseRestaurantOrderRequest } from '@/lib/domain/operational-requests';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requireAnyPermission('restaurant.orders', 'restaurant.kitchen', 'restaurant.tables', 'restaurant.delivery');
    const tableId=optionalUuid(new URL(request.url).searchParams.get('tableId'),'Table');
    const orders = await query(`SELECT o.id, o.order_number AS "orderNumber",
        o.branch_id AS "branchId", o.order_type AS "orderType", o.status,
        o.total, o.created_at AS "createdAt", o.table_id AS "tableId", t.name AS "tableName",o.customer_id AS "customerId",s.id AS "saleId",s.sale_number AS "saleNumber",
        c.name AS "customerName",
        COALESCE(jsonb_agg(jsonb_build_object(
          'productId', p.id, 'name', p.name, 'quantity', oi.quantity,
          'unitPrice', oi.unit_price, 'notes', oi.notes,'modifiers',oi.modifiers
        )) FILTER (WHERE oi.id IS NOT NULL), '[]'::jsonb) AS items
      FROM restaurant_orders o
      LEFT JOIN restaurant_tables t ON t.id = o.table_id
      LEFT JOIN customers c ON c.id = o.customer_id
      LEFT JOIN sales s ON s.restaurant_order_id=o.id
      LEFT JOIN restaurant_order_items oi ON oi.restaurant_order_id = o.id
      LEFT JOIN products p ON p.id = oi.product_id
      WHERE ($1::uuid IS NULL OR o.branch_id = $1) AND ($2::uuid IS NULL OR o.table_id=$2)
      GROUP BY o.id, t.name, c.name,s.id
      ORDER BY CASE WHEN $2::uuid IS NOT NULL AND o.status NOT IN ('COMPLETED','CANCELLED') THEN 0 ELSE 1 END,o.created_at DESC LIMIT 100`, [actor.branchId,tableId]);
    return NextResponse.json({ orders: orders.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('restaurant.orders');
    assertSameOrigin(request);
    const input=parseRestaurantOrderRequest(await readJsonObject(request));
    assertActorBranch(actor, input.branchId);
    const order = await createRestaurantOrder(input, actor.id);
    broadcastRealtimeEvent('order:new', { orderId: order.id, orderNumber: order.order_number, branchId:input.branchId });
    return NextResponse.json(order, { status: 201 });
  } catch (error) { return jsonError(error); }
}
