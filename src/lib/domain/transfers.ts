import { transaction } from '@/lib/server/db';
import { lockDeviceInventory,postInventoryMovement } from '@/lib/domain/inventory';
import type { DeviceDetails } from '@/lib/domain/device-details';
import { assertQuantityForUnit, convertQuantity } from '@/lib/domain/units';
import { idempotentOperation } from '@/lib/domain/requests';
import { requiredUuid } from '@/lib/server/http';

type TransferLine = { productId: string; variantId?: string | null; unitId: string; quantity: number; unitCost?: number };
const transitions: Record<string, string[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['LOADED', 'CANCELLED'],
  LOADED: ['IN_TRANSIT'],
  IN_TRANSIT: ['RECEIVED'],
  REJECTED: [], RECEIVED: [], CANCELLED: []
};

export function canTransferTransition(currentStatus: string, nextStatus: string): boolean {
  return transitions[currentStatus]?.includes(nextStatus) ?? false;
}

export async function createTransfer(input: { sourceWarehouseId: string; destinationWarehouseId: string; notes?: string; items: TransferLine[]; requestKey?: string }, actorId: string) {
  if (input.sourceWarehouseId === input.destinationWarehouseId) throw new Error('VALIDATION:Source and destination warehouses must differ.');
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100 || input.items.some(item => !item || !Number.isFinite(item.quantity) || item.quantity <= 0)) {
    throw new Error('VALIDATION:A transfer needs 1–100 positive-quantity items.');
  }
  for (const item of input.items) {
    requiredUuid(item.productId, 'Product'); requiredUuid(item.unitId, 'Unit');
    if (item.variantId) requiredUuid(item.variantId, 'Variant');
  }
  if(new Set(input.items.map(item=>item.productId+':'+(item.variantId||''))).size!==input.items.length)throw new Error('VALIDATION:Combine duplicate transfer product lines before saving.');
  return transaction(async client => idempotentOperation(client, actorId, input.requestKey, 'transfer-create', input, async () => {
    const warehouses = await client.query(`SELECT w.id FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE w.id=ANY($1::uuid[]) AND w.active AND b.active FOR SHARE OF w,b`, [[input.sourceWarehouseId,input.destinationWarehouseId]]);
    if (warehouses.rowCount !== 2) throw new Error('VALIDATION:Source and destination must be active warehouses in active branches.');
    for (const item of input.items) {
      const product = (await client.query('SELECT inventory_unit_id FROM products WHERE id=$1 AND archived_at IS NULL AND track_inventory FOR SHARE', [item.productId])).rows[0];
      if (!product) throw new Error('VALIDATION:Choose an active stock product.');
      const unitRow = (await client.query<{ dimension: string; decimal_precision: number }>('SELECT dimension, decimal_precision FROM units WHERE id=$1 AND active', [item.unitId])).rows[0];
      if (!unitRow) throw new Error('VALIDATION:Choose an active unit.');
      assertQuantityForUnit(item.quantity, { dimension: unitRow.dimension, decimalPrecision: Number(unitRow.decimal_precision) }, 'Transfer quantity');
      if (item.variantId && !(await client.query('SELECT 1 FROM product_variants WHERE id=$1 AND product_id=$2 AND active', [item.variantId,item.productId])).rowCount) throw new Error('VALIDATION:Invalid product variant.');
      await convertQuantity(client, item.quantity, item.unitId, product.inventory_unit_id, item.productId);
    }
    const transfer = await client.query<{ id: string; transfer_number: string }>(`
      INSERT INTO stock_transfers (transfer_number, source_warehouse_id, destination_warehouse_id, status, notes, requested_by)
      VALUES ('TRF-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS') || '-' || substr(replace(gen_random_uuid()::text, '-', ''),1,8), $1,$2,'DRAFT',$3,$4)
      RETURNING id, transfer_number`, [input.sourceWarehouseId, input.destinationWarehouseId, input.notes ?? null, actorId]);
    for (const item of input.items) {
      await client.query(`INSERT INTO stock_transfer_items (transfer_id, product_id, variant_id, unit_id, requested_quantity, unit_cost)
        VALUES ($1,$2,$3,$4,$5,$6)`, [transfer.rows[0].id, item.productId, item.variantId ?? null, item.unitId, item.quantity, 0]);
    }
    await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
      VALUES ($1,'TRANSFER_CREATED','stock_transfer',$2,$3)`, [actorId, transfer.rows[0].id, JSON.stringify({ transferNumber: transfer.rows[0].transfer_number })]);
    return transfer.rows[0];
  }));
}

export async function transitionTransfer(transferId: string, nextStatus: string, actorId: string, requestKey?: string) {
  return transaction(async client => idempotentOperation(client, actorId, requestKey, 'transfer-status', {transferId,nextStatus}, async () => {
    const result = await client.query<{ id: string; status: string; source_warehouse_id: string; destination_warehouse_id: string }>(
      'SELECT id, status, source_warehouse_id, destination_warehouse_id FROM stock_transfers WHERE id = $1 FOR UPDATE', [transferId]
    );
    const transfer = result.rows[0];
    if (!transfer) throw new Error('VALIDATION:Transfer was not found.');
    if (!canTransferTransition(transfer.status, nextStatus)) throw new Error(`VALIDATION:${transfer.status} cannot transition to ${nextStatus}.`);
    const lines = await client.query<{ id: string; product_id: string; variant_id: string | null; unit_id: string; requested_quantity: string; dispatched_quantity: string; unit_cost: string }>(
      'SELECT id, product_id, variant_id, unit_id, requested_quantity, dispatched_quantity, unit_cost FROM stock_transfer_items WHERE transfer_id = $1 ORDER BY product_id, variant_id NULLS FIRST FOR UPDATE', [transferId]
    );
    if (nextStatus === 'IN_TRANSIT') {
      for (const line of lines.rows) {
        const quantity = Number(line.requested_quantity);
        const unit = (await client.query<{ inventory_unit_id: string;device_details:DeviceDetails }>('SELECT inventory_unit_id,device_details FROM products WHERE id=$1', [line.product_id])).rows[0];
        if (!unit) throw new Error('VALIDATION:Transfer product was not found.');
        const factor = await convertQuantity(client, 1, line.unit_id, unit.inventory_unit_id, line.product_id);
        await lockDeviceInventory(client,line.product_id,unit.device_details);
        const balance = (await client.query<{ average_cost: string }>('SELECT average_cost FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND variant_id IS NOT DISTINCT FROM $3 AND location_id IS NULL FOR UPDATE', [transfer.source_warehouse_id, line.product_id, line.variant_id])).rows[0];
        const unitCost = Number(balance?.average_cost || 0) * factor;
        await postInventoryMovement(client, {
          warehouseId: transfer.source_warehouse_id, productId: line.product_id, variantId: line.variant_id,
          movementType: 'TRANSFER_OUT', quantity, unitId: line.unit_id, direction: 'OUT', unitCost,
          referenceType: 'stock_transfer', referenceId: transfer.id, actorId
        });
        await client.query('UPDATE stock_transfer_items SET dispatched_quantity = $2, unit_cost=$3 WHERE id=$1', [line.id, quantity, unitCost]);
      }
    }
    if (nextStatus === 'RECEIVED') {
      for (const line of lines.rows) {
        const quantity = Number(line.dispatched_quantity);
        if (quantity <= 0) throw new Error('VALIDATION:An in-transit transfer must have dispatched quantities.');
        // Receive the base quantity/cost actually dispatched, even if a unit conversion changed in transit.
        const sent=(await client.query(`SELECT -m.base_quantity AS quantity,m.unit_cost/m.unit_factor AS cost,p.inventory_unit_id FROM inventory_movements m JOIN products p ON p.id=m.product_id WHERE m.reference_type='stock_transfer' AND m.reference_id=$1 AND m.product_id=$2 AND m.variant_id IS NOT DISTINCT FROM $3 AND m.movement_type='TRANSFER_OUT'`,[transfer.id,line.product_id,line.variant_id])).rows;
        if(sent.length!==1)throw new Error('VALIDATION:Dispatch movement is missing or ambiguous.');
        const allocations=(await client.query(`SELECT b.lot_code,b.expires_on::text,-bm.quantity AS quantity FROM inventory_batch_movements bm JOIN inventory_movements m ON m.id=bm.movement_id JOIN inventory_batches b ON b.id=bm.batch_id WHERE m.reference_type='stock_transfer' AND m.reference_id=$1 AND m.product_id=$2 AND m.variant_id IS NOT DISTINCT FROM $3 AND m.movement_type='TRANSFER_OUT'`,[transfer.id,line.product_id,line.variant_id])).rows;
        const incoming=allocations.length?allocations.map(row=>({quantity:Number(row.quantity),lotCode:row.lot_code as string,expiresOn:row.expires_on as string|null})):[{quantity:Number(sent[0].quantity),lotCode:undefined,expiresOn:undefined}];
        for(const allocation of incoming)await postInventoryMovement(client, {
          warehouseId: transfer.destination_warehouse_id, productId: line.product_id, variantId: line.variant_id,
          movementType: 'TRANSFER_IN', quantity:allocation.quantity, unitId: sent[0].inventory_unit_id, direction: 'IN', unitCost: Number(sent[0].cost),lotCode:allocation.lotCode,expiresOn:allocation.expiresOn,
          referenceType: 'stock_transfer', referenceId: transfer.id, actorId
        });
        await client.query('UPDATE stock_transfer_items SET received_quantity = $2 WHERE id=$1', [line.id, quantity]);
      }
    }
    await client.query(`UPDATE stock_transfers SET status = $2, updated_at = now(),
      approved_by = CASE WHEN $2 = 'APPROVED' THEN $3 ELSE approved_by END,
      approved_at = CASE WHEN $2 = 'APPROVED' THEN now() ELSE approved_at END,
      dispatched_at = CASE WHEN $2 = 'IN_TRANSIT' THEN now() ELSE dispatched_at END,
      received_by = CASE WHEN $2 = 'RECEIVED' THEN $3 ELSE received_by END,
      received_at = CASE WHEN $2 = 'RECEIVED' THEN now() ELSE received_at END
      WHERE id = $1`, [transfer.id, nextStatus, actorId]);
    await client.query(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
      VALUES ($1,'TRANSFER_STATUS_CHANGED','stock_transfer',$2,$3,$4)`, [actorId, transfer.id, JSON.stringify({ status: transfer.status }), JSON.stringify({ status: nextStatus })]);
    return { id: transfer.id, previousStatus: transfer.status, status: nextStatus };
  }));
}
