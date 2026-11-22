import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertWarehouseAccess, requireAnyPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';
import { createTransfer } from '@/lib/domain/transfers';
import { inputRecord } from '@/lib/domain/online';

export async function GET() {
  try {
    const actor = await requireAnyPermission('inventory.transfer', 'transfers.create', 'transfers.approve', 'transfers.dispatch', 'transfers.receive');
    const canCreate = actor.permissions.includes('system.admin') || actor.permissions.includes('transfers.create');
    const [rows, warehouses, products, balances] = await Promise.all([
      query(`SELECT t.id,t.transfer_number AS "transferNumber",t.status,t.notes,t.requested_at AS "requestedAt",
        t.source_warehouse_id AS "sourceWarehouseId",t.destination_warehouse_id AS "destinationWarehouseId",
        sw.name AS "sourceWarehouse",dw.name AS "destinationWarehouse",sw.branch_id AS "sourceBranchId",dw.branch_id AS "destinationBranchId",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('productId',i.product_id,'productName',p.name,'sku',p.sku,'unitName',u.name,
          'quantity',i.requested_quantity,'dispatchedQuantity',i.dispatched_quantity,'receivedQuantity',i.received_quantity) ORDER BY p.name)
          FROM stock_transfer_items i JOIN products p ON p.id=i.product_id JOIN units u ON u.id=i.unit_id WHERE i.transfer_id=t.id),'[]') AS items
        FROM stock_transfers t JOIN warehouses sw ON sw.id=t.source_warehouse_id JOIN warehouses dw ON dw.id=t.destination_warehouse_id
        WHERE ($1::uuid IS NULL OR sw.branch_id=$1 OR dw.branch_id=$1) ORDER BY t.requested_at DESC LIMIT 200`, [actor.branchId]),
      // The destination directory contains no other branch's inventory or financial data.
      canCreate ? query(`SELECT w.id,w.name,w.branch_id AS "branchId",b.name AS "branchName",w.is_distribution_center AS "isDistributionCenter"
        FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE w.active AND b.active ORDER BY w.is_distribution_center DESC,b.name,w.name`) : Promise.resolve({rows:[]}),
      canCreate ? query(`SELECT p.id,p.name,p.sku,p.inventory_unit_id AS "unitId",u.name AS "unitName" FROM products p JOIN units u ON u.id=p.inventory_unit_id WHERE p.archived_at IS NULL AND p.track_inventory AND u.active ORDER BY p.name`) : Promise.resolve({rows:[]}),
      canCreate ? query(`SELECT ib.warehouse_id AS "warehouseId",ib.product_id AS "productId",ib.quantity-ib.reserved_quantity AS available
        FROM inventory_balances ib JOIN warehouses w ON w.id=ib.warehouse_id WHERE ($1::uuid IS NULL OR w.branch_id=$1) AND ib.location_id IS NULL AND ib.variant_id IS NULL`,[actor.branchId]) : Promise.resolve({rows:[]})
    ]);
    return NextResponse.json({ transfers: rows.rows, sources: warehouses.rows.filter(w=>!actor.branchId||w.branchId===actor.branchId), destinations: warehouses.rows, products:products.rows, balances:balances.rows, canCreate, actorBranchId:actor.branchId });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('transfers.create');
    assertSameOrigin(request);
    const body = inputRecord(await readJsonObject(request));
    const sourceWarehouseId = requiredUuid(body.sourceWarehouseId, 'Source warehouse');
    const destinationWarehouseId = requiredUuid(body.destinationWarehouseId, 'Destination warehouse');
    await assertWarehouseAccess(actor, sourceWarehouseId);
    const result = await createTransfer({ sourceWarehouseId, destinationWarehouseId,
      requestKey: body.requestKey === undefined ? undefined : requiredUuid(body.requestKey,'Request key'),
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 1000) : undefined,
      items: Array.isArray(body.items) ? body.items : [] }, actor.id);
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return jsonError(error); }
}
