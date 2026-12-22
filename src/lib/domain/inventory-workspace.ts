import { assertStockQuantityForUnit } from '@/lib/domain/units';
import { query,transaction } from '@/lib/server/db';
import { assertActorBranch,AuthorizationError,type Actor } from '@/lib/server/auth';
import { requiredString,requiredUuid } from '@/lib/server/http';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { idempotentOperation } from '@/lib/domain/requests';
import { lockDeviceInventory,postInventoryMovement } from '@/lib/domain/inventory';
import { inputRecord } from '@/lib/domain/online';
import type { Permission } from '@/lib/permissions';

function access(actor:Actor,permission:Permission){if(!actor.permissions.includes('system.admin')&&!actor.permissions.includes(permission))throw new AuthorizationError('لا تملك صلاحية هذه العملية في المخزون.');}
export async function inventoryWorkspace(actor:Actor,params:URLSearchParams){
  access(actor,'inventory.view');
  const warehouses=(await query(`SELECT w.id,w.name,w.code,w.branch_id,w.is_distribution_center FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE w.active AND b.active AND ($1::uuid IS NULL OR w.branch_id=$1) ORDER BY w.is_distribution_center DESC,(w.code='MAIN') DESC,w.name`,[actor.branchId])).rows;
  const warehouseId=params.get('warehouseId')||warehouses[0]?.id||null;
  if(warehouseId&&!warehouses.some(row=>row.id===warehouseId))throw new AuthorizationError('المخزن غير متاح لك.');
  const search=(params.get('q')||'').trim().slice(0,150),page=Math.max(1,Number(params.get('page'))||1);if(!Number.isInteger(page)||page>100000)throw new Error('VALIDATION:رقم الصفحة غير صحيح.');
  const low=params.get('low')==='true';
  const predicate="p.archived_at IS NULL AND p.track_inventory AND ($2='' OR p.name ILIKE '%'||$2||'%' OR p.sku ILIKE '%'||$2||'%' OR EXISTS(SELECT 1 FROM product_barcodes pb WHERE pb.product_id=p.id AND pb.code=$2)) AND (NOT $3::boolean OR (p.min_stock>0 AND COALESCE(b.quantity-b.reserved_quantity,0)<=p.min_stock))";
  const joins='FROM products p JOIN units u ON u.id=p.inventory_unit_id LEFT JOIN inventory_balances b ON b.product_id=p.id AND b.warehouse_id=$1 AND b.location_id IS NULL AND b.variant_id IS NULL';
  const [balances,count,movements,batches,summary]=await Promise.all([
    query(`SELECT p.id,p.sku,p.name,p.inventory_unit_id,p.track_batches,p.min_stock,p.reorder_level,p.device_details,
      (COALESCE(p.device_details->>'serial','')<>'' OR COALESCE(p.device_details->>'imei1','')<>'' OR COALESCE(p.device_details->>'imei2','')<>'') AS identified,
      EXISTS(SELECT 1 FROM inventory_movements received WHERE received.product_id=p.id AND received.base_quantity>0) AS received_before,
      u.name AS unit_name,COALESCE(b.quantity,0) AS quantity,COALESCE(b.reserved_quantity,0) AS reserved_quantity,COALESCE(b.quantity-b.reserved_quantity,0) AS available,COALESCE(b.average_cost,0) AS average_cost,b.updated_at ${joins} WHERE ${predicate} ORDER BY p.name,p.id LIMIT 50 OFFSET $4`,[warehouseId,search,low,(page-1)*50]),
    query(`SELECT count(*)::int AS total ${joins} WHERE ${predicate}`,[warehouseId,search,low]),
    query('SELECT m.id,m.movement_type,m.base_quantity,(CASE WHEN m.unit_factor>0 THEN m.unit_cost/m.unit_factor ELSE m.unit_cost END) AS unit_cost,m.notes,m.created_at,p.name AS product_name,p.sku,u.name AS unit_name,a.display_name AS actor_name FROM inventory_movements m JOIN products p ON p.id=m.product_id JOIN units u ON u.id=p.inventory_unit_id LEFT JOIN users a ON a.id=m.created_by WHERE m.warehouse_id=$1 ORDER BY m.created_at DESC LIMIT 75',[warehouseId]),
    query("SELECT b.id,b.product_id,b.lot_code,b.expires_on::text,b.quantity,p.name AS product_name,u.name AS unit_name,b.expires_on < (now() AT TIME ZONE 'Africa/Cairo')::date AS expired,b.expires_on BETWEEN (now() AT TIME ZONE 'Africa/Cairo')::date AND (now() AT TIME ZONE 'Africa/Cairo')::date+p.expiry_alert_days AS expiring FROM inventory_batches b JOIN products p ON p.id=b.product_id JOIN units u ON u.id=p.inventory_unit_id WHERE b.warehouse_id=$1 AND b.quantity>0 ORDER BY b.expires_on NULLS LAST,p.name LIMIT 500",[warehouseId]),
    query("SELECT COALESCE(SUM(b.quantity*b.average_cost),0) AS value,count(*) FILTER(WHERE p.min_stock>0 AND COALESCE(b.quantity-b.reserved_quantity,0)<=p.min_stock)::int AS low FROM products p LEFT JOIN inventory_balances b ON b.product_id=p.id AND b.warehouse_id=$1 AND b.location_id IS NULL AND b.variant_id IS NULL WHERE p.archived_at IS NULL AND p.track_inventory",[warehouseId]),
  ]);
  return{warehouseId,warehouses,balances:balances.rows,total:count.rows[0].total,page,pageSize:50,movements:movements.rows,batches:batches.rows,summary:summary.rows[0]};
}
export async function changeInventory(raw:unknown,actor:Actor){
  const body=inputRecord(raw),action=String(body.action);
  const permissions:Record<string,Permission>={COUNT:'inventory.count',RECEIPT:'inventory.receive',ISSUE:'inventory.issue',WASTE:'inventory.issue',ADJUSTMENT:'inventory.adjust',BATCH_EXPIRY:'inventory.adjust',THRESHOLDS:'products.edit'};
  if(!Object.hasOwn(permissions,action))throw new Error('VALIDATION:عملية مخزون غير معروفة.');access(actor,'inventory.view');access(actor,permissions[action]);
  const warehouseId=requiredUuid(body.warehouseId,'المخزن'),key=requiredUuid(body.requestKey,'مفتاح العملية');
  const notes=requiredString(body.notes,'سبب الحركة');if(notes.length>1000)throw new Error('VALIDATION:سبب الحركة طويل جدًا.');
  return transaction(client=>idempotentOperation(client,actor.id,key,'inventory-workspace',body,async()=>{
    const warehouse=(await client.query('SELECT branch_id FROM warehouses WHERE id=$1 AND active FOR KEY SHARE',[warehouseId])).rows[0];if(!warehouse)throw new Error('VALIDATION:المخزن غير موجود.');assertActorBranch(actor,warehouse.branch_id);
    const productId=requiredUuid(body.productId,'الصنف');
    const product=(await client.query('SELECT p.*,u.dimension,u.decimal_precision AS "decimalPrecision" FROM products p JOIN units u ON u.id=p.inventory_unit_id WHERE p.id=$1 AND p.archived_at IS NULL AND p.track_inventory FOR KEY SHARE OF p',[productId])).rows[0];if(!product)throw new Error('VALIDATION:اختر صنف مخزون نشطًا.');
    const quantity=(value:unknown,label:string)=>{const n=nonNegativeNumber(value,label);if(n>1e9||Math.abs(n-Number(n.toFixed(6)))>1e-10)throw new Error('VALIDATION:قيمة الكمية غير صحيحة.');return n;};
    if(action==='THRESHOLDS'){
      const min=quantity(body.minStock,'الحد الأدنى'),reorder=quantity(body.reorderLevel,'حد الطلب');
      await client.query('UPDATE products SET min_stock=$2,reorder_level=$3,updated_by=$4,updated_at=now() WHERE id=$1',[productId,min,reorder,actor.id]);
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) VALUES($1,'INVENTORY_THRESHOLDS_UPDATED','product',$2,$3,$4)",[actor.id,productId,JSON.stringify({minStock:product.min_stock,reorderLevel:product.reorder_level}),JSON.stringify({minStock:min,reorderLevel:reorder,notes})]);return{id:productId};
    }
    if(action==='BATCH_EXPIRY'){
      const id=requiredUuid(body.batchId,'التشغيلة'),date=body.expiresOn||null;
      if(date&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw new Error('VALIDATION:تاريخ الصلاحية غير صحيح.');
      const batch=(await client.query('SELECT expires_on::text FROM inventory_batches WHERE id=$1 AND product_id=$2 AND warehouse_id=$3 FOR UPDATE',[id,productId,warehouseId])).rows[0];if(!batch)throw new Error('VALIDATION:التشغيلة لا تخص هذا الصنف والمخزن.');
      if((body.expectedExpiry||null)!==batch.expires_on)throw new Error('VALIDATION:تغير تاريخ التشغيلة. حدّث الشاشة.');
      await client.query('UPDATE inventory_batches SET expires_on=$2 WHERE id=$1',[id,date]);
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) VALUES($1,'INVENTORY_BATCH_EXPIRY_UPDATED','inventory_batch',$2,$3,$4)",[actor.id,id,JSON.stringify({expiresOn:batch.expires_on}),JSON.stringify({expiresOn:date,notes})]);return{id};
    }
    await lockDeviceInventory(client,productId,product.device_details);
    await client.query('INSERT INTO inventory_balances(warehouse_id,product_id) VALUES($1,$2) ON CONFLICT(warehouse_id,location_id,product_id,variant_id) DO NOTHING',[warehouseId,productId]);
    const balance=(await client.query('SELECT * FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL FOR UPDATE',[warehouseId,productId])).rows[0];
    let qty=quantity(body.quantity,'الكمية'),direction:'IN'|'OUT'=['ISSUE','WASTE'].includes(action)?'OUT':'IN';let countId:string|undefined;
    assertStockQuantityForUnit(qty,product);
    if(['COUNT','ADJUSTMENT'].includes(action)){
      const expected=quantity(body.expectedQuantity,'الرصيد المتوقع');if(expected!==Number(balance.quantity))throw new Error('VALIDATION:تغير الرصيد؛ حدّث الشاشة قبل ترحيل التعديل.');
      if(action==='COUNT'){
        if(qty<Number(balance.reserved_quantity))throw new Error('VALIDATION:الرصيد المعدود أقل من الكمية المحجوزة.');
        const variance=Number((qty-expected).toFixed(6));
        countId=(await client.query('INSERT INTO stock_counts(warehouse_id,product_id,expected_quantity,counted_quantity,variance,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[warehouseId,productId,expected,qty,variance,notes,actor.id])).rows[0].id;
        direction=variance>=0?'IN':'OUT';qty=Math.abs(variance);
      }else{if(!['IN','OUT'].includes(body.direction))throw new Error('VALIDATION:حدد زيادة أم نقص.');direction=body.direction;}
    }
    if(qty===0&&action!=='COUNT')throw new Error('VALIDATION:أدخل كمية أكبر من صفر.');
    const unitCost=body.unitCost===undefined||body.unitCost===''?undefined:nonNegativeNumber(body.unitCost,'تكلفة الوحدة');
    if(unitCost!==undefined&&(unitCost!==Number(unitCost.toFixed(4))||unitCost>=1e14||qty*unitCost>=1e14))throw new Error('VALIDATION:قيمة تكلفة الوحدة تتجاوز أربع خانات عشرية أو الحد المسموح.');
    const result=qty>0?await postInventoryMovement(client,{warehouseId,productId,unitId:product.inventory_unit_id,quantity:qty,direction,movementType:action==='COUNT'?'CYCLE_COUNT':action as 'RECEIPT'|'ISSUE'|'WASTE'|'ADJUSTMENT',ledgerOffset:action==='RECEIPT'?'SYS-STOCK-VAR':undefined,unitCost,notes,actorId:actor.id,batchId:body.batchId?requiredUuid(body.batchId,'التشغيلة'):null,lotCode:typeof body.lotCode==='string'?body.lotCode.trim().slice(0,100):undefined,expiresOn:body.expiresOn||null,referenceType:countId?'stock_count':'manual_inventory',referenceId:countId}):{balance:Number(balance.quantity)};
    if(countId)await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'STOCK_COUNT_POSTED','stock_count',$2,$3)",[actor.id,countId,JSON.stringify({notes,balance:result.balance})]);
    return{id:countId,...result};
  }));
}
