import type { PoolClient } from 'pg';
import { deviceIdentifiers } from '@/lib/domain/device-details';
export type BatchAllocation={batchId:string;lotCode:string;expiresOn:string|null;quantity:number};

export async function enableBatchTracking(client:PoolClient,productId:string){
  const product=(await client.query('SELECT track_batches,track_inventory,device_details FROM products WHERE id=$1 AND archived_at IS NULL FOR UPDATE',[productId])).rows[0];
  if(!product||!product.track_inventory)throw new Error('VALIDATION:Choose an active stock product.');if(product.track_batches)return;
  if(deviceIdentifiers(product.device_details).length)throw new Error('VALIDATION:Identified devices use individual stock records, not lots.');
  if((await client.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM recipe_items ri JOIN recipes r ON r.id=ri.recipe_id WHERE ri.ingredient_product_id=$1 AND r.kind='BUNDLE')
    OR EXISTS(SELECT 1 FROM sale_items si WHERE si.bundle_snapshot AND si.recipe_snapshot @> jsonb_build_array(jsonb_build_object('productId',$1::text)))`,[productId])).rowCount)throw new Error('VALIDATION:Batch tracking cannot be enabled for an item used inside a bundle; bundle returns must restore the exact included quantities.');
  if((await client.query('SELECT 1 FROM inventory_balances WHERE product_id=$1 AND (location_id IS NOT NULL OR variant_id IS NOT NULL OR quantity<0) AND quantity<>0',[productId])).rowCount)throw new Error('VALIDATION:Batch tracking currently requires the default location and variant with nonnegative stock.');
  if((await client.query("SELECT 1 FROM stock_transfer_items i JOIN stock_transfers t ON t.id=i.transfer_id WHERE i.product_id=$1 AND t.status IN ('LOADED','IN_TRANSIT')",[productId])).rowCount)throw new Error('VALIDATION:Finish pending transfers before enabling batch tracking.');
  await client.query("INSERT INTO inventory_batches(warehouse_id,product_id,lot_code,quantity) SELECT warehouse_id,product_id,'OPENING',quantity FROM inventory_balances WHERE product_id=$1 AND quantity>0 AND location_id IS NULL AND variant_id IS NULL",[productId]);
  await client.query('UPDATE products SET track_batches=true WHERE id=$1',[productId]);
}
export async function allocateBatches(client:PoolClient,input:{warehouseId:string;productId:string;quantity:number;direction:'IN'|'OUT';movementType:string;batchId?:string|null;lotCode?:string;expiresOn?:string|null}):Promise<BatchAllocation[]>{
  if(input.direction==='IN'){
    let row;
    if(input.batchId)row=(await client.query('SELECT id,lot_code,expires_on::text FROM inventory_batches WHERE id=$1 AND warehouse_id=$2 AND product_id=$3 FOR UPDATE',[input.batchId,input.warehouseId,input.productId])).rows[0];
    else{
      if(!input.lotCode?.trim())throw new Error('VALIDATION:This product requires a batch/lot code when receiving stock.');
      if(input.expiresOn&&(!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn)||!Number.isFinite(Date.parse(input.expiresOn))||new Date(input.expiresOn).toISOString().slice(0,10)!==input.expiresOn))throw new Error('VALIDATION:Invalid batch expiry date.');
      const baseLot = input.lotCode.trim();
      await client.query('INSERT INTO inventory_batches(warehouse_id,product_id,lot_code,expires_on) VALUES($1,$2,$3,$4) ON CONFLICT(warehouse_id,product_id,lot_code) DO NOTHING',[input.warehouseId,input.productId,baseLot,input.expiresOn||null]);
      row=(await client.query('SELECT id,lot_code,expires_on::text FROM inventory_batches WHERE warehouse_id=$1 AND product_id=$2 AND lot_code=$3 FOR UPDATE',[input.warehouseId,input.productId,baseLot])).rows[0];
      if((row.expires_on||null)!==(input.expiresOn||null)){
        if(input.movementType==='TRANSFER_IN'){
          const disambiguatedLot=`${baseLot.slice(0,95)}#${input.expiresOn||'NOEXP'}`;
          await client.query('INSERT INTO inventory_batches(warehouse_id,product_id,lot_code,expires_on) VALUES($1,$2,$3,$4) ON CONFLICT(warehouse_id,product_id,lot_code) DO NOTHING',[input.warehouseId,input.productId,disambiguatedLot,input.expiresOn||null]);
          row=(await client.query('SELECT id,lot_code,expires_on::text FROM inventory_batches WHERE warehouse_id=$1 AND product_id=$2 AND lot_code=$3 FOR UPDATE',[input.warehouseId,input.productId,disambiguatedLot])).rows[0];
          if((row.expires_on||null)!==(input.expiresOn||null))throw new Error('VALIDATION:Existing lot expiry does not match. Use a different lot code.');
        }else{
          throw new Error('VALIDATION:Existing lot expiry does not match. Use a different lot code.');
        }
      }
    }
    if(!row)throw new Error('VALIDATION:Batch was not found for this product and warehouse.');
    await client.query('UPDATE inventory_batches SET quantity=quantity+$2 WHERE id=$1',[row.id,input.quantity]);return[{batchId:row.id,lotCode:row.lot_code,expiresOn:row.expires_on,quantity:input.quantity}];
  }
  const allowExpired=['WASTE','ISSUE','ADJUSTMENT','CYCLE_COUNT'].includes(input.movementType);
  const rows=(await client.query(`SELECT id,lot_code,expires_on::text,quantity FROM inventory_batches WHERE warehouse_id=$1 AND product_id=$2 AND quantity>0 AND ($3::uuid IS NULL OR id=$3)
    AND ($4::boolean OR expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Africa/Cairo')::date) ORDER BY expires_on NULLS LAST,created_at,id FOR UPDATE`,[input.warehouseId,input.productId,input.batchId||null,allowExpired])).rows;
  let remaining=input.quantity;const result:BatchAllocation[]=[];
  for(const row of rows){if(remaining<=0)break;const qty=Math.min(remaining,Number(row.quantity));await client.query('UPDATE inventory_batches SET quantity=quantity-$2 WHERE id=$1',[row.id,qty]);result.push({batchId:row.id,lotCode:row.lot_code,expiresOn:row.expires_on,quantity:qty});remaining=Number((remaining-qty).toFixed(6));}
  if(remaining>0.000001)throw new Error('VALIDATION:Insufficient eligible batch stock; expired lots cannot be sold or transferred.');return result;
}
