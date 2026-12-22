import type { PoolClient } from 'pg';
import { convertQuantity } from '@/lib/domain/units';
import { allocateBatches, type BatchAllocation } from '@/lib/domain/batches';
import { amount, postJournal } from '@/lib/domain/ledger';
import { deviceIdentifiers, type DeviceDetails } from '@/lib/domain/device-details';

export type InventoryMovementInput = {
  warehouseId: string;
  locationId?: string | null;
  productId: string;
  variantId?: string | null;
  movementType: 'OPENING' | 'RECEIPT' | 'ISSUE' | 'SALE_ISSUE' | 'SALE_RETURN' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'WASTE' | 'ADJUSTMENT' | 'CYCLE_COUNT';
  quantity: number;
  unitId: string;
  direction: 'IN' | 'OUT';
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  notes?: string;
  actorId: string;
  allowNegative?: boolean;
  batchId?: string | null;
  lotCode?: string;
  expiresOn?: string | null;
  ledgerOffset?: string;
};

// Always acquire this lock before balance rows when a caller needs to lock stock
// before posting, so manual adjustments, sales and fulfillment share one order.
export async function lockDeviceInventory(client: PoolClient, productId: string, details: Partial<DeviceDetails>) {
  if (deviceIdentifiers(details).length) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['device:' + productId]);
  }
}

