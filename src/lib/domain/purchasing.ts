import type { PoolClient } from 'pg';
import { transaction } from '@/lib/server/db';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { idempotentOperation } from '@/lib/domain/requests';
import { assertQuantityForUnit, type UnitPrecision } from '@/lib/domain/units';
import { ValidationError } from '@/lib/server/errors';

export async function validatePurchaseLines(client: PoolClient, items: {unitId: string; quantity: number; unitCost: number}[]) {
  const units = await client.query<UnitPrecision & {id: string}>(
    'SELECT id,dimension,decimal_precision AS "decimalPrecision" FROM units WHERE id=ANY($1::uuid[]) AND active',
    [items.map(item => item.unitId)]
  );
  const byId = new Map(units.rows.map(unit => [unit.id, unit]));
  for (const item of items) {
    const unit = byId.get(item.unitId.toLowerCase());
    if (!unit) throw new ValidationError('Choose an active unit.');
    assertQuantityForUnit(item.quantity, unit, 'Purchase quantity');
    // Receipt value and inventory journals must use the same numeric(18,4) cost.
    if (!Number.isFinite(item.unitCost) || item.unitCost < 0 || item.unitCost !== Number(item.unitCost.toFixed(4))
        || item.unitCost >= 1e14 || item.quantity * item.unitCost >= 1e14) {
      throw new ValidationError('Use a non-negative cost with up to four decimal places and a line value below 100 trillion.');
    }
  }
}

export async function receiveGoods(input: {
  requestKey?:string;
  supplierId: string; warehouseId: string; purchaseOrderId?: string | null;
  items: Array<{ productId: string; variantId?: string | null; unitId: string; quantity: number; unitCost: number;lotCode?:string;expiresOn?:string|null }>;
}, actorId: string) {
  if (!input.items.length) throw new Error('VALIDATION:A receipt needs at least one item.');
  return transaction(client => idempotentOperation(client,actorId,input.requestKey,'goods_receipt',input,async()=>{
    await validatePurchaseLines(client, input.items);
    if (!(await client.query('SELECT 1 FROM suppliers WHERE id=$1 AND active=true', [input.supplierId])).rowCount) throw new Error('VALIDATION:Choose an active supplier.');
    if (input.purchaseOrderId) {
      const order = (await client.query('SELECT supplier_id, warehouse_id, status FROM purchase_orders WHERE id=$1 FOR UPDATE', [input.purchaseOrderId])).rows[0];
      if (!order || !['APPROVED', 'PARTIALLY_RECEIVED'].includes(order.status) || order.supplier_id !== input.supplierId || order.warehouse_id !== input.warehouseId) throw new Error('VALIDATION:Receipt must match an approved order, supplier, and warehouse.');
    }
    const receipt = await client.query<{ id: string; receipt_number: string }>(`
      INSERT INTO goods_receipts (receipt_number, purchase_order_id, supplier_id, warehouse_id, created_by)
      VALUES ('GRN-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(replace(gen_random_uuid()::text, '-', ''),1,8),$1,$2,$3,$4) RETURNING id, receipt_number`,
      [input.purchaseOrderId ?? null, input.supplierId, input.warehouseId, actorId]);
    for (const item of input.items) {
      if (input.purchaseOrderId) {
        const line = (await client.query(`SELECT id, ordered_quantity, received_quantity, unit_id FROM purchase_order_items WHERE purchase_order_id=$1 AND product_id=$2 AND variant_id IS NOT DISTINCT FROM $3 FOR UPDATE`, [input.purchaseOrderId, item.productId, item.variantId ?? null])).rows[0];
        if (!line || line.unit_id !== item.unitId || Number((Number(line.received_quantity) + item.quantity).toFixed(6)) > Number(Number(line.ordered_quantity).toFixed(6))) throw new Error('VALIDATION:Receipt exceeds the outstanding order quantity or uses a different unit.');
        await client.query('UPDATE purchase_order_items SET received_quantity=received_quantity+$2 WHERE id=$1', [line.id, item.quantity]);
      }
      const receiptItem=(await client.query(`INSERT INTO goods_receipt_items (goods_receipt_id, product_id, variant_id, unit_id, quantity, unit_cost)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [receipt.rows[0].id, item.productId, item.variantId ?? null, item.unitId, item.quantity, item.unitCost])).rows[0];
      const movement=await postInventoryMovement(client, { warehouseId: input.warehouseId, productId: item.productId, variantId: item.variantId,
        movementType: 'RECEIPT', quantity: item.quantity, unitId: item.unitId, direction: 'IN', unitCost: item.unitCost,
        referenceType: 'goods_receipt', referenceId: receipt.rows[0].id, actorId,lotCode:item.lotCode,expiresOn:item.expiresOn });
      if(movement.batches[0])await client.query('UPDATE goods_receipt_items SET batch_id=$2 WHERE id=$1',[receiptItem.id,movement.batches[0].batchId]);
    }
    if (input.purchaseOrderId) await client.query(`UPDATE purchase_orders SET status=CASE WHEN EXISTS (SELECT 1 FROM purchase_order_items WHERE purchase_order_id=$1 AND received_quantity<ordered_quantity) THEN 'PARTIALLY_RECEIVED' ELSE 'RECEIVED' END, updated_at=now() WHERE id=$1`, [input.purchaseOrderId]);
    await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id) VALUES ($1,'GOODS_RECEIPT_POSTED','goods_receipt',$2)`, [actorId, receipt.rows[0].id]);
    return receipt.rows[0];
  }));
}
