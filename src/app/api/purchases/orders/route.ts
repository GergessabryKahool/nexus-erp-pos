import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, assertWarehouseAccess, requireAnyPermission, requirePermission } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, positiveNumber, requiredUuid } from '@/lib/server/http';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { enumValue, inputObject } from '@/lib/domain/request-validation';
import { idempotentOperation } from '@/lib/domain/requests';
import { convertQuantity } from '@/lib/domain/units';

export async function GET() {
  try {
    const actor = await requirePermission('purchases.view');
    const orders = await query(`SELECT o.id, o.order_number AS "orderNumber", o.branch_id AS "branchId", o.warehouse_id AS "warehouseId", o.supplier_id AS "supplierId", s.name AS "supplierName", o.status, o.notes,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('productId',i.product_id,'unitId',i.unit_id,'quantity',i.ordered_quantity,'receivedQuantity',i.received_quantity,'unitCost',i.unit_cost,'name',p.name,'trackBatches',p.track_batches)) FROM purchase_order_items i JOIN products p ON p.id=i.product_id WHERE i.purchase_order_id=o.id),'[]') AS items
      FROM purchase_orders o JOIN suppliers s ON s.id=o.supplier_id WHERE ($1::uuid IS NULL OR o.branch_id=$1) ORDER BY o.created_at DESC LIMIT 200`, [actor.branchId]);
    const suppliers = await query('SELECT id,name FROM suppliers WHERE active=true ORDER BY name LIMIT 1000');
    return NextResponse.json({ orders: orders.rows, suppliers: suppliers.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('purchases.create');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const requestKey=requiredUuid(body.requestKey,'Purchase request');
    const branchId = requiredUuid(body.branchId, 'Branch');
    const warehouseId = requiredUuid(body.warehouseId, 'Warehouse');
    const supplierId = requiredUuid(body.supplierId, 'Supplier');
    assertActorBranch(actor, branchId); await assertWarehouseAccess(actor, warehouseId);
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw new Error('VALIDATION:An order requires 1–100 items.');
    const items = body.items.map((value: unknown) => { const item=inputObject(value,'Order item'); return { productId: requiredUuid(item.productId, 'Product'), unitId: requiredUuid(item.unitId, 'Unit'), quantity: positiveNumber(item.quantity, 'Quantity'), unitCost: nonNegativeNumber(item.unitCost, 'Unit cost') }; });
    if (new Set(items.map((item: { productId: string }) => item.productId)).size !== items.length) throw new Error('VALIDATION:Combine duplicate product lines.');
    const result = await transaction(client => idempotentOperation(client,actor.id,requestKey,'purchase_order',body,async()=>{
      if (!(await client.query('SELECT 1 FROM warehouses WHERE id=$1 AND branch_id=$2 AND active', [warehouseId, branchId])).rowCount) throw new Error('VALIDATION:Warehouse does not belong to this branch.');
      if (!(await client.query('SELECT 1 FROM suppliers WHERE id=$1 AND active', [supplierId])).rowCount) throw new Error('VALIDATION:Choose an active supplier.');
      const order = (await client.query(`INSERT INTO purchase_orders (order_number,supplier_id,branch_id,warehouse_id,notes,created_by) VALUES ('PO-'||gen_random_uuid(),$1,$2,$3,$4,$5) RETURNING id`, [supplierId, branchId, warehouseId, typeof body.notes === 'string' ? body.notes.slice(0, 1000) : null, actor.id])).rows[0];
      for (const item of items) {
        const product = (await client.query<{ inventory_unit_id: string; track_inventory: boolean }>('SELECT inventory_unit_id, track_inventory FROM products WHERE id=$1 AND archived_at IS NULL', [item.productId])).rows[0];
        if (!product || !product.track_inventory) throw new Error('VALIDATION:Choose an active stock-tracked product.');
        if (!(await client.query('SELECT 1 FROM units WHERE id=$1 AND active', [item.unitId])).rowCount) throw new Error('VALIDATION:Choose an active unit.');
        await convertQuantity(client, item.quantity, item.unitId, product.inventory_unit_id, item.productId);
        await client.query('INSERT INTO purchase_order_items (purchase_order_id,product_id,unit_id,ordered_quantity,unit_cost) VALUES ($1,$2,$3,$4,$5)', [order.id, item.productId, item.unitId, item.quantity, item.unitCost]);
      }
      await client.query("INSERT INTO audit_logs (user_id,action,entity_type,entity_id) VALUES ($1,'PURCHASE_ORDER_CREATED','purchase_order',$2)", [actor.id, order.id]);
      return order;
    }));
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request) {
  try {
    await requireAnyPermission('purchases.approve','purchases.create');
    assertSameOrigin(request); const body = await readJsonObject(request);
    const id = requiredUuid(body.id, 'Order'); const status = enumValue(body.status, ['PENDING_APPROVAL','APPROVED','CANCELLED'], 'Order status');
    const actor = status === 'APPROVED'
      ? await requirePermission('purchases.approve')
      : status === 'CANCELLED'
      ? await requireAnyPermission('purchases.approve', 'purchases.create')
      : await requirePermission('purchases.create');
    await transaction(async client => {
      const order = (await client.query('SELECT branch_id,status FROM purchase_orders WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!order) throw new Error('VALIDATION:Order was not found.'); assertActorBranch(actor, order.branch_id);
      if(order.status===status)return;
      const allowed: Record<string, string[]> = { DRAFT: ['PENDING_APPROVAL', 'CANCELLED'], PENDING_APPROVAL: ['APPROVED', 'CANCELLED'], APPROVED: ['CANCELLED'] };
      if (!allowed[order.status]?.includes(status)) throw new Error('VALIDATION:Invalid purchase-order transition.');
      await client.query("UPDATE purchase_orders SET status=$2, approved_by=CASE WHEN $2='APPROVED' THEN $3 ELSE approved_by END, updated_at=now() WHERE id=$1", [id, status, actor.id]);
      await client.query("INSERT INTO audit_logs (user_id,action,entity_type,entity_id,before_data,after_data) VALUES ($1,'PURCHASE_ORDER_STATUS_CHANGED','purchase_order',$2,$3,$4)", [actor.id, id, JSON.stringify({ status: order.status }), JSON.stringify({ status })]);
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