export async function postInventoryMovement(client: PoolClient, input: InventoryMovementInput) {
  if (!['IN', 'OUT'].includes(input.direction)) throw new Error('VALIDATION:Invalid inventory direction.');
  if (input.unitCost !== undefined && (!Number.isFinite(input.unitCost) || input.unitCost < 0)) throw new Error('VALIDATION:Unit cost must be zero or greater.');
  const product = await client.query<{ inventory_unit_id: string; track_inventory: boolean;track_batches:boolean;device_details:DeviceDetails }>(
    'SELECT inventory_unit_id, track_inventory,track_batches,device_details FROM products WHERE id = $1 AND (archived_at IS NULL OR $2 IN (\'SALE_RETURN\',\'TRANSFER_IN\')) FOR KEY SHARE', [input.productId, input.movementType]
  );
  if (!product.rows[0]) throw new Error('VALIDATION:Product does not exist or is archived.');
  if (!product.rows[0].track_inventory) {
    if (['SALE_ISSUE', 'SALE_RETURN'].includes(input.movementType)) return { movementId: null, baseQuantity: 0, balance: 0, averageCost: 0,unitCost:0,value:0,batches:[] as BatchAllocation[] };
    throw new Error('VALIDATION:This product does not track stock.');
  }
  if (input.variantId && !(await client.query('SELECT 1 FROM product_variants WHERE id = $1 AND product_id = $2 AND active = true', [input.variantId, input.productId])).rowCount) throw new Error('VALIDATION:Variant does not belong to this product.');
  if (input.locationId && !(await client.query('SELECT 1 FROM warehouse_locations WHERE id = $1 AND warehouse_id = $2 AND active = true', [input.locationId, input.warehouseId])).rowCount) throw new Error('VALIDATION:Location does not belong to this warehouse.');
  const baseQuantity = await convertQuantity(client, input.quantity, input.unitId, product.rows[0].inventory_unit_id, input.productId);
  const signedQuantity = input.direction === 'IN' ? baseQuantity : -baseQuantity;
  const isIdentifiedDevice = deviceIdentifiers(product.rows[0].device_details).length > 0;
  if(isIdentifiedDevice){
    await lockDeviceInventory(client,input.productId,product.rows[0].device_details);
    if(baseQuantity!==1||input.variantId||input.locationId)throw new Error('VALIDATION:الجهاز المسجل برقم IMEI أو سيريال يمثل قطعة واحدة فقط، دون متغيرات أو مواقع فرعية. لإضافة عدة أجهزة سجّل كل جهاز برقم مختلف.');
    const total=Number((await client.query('SELECT COALESCE(sum(quantity),0) AS quantity FROM inventory_balances WHERE product_id=$1',[input.productId])).rows[0].quantity);
    if(total+signedQuantity<0||total+signedQuantity>1)throw new Error('VALIDATION:هذه الحركة ستجعل رصيد الجهاز المسجل أقل من صفر أو أكثر من قطعة واحدة. راجع الرصيد أو استخدم المرتجع أو التحويل المرتبط بالجهاز.');
    if(input.direction==='IN'&&!['SALE_RETURN','TRANSFER_IN'].includes(input.movementType)&&(await client.query('SELECT 1 FROM inventory_movements WHERE product_id=$1 AND base_quantity>0 LIMIT 1',[input.productId])).rowCount)throw new Error('VALIDATION:سبق استلام هذا الجهاز. لا يمكن إضافته مرة أخرى؛ استخدم المرتجع أو التحويل المرتبط به لإعادته للمخزون.');
  }
  const locationId = input.locationId ?? null;
  const variantId = input.variantId ?? null;
  if(product.rows[0].track_batches&&(variantId||locationId))throw new Error('VALIDATION:Batch tracked products require the default location and variant.');

  await client.query(`
    INSERT INTO inventory_balances (warehouse_id, location_id, product_id, variant_id)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (warehouse_id, location_id, product_id, variant_id) DO NOTHING`,
    [input.warehouseId, locationId, input.productId, variantId]
  );
  const balanceResult = await client.query<{ id: string; quantity: string; reserved_quantity: string; average_cost: string }>(`
    SELECT id, quantity, reserved_quantity, average_cost FROM inventory_balances
    WHERE warehouse_id = $1 AND location_id IS NOT DISTINCT FROM $2
      AND product_id = $3 AND variant_id IS NOT DISTINCT FROM $4
    FOR UPDATE`, [input.warehouseId, locationId, input.productId, variantId]);
  const balance = balanceResult.rows[0];
  if (!balance) throw new Error('Inventory balance lock could not be acquired.');
  const previousQuantity = Number(balance.quantity);
  const reservedQuantity = Number(balance.reserved_quantity);
  const nextQuantity = Number((previousQuantity + signedQuantity).toFixed(6));
  if (isIdentifiedDevice && (nextQuantity < 0 || nextQuantity > 1)) {
    throw new Error('VALIDATION:هذه الحركة ستجعل رصيد الجهاز المسجل في هذا المخزن أقل من صفر أو أكثر من قطعة واحدة.');
  }
  let allowNegative = isIdentifiedDevice ? false : (input.allowNegative ?? false);
  if (!isIdentifiedDevice && reservedQuantity <= 0 && signedQuantity < 0 && nextQuantity < 0 && input.allowNegative === undefined) {
    allowNegative = Boolean((await client.query<{ allow_negative_stock: boolean }>(
      "SELECT COALESCE((value->>'allowNegativeStock')::boolean,false) AS allow_negative_stock FROM settings WHERE key='application' AND branch_id IS NULL"
    )).rows[0]?.allow_negative_stock);
  }
  if (signedQuantity < 0 && nextQuantity < reservedQuantity && (!allowNegative || reservedQuantity > 0)) {
    throw new Error('VALIDATION:Insufficient available inventory.');
  }
  const previousCost = Number(balance.average_cost);
  const factor = baseQuantity / input.quantity;
  const incomingCost = input.direction==='OUT'||input.unitCost===undefined ? previousCost : input.unitCost/factor;
  const batches=product.rows[0].track_batches?await allocateBatches(client,{warehouseId:input.warehouseId,productId:input.productId,quantity:baseQuantity,direction:input.direction,movementType:input.movementType,batchId:input.batchId,lotCode:input.lotCode,expiresOn:input.expiresOn}):[];
  // When stock was negative (e.g. an emergency override or deficit correction), reset WAC to the incoming batch cost once back in positive territory.
  const nextCost = signedQuantity > 0 && nextQuantity > 0
    ? (previousQuantity <= 0 ? incomingCost : ((previousQuantity * previousCost) + (signedQuantity * incomingCost)) / nextQuantity)
    : previousCost;
  await client.query(`UPDATE inventory_balances SET quantity = $2, average_cost = $3, updated_at = now() WHERE id = $1`,
    [balance.id, nextQuantity, nextCost]);
  const movement = await client.query<{ id: string }>(`
    INSERT INTO inventory_movements (
      warehouse_id, location_id, product_id, variant_id, movement_type, quantity, unit_id,
      unit_factor, base_quantity, unit_cost, reference_type, reference_id, notes, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`, [
      input.warehouseId, locationId, input.productId, variantId, input.movementType, input.quantity,
      input.unitId, factor, signedQuantity, incomingCost * factor,
      input.referenceType ?? null, input.referenceId ?? null, input.notes ?? null, input.actorId
    ]);
  await client.query(`
    INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
    VALUES ($1, 'INVENTORY_MOVEMENT_POSTED', 'inventory_movement', $2, $3)`,
    [input.actorId, movement.rows[0].id, JSON.stringify({ movementType: input.movementType, signedQuantity, nextQuantity })]
  );
  for(const batch of batches)await client.query('INSERT INTO inventory_batch_movements(movement_id,batch_id,quantity) VALUES($1,$2,$3)',[movement.rows[0].id,batch.batchId,input.direction==='IN'?batch.quantity:-batch.quantity]);
  const branch=(await client.query('SELECT branch_id FROM warehouses WHERE id=$1',[input.warehouseId])).rows[0];
  const value=amount(baseQuantity*incomingCost);
  const counterpart=input.ledgerOffset||(input.movementType==='SALE_ISSUE'||input.movementType==='SALE_RETURN'?'SYS-COGS':input.movementType.startsWith('TRANSFER_')?'SYS-TRANSIT':input.movementType==='RECEIPT'?'SYS-GRNI':input.movementType==='OPENING'?'SYS-OPENING':'SYS-STOCK-VAR');
  await postJournal(client,{branchId:branch.branch_id,actorId:input.actorId,source:'inventory_movement',sourceId:movement.rows[0].id,memo:input.movementType,lines:input.direction==='IN'?[{code:'SYS-INVENTORY',debit:value},{code:counterpart,credit:value}]:[{code:counterpart,debit:value},{code:'SYS-INVENTORY',credit:value}]});
  return { movementId: movement.rows[0].id, baseQuantity: signedQuantity, balance: nextQuantity, averageCost: nextCost,unitCost:amount(incomingCost*factor),value,batches };
}
