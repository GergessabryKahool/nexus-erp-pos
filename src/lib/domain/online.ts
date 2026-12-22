import type { PoolClient } from 'pg';
import { query, transaction } from '@/lib/server/db';
import { assertActorBranch, AuthorizationError, type Actor } from '@/lib/server/auth';
import { requiredString, requiredUuid } from '@/lib/server/http';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { idempotentOperation } from '@/lib/domain/requests';
import { calculatePrice } from '@/lib/domain/pricing';
import { assertQuantityForUnit, convertQuantity } from '@/lib/domain/units';
import { lockDeviceInventory,postInventoryMovement } from '@/lib/domain/inventory';
import { completeSale, type SaleInput } from '@/lib/domain/sales';
import { postSaleReturn } from '@/lib/domain/sale-returns';
import { amount, moveDrawer, postJournal } from '@/lib/domain/ledger';
import { onlineStatusLabels } from '@/lib/online-config';
import type { Permission } from '@/lib/permissions';
import { reconcileOrderTracking, notifyOrderStatus } from '@/lib/server/public-customer-experience';
import { deviceIdentifiers } from '@/lib/domain/device-details';
import { verifyOrderDevices,orderCommercialSnapshot,issueWarranty } from '@/lib/domain/operations-rules';

type Row = Record<string, any>;
export function onlineAccess(actor: Actor, permission: Permission = 'online.view') {
  if (!actor.permissions.includes('system.admin') && (!actor.permissions.includes('online.view') || !actor.permissions.includes(permission))) throw new AuthorizationError('لا تملك صلاحية هذه العملية في قسم الأونلاين.');
}
export function inputRecord(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION:بيانات العملية غير صحيحة.');
  return value as Row;
}
function text(value: unknown, label: string, max = 200, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return '';
  const result = requiredString(value, label);
  if (result.length > max) throw new Error(`VALIDATION:${label}: تجاوز الحد الأقصى ${max}.`);
  return result;
}
function number(value: unknown, label: string, positive = false) {
  const result = nonNegativeNumber(value, label);
  if (result > 1e9 || (positive && result <= 0) || Math.abs(result - Number(result.toFixed(6))) > 1e-10) throw new Error(`VALIDATION:${label}: قيمة غير صحيحة أو دقة تتجاوز 6 خانات.`);
  return result;
}
async function warehouse(client: PoolClient, id: string, actor: Actor) {
  const row = (await client.query('SELECT id,branch_id FROM warehouses WHERE id=$1 AND active FOR KEY SHARE', [id])).rows[0];
  if (!row) throw new Error('VALIDATION:اختر مخزنًا نشطًا.');
  assertActorBranch(actor, row.branch_id); return row;
}
async function event(client: PoolClient, order: Row, action: string, status: string, actor: Actor, notes = '') {
  await client.query('INSERT INTO online_order_events(order_id,action,from_status,to_status,notes,created_by) VALUES($1,$2,$3,$4,$5,$6)', [order.id,action,order.status||null,status,notes,actor.id]);
  await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,$2,'online_order',$3,$4)", [actor.id,'ONLINE_'+action.toUpperCase(),order.id,JSON.stringify({from:order.status||null,to:status,notes})]);
}
async function lines(client: PoolClient, orderId: string) {
  return (await client.query('SELECT i.*,p.inventory_unit_id,p.track_batches,p.device_details FROM online_order_items i JOIN products p ON p.id=i.product_id WHERE order_id=$1 ORDER BY product_id', [orderId])).rows;
}
async function stockLock(client: PoolClient, order: Row, line: Row) {
  await lockDeviceInventory(client,line.product_id,line.device_details);
  await client.query('INSERT INTO inventory_balances(warehouse_id,product_id) VALUES($1,$2) ON CONFLICT(warehouse_id,location_id,product_id,variant_id) DO NOTHING', [order.warehouse_id,line.product_id]);
  return (await client.query('SELECT * FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL FOR UPDATE', [order.warehouse_id,line.product_id])).rows[0];
}
async function reserve(client: PoolClient, order: Row, items: Row[], direction: 1 | -1) {
  for (const item of items) {
    const balance = await stockLock(client,order,item);
    const quantity = Number(item.base_quantity);
    if (direction===1) {
      const current = await convertQuantity(client,Number(item.quantity),item.unit_id,item.inventory_unit_id,item.product_id);
      if (Math.abs(current-quantity)>0.000001) throw new Error('VALIDATION:تغير معامل وحدة المنتج. عدل الطلب قبل تأكيده.');
      if (Number((Number(balance.quantity)-Number(balance.reserved_quantity)).toFixed(6))<quantity) throw new Error(`VALIDATION:المخزون المتاح لا يكفي للصنف ${item.product_name}.`);
      if (item.track_batches) {
        const eligible = Number((await client.query("SELECT COALESCE(SUM(quantity),0) AS quantity FROM inventory_batches WHERE warehouse_id=$1 AND product_id=$2 AND (expires_on IS NULL OR expires_on >= (now() AT TIME ZONE 'Africa/Cairo')::date)", [order.warehouse_id,item.product_id])).rows[0].quantity);
        if (Number((eligible-Number(balance.reserved_quantity)).toFixed(6))<quantity) throw new Error(`VALIDATION:التشغيلات الصالحة لا تكفي للصنف ${item.product_name}.`);
      }
    } else if (Number(balance.reserved_quantity)<quantity) throw new Error('VALIDATION:رصيد الحجز غير متسق؛ راجع المخزن.');
    await client.query('UPDATE inventory_balances SET reserved_quantity=reserved_quantity+$2,updated_at=now() WHERE id=$1', [balance.id,direction*quantity]);
  }
}
async function issueStock(client: PoolClient, order: Row, items: Row[], actor: Actor, transit: boolean) {
  await reserve(client,order,items,-1);
  let value=0;
  for (const item of items) {
    const current = await convertQuantity(client,Number(item.quantity),item.unit_id,item.inventory_unit_id,item.product_id);
    if (Math.abs(current-Number(item.base_quantity))>0.000001) throw new Error('VALIDATION:تغير معامل وحدة المنتج؛ لا يمكن صرف الطلب.');
    const movement = await postInventoryMovement(client,{warehouseId:order.warehouse_id,productId:item.product_id,unitId:item.unit_id,quantity:Number(item.quantity),direction:'OUT',movementType:'SALE_ISSUE',referenceType:'online_order_item',referenceId:item.id,actorId:actor.id,ledgerOffset:transit?'SYS-ONLINE-STOCK':'SYS-COGS'});
    await client.query('UPDATE online_order_items SET unit_cost=$2 WHERE id=$1',[item.id,movement.unitCost]); item.unit_cost=movement.unitCost;
    value=amount(value+movement.value);
  }
  await client.query('UPDATE online_orders SET stock_value=$2 WHERE id=$1',[order.id,value]); order.stock_value=value;
}

