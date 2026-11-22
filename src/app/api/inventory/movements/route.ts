import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query, transaction } from '@/lib/server/db';
import { assertWarehouseAccess, requireAnyPermission, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, positiveNumber, requiredString } from '@/lib/server/http';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { boundedText, enumValue, optionalUuid } from '@/lib/domain/request-validation';
import { requiredUuid } from '@/lib/server/http';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('inventory.view');
    const productId = optionalUuid(new URL(request.url).searchParams.get('productId'), 'Product');
    const rows = await query(`SELECT m.id, m.movement_type AS "movementType", m.base_quantity AS "baseQuantity", m.created_at AS "createdAt", p.name AS "productName", w.name AS "warehouseName"
      FROM inventory_movements m JOIN products p ON p.id = m.product_id JOIN warehouses w ON w.id = m.warehouse_id
      WHERE ($1::uuid IS NULL OR m.product_id = $1) AND ($2::uuid IS NULL OR w.branch_id = $2) ORDER BY m.created_at DESC LIMIT 200`, [productId || null, actor.branchId]);
    return NextResponse.json({ movements: rows.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    await requireAnyPermission('inventory.receive','inventory.issue','inventory.count','inventory.adjust');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const movementType = enumValue(body.movementType, ['RECEIPT','ISSUE','WASTE','ADJUSTMENT','CYCLE_COUNT'], 'Inventory operation');
    const actor = await requirePermission(movementType === 'RECEIPT' ? 'inventory.receive' : ['ISSUE', 'WASTE'].includes(movementType) ? 'inventory.issue' : movementType === 'CYCLE_COUNT' ? 'inventory.count' : 'inventory.adjust');
    const direction = ['ISSUE', 'WASTE'].includes(movementType) ? 'OUT' : movementType === 'RECEIPT' ? 'IN' : body.direction;
    if (direction !== 'IN' && direction !== 'OUT') throw new Error('VALIDATION:Choose an inventory direction.');
    const warehouseId = requiredUuid(body.warehouseId, 'Warehouse');
    await assertWarehouseAccess(actor, warehouseId);
    const result = await transaction(client => postInventoryMovement(client, {
      warehouseId, productId: requiredUuid(body.productId, 'Product'), variantId: optionalUuid(body.variantId, 'Variant'),
      movementType, ledgerOffset: movementType === 'RECEIPT' ? 'SYS-STOCK-VAR' : undefined,
      lotCode:boundedText(body.lotCode,'Lot code',120),expiresOn:boundedText(body.expiresOn,'Expiry date',10)||null,batchId:optionalUuid(body.batchId,'Batch'),
      quantity: positiveNumber(body.quantity, 'Quantity'), unitId: requiredUuid(body.unitId, 'Unit'), direction,
      unitCost: body.unitCost===undefined||body.unitCost===''?undefined:nonNegativeNumber(body.unitCost,'Unit cost'), notes: typeof body.notes === 'string' ? body.notes.slice(0, 1000) : undefined, actorId: actor.id
    }));
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return jsonError(error); }
}
