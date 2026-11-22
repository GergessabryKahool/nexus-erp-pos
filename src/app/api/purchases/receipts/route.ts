import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertWarehouseAccess, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString } from '@/lib/server/http';
import { receiveGoods } from '@/lib/domain/purchasing';
import { query } from '@/lib/server/db';
import { parseReceiptRequest } from '@/lib/domain/operational-requests';

export async function GET() {
  try {
    const actor = await requirePermission('purchases.view');
    const receipts = await query(`
      SELECT r.id, r.receipt_number AS "receiptNumber", r.purchase_order_id AS "purchaseOrderId",
             r.supplier_id AS "supplierId", s.name AS "supplierName",
             r.warehouse_id AS "warehouseId", w.name AS "warehouseName",
             r.status, r.received_at AS "receivedAt", r.created_at AS "createdAt",
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', i.id,
                 'productId', i.product_id,
                 'productName', p.name,
                 'unitId', i.unit_id,
                 'quantity', i.quantity,
                 'unitCost', i.unit_cost,
                 'batchId', i.batch_id
               ))
               FROM goods_receipt_items i
               JOIN products p ON p.id = i.product_id
               WHERE i.goods_receipt_id = r.id
             ), '[]'::jsonb) AS items
      FROM goods_receipts r
      JOIN suppliers s ON s.id = r.supplier_id
      JOIN warehouses w ON w.id = r.warehouse_id
      WHERE ($1::uuid IS NULL OR w.branch_id = $1)
      ORDER BY r.created_at DESC
      LIMIT 100
    `, [actor.branchId]);
    return NextResponse.json({ receipts: receipts.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('purchases.receive');
    assertSameOrigin(request);
    const input = parseReceiptRequest(await readJsonObject(request));
    await assertWarehouseAccess(actor, input.warehouseId);
    const receipt = await receiveGoods(input, actor.id);
    return NextResponse.json(receipt, { status: 201 });
  } catch (error) { return jsonError(error); }
}