export async function saveOnlineOrder(raw: unknown, actor: Actor, editingId?: string, importing=false, salesPortal=false) {
  if(salesPortal){if(editingId||importing||(!actor.permissions.includes('system.admin')&&(!actor.permissions.includes('salesportal.access')||!actor.branchId)))throw new AuthorizationError('Sales portal permission and a branch are required.');}
  else onlineAccess(actor,importing?'online.import':'online.create');
  const body=inputRecord(raw); const key=requiredUuid(body.requestKey,'مفتاح العملية');
  return transaction(client=>idempotentOperation(client,actor.id,key,'online-order-save',{...body,editingId},async()=>{
    const old=editingId?(await client.query('SELECT * FROM online_orders WHERE id=$1 FOR UPDATE',[requiredUuid(editingId,'الطلب')])).rows[0]:null;
    if (editingId) {
      if (!old) throw new Error('VALIDATION:الطلب غير موجود.'); assertActorBranch(actor,old.branch_id);
      if(old.status!=='DRAFT'||Number(body.version)!==old.version)throw new Error('VALIDATION:الطلب تغير أو تم تأكيده. حدّث الصفحة؛ تعديل البنود متاح للطلبات الجديدة فقط.');
      const activeWallet = await client.query("SELECT 1 FROM wallet_transfers WHERE online_order_id=$1 AND status IN ('PENDING','CONFIRMED') LIMIT 1 FOR SHARE", [old.id]);
      if (activeWallet.rowCount) throw new Error('VALIDATION:لا يمكن تعديل طلب مرتبط بتحويل محفظة معلق أو مؤكد.');
    }
    const warehouseId=requiredUuid(body.warehouseId,'المخزن'); const store=await warehouse(client,warehouseId,actor);
    const customerName=text(body.customerName,'اسم العميل',200),customerPhone=text(body.customerPhone,'الهاتف',25);
    if(!/^[+\d()\s-]{6,25}$/.test(customerPhone))throw new Error('VALIDATION:أدخل رقم هاتف صحيحًا.');
    const mode=body.deliveryMode;
    if(!['DELIVERY','PICKUP'].includes(mode))throw new Error('VALIDATION:اختر طريقة استلام الطلب.');
    if(old?.sales_portal && mode==='PICKUP')throw new Error('VALIDATION:لا يمكن تحويل طلب بوابة السيلز إلى استلام من الفرع.');
    const address=text(body.address,'عنوان التوصيل',1000,mode==='PICKUP');
    const platform=text(body.platform||'MANUAL','المنصة',80); const external=text(body.externalReference,'مرجع الطلب',120,true)||null;
    const notes=text(body.notes,'الملاحظات',1000,true); const shipping=amount(number(body.shippingTotal??0,'رسوم التوصيل'));
    if(mode==='PICKUP'&&shipping!==0)throw new Error('VALIDATION:طلب الاستلام من الفرع لا يتضمن رسوم توصيل.');
    const exchange=body.exchangeForId?requiredUuid(body.exchangeForId,'الطلب الأصلي'):null;
    if(exchange){onlineAccess(actor,'online.return');const origin=(await client.query("SELECT branch_id,status FROM online_orders WHERE id=$1 AND sale_id IS NOT NULL",[exchange])).rows[0];if(!origin||!['DELIVERED','RETURN_PENDING','RETURNED'].includes(origin.status))throw new Error('VALIDATION:الاستبدال يحتاج طلبًا سبق تسليمه.');assertActorBranch(actor,origin.branch_id);if(origin.branch_id!==store.branch_id)throw new Error('VALIDATION:الاستبدال يجب أن يكون في نفس الفرع.');}
    if(!Array.isArray(body.items)||body.items.length<1||body.items.length>100)throw new Error('VALIDATION:أدخل من 1 إلى 100 صنف.');
    const items=[]; const seen=new Set<string>();let subtotal=0,taxTotal=0;
    for(const rawItem of body.items){
      const item=inputRecord(rawItem),productId=requiredUuid(item.productId,'المنتج');
      if(seen.has(productId))throw new Error('VALIDATION:الصنف مكرر؛ اجمع الكمية في سطر واحد.');seen.add(productId);
      const product=(await client.query('SELECT p.*,u.name AS unit_name,u.dimension AS unit_dimension,u.decimal_precision AS unit_decimal_precision FROM products p JOIN units u ON u.id=p.sales_unit_id WHERE p.id=$1 AND p.archived_at IS NULL AND p.track_inventory FOR KEY SHARE OF p',[productId])).rows[0];
      if(!product)throw new Error('VALIDATION:اختر صنف مخزون نشطًا.');
      if((await client.query('SELECT 1 FROM recipes WHERE product_id=$1 AND active',[productId])).rowCount)throw new Error('VALIDATION:الطلبات هنا للأصناف المخزنية المباشرة؛ استخدم نظام المطعم لمنتجات الوصفات.');
      const quantity=number(item.quantity,'الكمية',true);
      assertQuantityForUnit(quantity,{dimension:product.unit_dimension,decimalPrecision:Number(product.unit_decimal_precision)},'Order quantity');
      const quote=await calculatePrice(client,productId,product.sales_unit_id,store.branch_id);
      const gross=amount(quantity*quote.unitPrice),tax=amount(gross*quote.taxRate/100);
      const baseQuantity=Number((await convertQuantity(client,quantity,product.sales_unit_id,product.inventory_unit_id,productId)).toFixed(6));
      if(baseQuantity<=0)throw new Error('VALIDATION:الكمية أصغر من دقة وحدة المخزون.');
      if(deviceIdentifiers(product.device_details).length&&baseQuantity!==1)throw new Error('VALIDATION:اطلب قطعة واحدة لكل جهاز له سيريال أو IMEI.');
      items.push({product,quantity,quote,baseQuantity,total:amount(gross+tax)});subtotal=amount(subtotal+gross);taxTotal=amount(taxTotal+tax);
    }
    const total=amount(subtotal+taxTotal+shipping);
    if(salesPortal&&(!Number.isFinite(Number(body.expectedTotal))||Math.abs(Number(body.expectedTotal)-total)>0.01))throw new Error('VALIDATION:تغير السعر. حدّث المنتجات وراجع الإجمالي ثم أعد الحفظ.');
    if(total<=0)throw new Error('VALIDATION:إجمالي الطلب يجب أن يكون أكبر من صفر.');
    let order:Row;
    const notificationsOptIn=body.notificationsOptIn===true;
    const values=[store.branch_id,warehouseId,platform,external,customerName,customerPhone,address,mode,shipping,subtotal,taxTotal,total,notes,exchange];
    if(old){order=(await client.query('UPDATE online_orders SET branch_id=$1,warehouse_id=$2,platform=$3,external_reference=$4,customer_name=$5,customer_phone=$6,address=$7,delivery_mode=$8,shipping_total=$9,subtotal=$10,tax_total=$11,total=$12,notes=$13,exchange_for_id=$14,notifications_opt_in=$15,version=version+1,updated_at=now() WHERE id=$16 RETURNING *',[...values,notificationsOptIn,old.id])).rows[0];await client.query('DELETE FROM online_order_items WHERE order_id=$1',[order.id]);}
    else order=(await client.query('INSERT INTO online_orders(branch_id,warehouse_id,platform,external_reference,customer_name,customer_phone,address,delivery_mode,shipping_total,subtotal,tax_total,total,notes,exchange_for_id,notifications_opt_in,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *',[...values,notificationsOptIn,actor.id])).rows[0];
    for(const {product,quantity,quote,baseQuantity,total:lineTotal} of items)await client.query('INSERT INTO online_order_items(order_id,product_id,unit_id,product_name,sku,unit_name,quantity,base_quantity,unit_price,unit_cost,tax_rate,line_total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[order.id,product.id,product.sales_unit_id,product.name,product.sku,product.unit_name,quantity,baseQuantity,quote.unitPrice,quote.unitCost,quote.taxRate,lineTotal]);
    for(const item of items)await client.query('UPDATE online_order_items SET device_identity=$3 WHERE order_id=$1 AND product_id=$2',[order.id,item.product.id,JSON.stringify(item.product.device_details)]);
    if(salesPortal)await client.query('UPDATE online_orders SET sales_portal=true,delivery_details=$2 WHERE id=$1',[order.id,JSON.stringify(body.deliveryDetails)]);
    if(salesPortal||old?.sales_portal){
      if(old&&old.branch_id!==store.branch_id)throw new Error('VALIDATION:لا يمكن تغيير فرع طلب السيلز بعد تسجيله.');
      await orderCommercialSnapshot(client,order,old?.created_by||actor.id,salesPortal?body.deliveryDetails:old.delivery_details,body.shippingReason??old?.shipping_review?.reason,old?.shipping_review);
    }
    await event(client,old||{id:order.id},old?'edit':'create','DRAFT',actor);
    const trackingLink=await reconcileOrderTracking(client,order.id,order.order_number,customerPhone,notificationsOptIn,
      old?{phone:old.customer_phone,notificationsOptIn:Boolean(old.notifications_opt_in)}:undefined);
    return {id:order.id,orderNumber:order.order_number,total,version:order.version,trackingLink};
  }));
}

const actionPermissions:Record<string,Permission>={confirm:'online.prepare',prepare:'online.prepare',assign:'online.dispatch',unassign:'online.dispatch',dispatch:'online.dispatch',deliver:'online.deliver',cancel:'online.create','request-return':'online.return','receive-return':'online.return'};
export async function onlineOrderAction(orderId:string,raw:unknown,actor:Actor){
  const body=inputRecord(raw),action=String(body.action);if(!Object.hasOwn(actionPermissions,action))throw new Error('VALIDATION:عملية طلب غير معروفة.');onlineAccess(actor,actionPermissions[action]);
  const key=requiredUuid(body.requestKey,'مفتاح العملية');
  return transaction(client=>idempotentOperation(client,actor.id,key,'online-order-action',{...body,orderId},async()=>{
    const order=(await client.query('SELECT * FROM online_orders WHERE id=$1 FOR UPDATE',[requiredUuid(orderId,'الطلب')])).rows[0];
    if(!order)throw new Error('VALIDATION:الطلب غير موجود.');assertActorBranch(actor,order.branch_id);
    if(Number(body.version)!==order.version)throw new Error('VALIDATION:تغير الطلب منذ فتحه. حدّث الصفحة قبل المتابعة.');
    const items=await lines(client,order.id);const notes=text(body.notes,'سبب العملية',1000,true);
    const requireStatus=(...states:string[])=>{if(!states.includes(order.status))throw new Error('VALIDATION:لا يمكن تنفيذ العملية في الحالة الحالية.');};
    let next=order.status; let result:Row={};
    if(action==='confirm'){requireStatus('DRAFT');if(order.shipping_review?.exception&&!order.shipping_review.approvedBy)throw new Error('VALIDATION:سعر الشحن الاستثنائي ينتظر موافقة مسؤول الشحن.');await reserve(client,order,items,1);next='CONFIRMED';}
    if(action==='prepare'){requireStatus('CONFIRMED');await verifyOrderDevices(client,order.id,items,'prepare',body.deviceScans,actor.id);next='PREPARED';}
    if(action==='assign'){
      requireStatus('PREPARED');if(order.delivery_mode!=='DELIVERY')throw new Error('VALIDATION:طلب الاستلام من الفرع لا يحتاج مندوبًا.');
      const courier=(await client.query('SELECT id FROM online_couriers WHERE id=$1 AND branch_id=$2 AND active FOR UPDATE',[requiredUuid(body.courierId,'المندوب'),order.branch_id])).rows[0];
      if(!courier)throw new Error('VALIDATION:اختر مندوبًا نشطًا في نفس الفرع.');
      await client.query('UPDATE online_orders SET courier_id=$2 WHERE id=$1',[order.id,courier.id]);next='ASSIGNED';
    }
    if(action==='unassign'){requireStatus('ASSIGNED');await client.query('UPDATE online_orders SET courier_id=NULL WHERE id=$1',[order.id]);next='PREPARED';}
    if(action==='dispatch'){
      requireStatus('ASSIGNED');await warehouse(client,order.warehouse_id,actor);
      if(!(await client.query('SELECT id FROM online_couriers WHERE id=$1 AND active FOR UPDATE',[order.courier_id])).rowCount)throw new Error('VALIDATION:المندوب غير نشط.');
      await issueStock(client,order,items,actor,true);next='OUT_FOR_DELIVERY';
    }
    if(action==='cancel'){
      requireStatus('DRAFT','CONFIRMED','PREPARED','ASSIGNED');if(!notes)throw new Error('VALIDATION:أدخل سبب الإلغاء.');
      if(order.status!=='DRAFT')await reserve(client,order,items,-1);next='CANCELLED';
    }
    if(action==='request-return'){
      requireStatus('OUT_FOR_DELIVERY','DELIVERED');if(!notes)throw new Error('VALIDATION:أدخل سبب المرتجع.');next='RETURN_PENDING';
    }
    if(action==='deliver'){
      const pickup=order.delivery_mode==='PICKUP';requireStatus(pickup?'PREPARED':'OUT_FOR_DELIVERY');
      const requestedMethod=pickup?String(body.paymentMethod||'CASH'):'COURIER';
      if(pickup&&!['CASH','CARD','BANK','WALLET'].includes(requestedMethod))throw new Error('VALIDATION:طريقة تحصيل غير صحيحة.');
      const linkedTransfer=(await client.query<{id:string;status:string;amount:string}>("SELECT id,status,amount FROM wallet_transfers WHERE online_order_id=$1 AND status IN ('PENDING','CONFIRMED') ORDER BY created_at DESC LIMIT 1 FOR SHARE",[order.id])).rows[0];
      if(linkedTransfer&&linkedTransfer.status!=='CONFIRMED')throw new Error('VALIDATION:لا يمكن تسليم طلب أونلاين لم يُؤكَّد تحويل المحفظة المرتبط به بعد.');
      if(linkedTransfer&&amount(Number(linkedTransfer.amount))!==amount(Number(order.total)))throw new Error('VALIDATION:قيمة تحويل المحفظة لا تطابق إجمالي الطلب.');
      if(pickup&&requestedMethod==='WALLET'&&!linkedTransfer)throw new Error('VALIDATION:سجّل وأكّد تحويل المحفظة أولاً قبل تسليم الطلب بالمحفظة.');
      const method = linkedTransfer?.status === 'CONFIRMED' ? 'WALLET' : requestedMethod;
      if(pickup)await issueStock(client,order,items,actor,false);
      const phone=order.customer_phone.replace(/[\s()-]/g,'');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['online-customer:'+phone]);
      const customer=(await client.query('SELECT id FROM customers WHERE phone=$1 AND active ORDER BY created_at LIMIT 1',[phone])).rows[0]||(await client.query("INSERT INTO customers(code,name,phone,address) VALUES('WEB-'||gen_random_uuid(),$1,$2,$3) RETURNING id",[order.customer_name,phone,order.address])).rows[0];
      const shift=method==='CASH'?(await client.query("SELECT s.id FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND r.branch_id=$2 AND s.status='OPEN' LIMIT 1",[actor.id,order.branch_id])).rows[0]:null;
      const sold=await completeSale({onlineOrderId:order.id,branchId:order.branch_id,warehouseId:order.warehouse_id,channel:'ONLINE',externalPlatform:'FULFILLMENT',externalOrderReference:order.order_number,customerId:customer.id,shiftId:shift?.id,stockAlreadyPosted:true,shippingTotal:Number(order.shipping_total),expectedTotal:Number(order.total),notes:order.notes,items:items.map(item=>({productId:item.product_id,unitId:item.unit_id,quantity:Number(item.quantity),sourceItemId:item.id,quote:{unitPrice:Number(item.unit_price),unitCost:Number(item.unit_cost),taxRate:Number(item.tax_rate)}})),payments:[{method:method as SaleInput['payments'][number]['method'],amount:Number(order.total)}]},actor.id,client);
      await client.query('UPDATE online_orders SET sale_id=$2 WHERE id=$1',[order.id,sold.id]);
      if(!pickup){
        if(method==='COURIER'){
          const courier=(await client.query('SELECT * FROM online_couriers WHERE id=$1 FOR UPDATE',[order.courier_id])).rows[0];
          const balance=amount(Number(courier.balance)+Number(order.total));
          await client.query('UPDATE online_couriers SET balance=$2,updated_at=now() WHERE id=$1',[courier.id,balance]);
          await client.query("INSERT INTO online_courier_transactions(courier_id,branch_id,order_id,kind,amount,balance_after,created_by) VALUES($1,$2,$3,'DELIVERY',$4,$5,$6)",[courier.id,order.branch_id,order.id,order.total,balance,actor.id]);
        }
        await postJournal(client,{branchId:order.branch_id,actorId:actor.id,source:'online-delivery-cost',sourceId:order.id,memo:order.order_number,lines:[{code:'SYS-COGS',debit:Number(order.stock_value)},{code:'SYS-ONLINE-STOCK',credit:Number(order.stock_value)}]});
      }
      next='DELIVERED';result={saleId:sold.id};
    }
    if(action==='receive-return'){
      requireStatus('RETURN_PENDING');if(!notes)throw new Error('VALIDATION:أدخل ملاحظات فحص المرتجع.');
      await verifyOrderDevices(client,order.id,items,'receive-return',body.deviceScans,actor.id);
      const resellable=body.condition==='RESELLABLE';if(!resellable&&body.condition!=='DAMAGED')throw new Error('VALIDATION:حدد هل المرتجع صالح للبيع أم هالك.');
      if(order.sale_id){
        const soldItems=(await client.query('SELECT id,quantity FROM sale_items WHERE sale_id=$1',[order.sale_id])).rows;
        const returned=await postSaleReturn({saleId:order.sale_id,items:soldItems.map(item=>({saleItemId:item.id,quantity:Number(item.quantity),condition:body.condition})),refundMethod:body.refundMethod||'CASH',notes},actor,client);
        result={refundTotal:returned.refundTotal};
      }else{
        for(const item of items){
          if(!resellable)continue;
          if(item.track_batches){
            const batches=(await client.query("SELECT bm.batch_id,SUM(-bm.quantity) AS quantity FROM inventory_batch_movements bm JOIN inventory_movements m ON m.id=bm.movement_id WHERE m.reference_type='online_order_item' AND m.reference_id=$1 GROUP BY bm.batch_id",[item.id])).rows;
            const factor=Number(item.base_quantity)/Number(item.quantity);
            for(const batch of batches)await postInventoryMovement(client,{warehouseId:order.warehouse_id,productId:item.product_id,unitId:item.unit_id,quantity:Number(batch.quantity)/factor,unitCost:Number(item.unit_cost),direction:'IN',movementType:'SALE_RETURN',batchId:batch.batch_id,referenceType:'online_return',referenceId:order.id,ledgerOffset:'SYS-ONLINE-STOCK',actorId:actor.id});
          }else await postInventoryMovement(client,{warehouseId:order.warehouse_id,productId:item.product_id,unitId:item.unit_id,quantity:Number(item.quantity),unitCost:Number(item.unit_cost),direction:'IN',movementType:'SALE_RETURN',referenceType:'online_return',referenceId:order.id,ledgerOffset:'SYS-ONLINE-STOCK',actorId:actor.id});
        }
        if(!resellable)await postJournal(client,{branchId:order.branch_id,actorId:actor.id,source:'online-return-waste',sourceId:order.id,memo:notes,lines:[{code:'SYS-STOCK-VAR',debit:Number(order.stock_value)},{code:'SYS-ONLINE-STOCK',credit:Number(order.stock_value)}]});
      }
      next='RETURNED';
    }
    await client.query('UPDATE online_orders SET status=$2,version=version+1,updated_at=now(),status_changed_at=CASE WHEN status<>$2 THEN now() ELSE status_changed_at END WHERE id=$1',[order.id,next]);
    if(next==='DELIVERED'&&result.saleId){const sold=(await client.query('SELECT id FROM sale_items WHERE sale_id=$1',[result.saleId])).rows;for(const item of sold)await issueWarranty(client,item.id,actor.id);}
    await event(client,order,action,next,actor,notes);
    if(order.notifications_opt_in&&next!==order.status)await notifyOrderStatus(client,order,next);
    return {id:order.id,status:next,version:order.version+1,...result};
  }));
}

export async function saveCourier(raw:unknown,actor:Actor){
  onlineAccess(actor,'online.couriers');const body=inputRecord(raw);const key=requiredUuid(body.requestKey,'مفتاح العملية');
  return transaction(client=>idempotentOperation(client,actor.id,key,'online-courier',body,async()=>{
    const branchId=requiredUuid(body.branchId,'الفرع');assertActorBranch(actor,branchId);
    if(!(await client.query('SELECT 1 FROM branches WHERE id=$1 AND active',[branchId])).rowCount)throw new Error('VALIDATION:اختر فرعًا نشطًا.');
    const name=text(body.name,'اسم المندوب'),phone=text(body.phone,'هاتف المندوب',25,true);
    if(body.active!==undefined&&typeof body.active!=='boolean')throw new Error('VALIDATION:حالة المندوب غير صحيحة.');
    let id=body.id?requiredUuid(body.id,'المندوب'):null;
    if(id){
      const old=(await client.query('SELECT * FROM online_couriers WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!old)throw new Error('VALIDATION:المندوب غير موجود.');assertActorBranch(actor,old.branch_id);
      if(old.branch_id!==branchId)throw new Error('VALIDATION:لا يمكن تغيير فرع المندوب.');
      if(body.active===false&&(Number(old.balance)>0||(await client.query("SELECT 1 FROM online_orders WHERE courier_id=$1 AND status IN ('ASSIGNED','OUT_FOR_DELIVERY','RETURN_PENDING') LIMIT 1",[id])).rowCount))throw new Error('VALIDATION:سوّ العهدة وأكمل طلبات المندوب قبل إيقافه.');
      await client.query('UPDATE online_couriers SET name=$2,phone=$3,active=$4,updated_at=now() WHERE id=$1',[id,name,phone,body.active??old.active]);
    }else id=(await client.query('INSERT INTO online_couriers(branch_id,name,phone,created_by) VALUES($1,$2,$3,$4) RETURNING id',[branchId,name,phone,actor.id])).rows[0].id;
    await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id) VALUES($1,'ONLINE_COURIER_SAVED','online_courier',$2)",[actor.id,id]);return{id};
  }));
}
export async function courierMoney(raw:unknown,actor:Actor){
  onlineAccess(actor,'online.finance');const body=inputRecord(raw);const key=requiredUuid(body.requestKey,'مفتاح العملية');
  return transaction(client=>idempotentOperation(client,actor.id,key,'online-courier-money',body,async()=>{
    const courier=(await client.query('SELECT * FROM online_couriers WHERE id=$1 FOR UPDATE',[requiredUuid(body.courierId,'المندوب')])).rows[0];
    if(!courier)throw new Error('VALIDATION:المندوب غير موجود.');assertActorBranch(actor,courier.branch_id);
    const value=amount(number(body.amount,'المبلغ',true)),kind=String(body.kind),notes=text(body.notes,'سبب الحركة',1000);
    if(value<=0||!['COLLECTION','ADVANCE','DEDUCTION','EXPENSE'].includes(kind))throw new Error('VALIDATION:حركة العهدة غير صحيحة.');
    if(kind==='ADVANCE'&&!courier.active)throw new Error('VALIDATION:لا يمكن صرف عهدة لمندوب موقوف.');
    const balance=amount(Number(courier.balance)+(kind==='ADVANCE'?value:-value));if(balance<0)throw new Error('VALIDATION:المبلغ يتجاوز العهدة المستحقة على المندوب.');
    const id=(await client.query('INSERT INTO online_courier_transactions(courier_id,branch_id,kind,amount,balance_after,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[courier.id,courier.branch_id,kind,value,balance,notes,actor.id])).rows[0].id;
    if(['COLLECTION','ADVANCE'].includes(kind))await moveDrawer(client,courier.branch_id,actor.id,kind==='COLLECTION'?value:-value,'online_courier',id);
    await postJournal(client,{branchId:courier.branch_id,actorId:actor.id,source:'online-courier-money',sourceId:id,memo:notes,lines:kind==='ADVANCE'?[{code:'SYS-COURIER',debit:value},{code:'SYS-CASH',credit:value}]:[{code:kind==='COLLECTION'?'SYS-CASH':'SYS-DELIVERY-EXPENSE',debit:value},{code:'SYS-COURIER',credit:value}]});
    await client.query('UPDATE online_couriers SET balance=$2,updated_at=now() WHERE id=$1',[courier.id,balance]);
    await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,'ONLINE_COURIER_MONEY','online_courier',$2,$3)",[actor.id,courier.id,JSON.stringify({id,kind,amount:value,balance})]);
    return{id,balance};
  }));
}

export async function onlineData(actor:Actor,params:URLSearchParams){
  onlineAccess(actor);const branchId=params.get('branchId')||actor.branchId;if(branchId)assertActorBranch(actor,requiredUuid(branchId,'الفرع'));
  const status=params.get('status')||'';if(status&&!Object.hasOwn(onlineStatusLabels,status))throw new Error('VALIDATION:حالة طلب غير صحيحة.');
  const search=(params.get('q')||'').slice(0,150),mode=params.get('mode')||'';
  const page=Math.max(1,Math.min(100000,Number(params.get('page'))||1));if(!Number.isInteger(page))throw new Error('VALIDATION:رقم الصفحة غير صحيح.');
  const finance=actor.permissions.includes('system.admin')||actor.permissions.includes('online.finance');
  const pickupQueue=params.get('pickupQueue')==='1';
  const filter="($1::uuid IS NULL OR o.branch_id=$1) AND ($2='' OR o.status=$2) AND ($3='' OR o.order_number ILIKE '%'||$3||'%' OR o.customer_name ILIKE '%'||$3||'%' OR o.customer_phone ILIKE '%'||$3||'%' OR o.external_reference ILIKE '%'||$3||'%') AND ($4='' OR o.delivery_mode=$4)"+(pickupQueue?" AND (o.delivery_mode='PICKUP' OR (o.sales_portal AND o.status IN ('DRAFT','CONFIRMED','PREPARED','ASSIGNED')))":'');
  const [orders,count,couriers,summary,products,warehouses,branches]=await Promise.all([
    query(`SELECT o.*,(SELECT to_jsonb(s) FROM carrier_shipments s WHERE s.order_id=o.id) AS carrier,w.name AS warehouse_name,b.name AS branch_name,c.name AS courier_name,(SELECT COALESCE(jsonb_agg(jsonb_build_object('device_identity',i.device_identity,'id',i.id,'product_id',i.product_id,'sku',i.sku,'product_name',i.product_name,'unit_name',i.unit_name,'quantity',i.quantity,'base_quantity',i.base_quantity,'unit_price',i.unit_price,'tax_rate',i.tax_rate,'line_total',i.line_total) ORDER BY i.product_name),'[]') FROM online_order_items i WHERE i.order_id=o.id) AS items FROM online_orders o JOIN warehouses w ON w.id=o.warehouse_id JOIN branches b ON b.id=o.branch_id LEFT JOIN online_couriers c ON c.id=o.courier_id WHERE ${filter} ORDER BY o.created_at DESC,o.id LIMIT 50 OFFSET $5`,[branchId,status,search,mode,(page-1)*50]),
    query(`SELECT count(*)::int AS total FROM online_orders o WHERE ${filter}`,[branchId,status,search,mode]),
    query(`SELECT id,branch_id,name,phone,active,provider_code,${finance?'balance':'NULL::numeric AS balance'} FROM online_couriers WHERE ($1::uuid IS NULL OR branch_id=$1) ORDER BY name`,[branchId]),
    query("SELECT status,count(*)::int AS count,COALESCE(SUM(total),0) AS total FROM online_orders WHERE ($1::uuid IS NULL OR branch_id=$1) GROUP BY status",[branchId]),
    query("SELECT p.id,p.name,p.sku,u.name AS unit_name,p.track_batches FROM products p JOIN units u ON u.id=p.sales_unit_id WHERE p.archived_at IS NULL AND p.track_inventory ORDER BY p.name LIMIT 1000"),
    query(`SELECT id,branch_id,name,code FROM warehouses WHERE active AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY (code='MAIN') DESC,name`,[branchId]),
    query(`SELECT id,name,code FROM branches WHERE active AND ($1::uuid IS NULL OR id=$1) ORDER BY (code='MAIN') DESC,name`,[branchId]),
  ]);
  const transactions=finance?(await query('SELECT t.*,c.name AS courier_name,o.order_number FROM online_courier_transactions t JOIN online_couriers c ON c.id=t.courier_id LEFT JOIN online_orders o ON o.id=t.order_id WHERE ($1::uuid IS NULL OR t.branch_id=$1) ORDER BY t.created_at DESC LIMIT 100',[branchId])).rows:[];
  return {orders:orders.rows.map(({stock_value:_,...order})=>order),total:count.rows[0].total,page,pageSize:50,couriers:couriers.rows,summary:summary.rows,products:products.rows,warehouses:warehouses.rows,branches:branches.rows,transactions};
}
