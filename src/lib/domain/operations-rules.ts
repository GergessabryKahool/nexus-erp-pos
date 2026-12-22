import type { PoolClient } from 'pg';
import { deviceIdentifiers } from './device-details';
import { amount } from './ledger';

export function matchDevice(identity:Record<string,any>,scanned:unknown){
 const ids=deviceIdentifiers(identity);if(!ids.length)return false;
 return typeof scanned==='string'&&ids.some(([,value])=>value===scanned.trim().toUpperCase());
}
export async function verifyOrderDevices(client:PoolClient,orderId:string,items:Record<string,any>[],stage:'prepare'|'receive-return',scans:unknown,actorId:string){
 const input=scans&&typeof scans==='object'&&!Array.isArray(scans)?scans as Record<string,unknown>:{};
 for(const item of items){if(!deviceIdentifiers(item.device_identity||{}).length)continue;
  if(!matchDevice(item.device_identity,input[item.product_id]))throw new Error('VALIDATION:امسح سيريال أو IMEI الجهاز الصحيح للصنف '+item.product_name);
  await client.query('INSERT INTO device_order_checks(order_id,product_id,stage,identifier,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id,product_id,stage) DO NOTHING',[orderId,item.product_id,stage,String(input[item.product_id]).trim().toUpperCase(),actorId]);
 }
}
export function commissionAmount(mode:string,rate:number,subtotal:number){return amount(mode==='FIXED'?rate:subtotal*rate/100);}
export function commissionState(orderStatus:string,collected:number,total:number,paid:boolean,recovered:boolean){
 if(recovered)return 'RECOVERED';
 if(['RETURN_PENDING','RETURNED','CANCELLED'].includes(orderStatus))return paid?'RECOVERY_DUE':'CANCELLED';
 if(paid)return 'PAID';
 return orderStatus==='DELIVERED'&&amount(collected)>=amount(total)?'DUE':'EXPECTED';
}
export async function shippingQuote(client:PoolClient,branchId:string,government:unknown,area:unknown){
 const g=Number(government),a=Number(area);if(!Number.isInteger(g)||g<1||!Number.isInteger(a)||a<1)return null;
 return (await client.query('SELECT id,amount,version FROM shipping_rates WHERE branch_id=$1 AND government_id=$2 AND area_id IN (0,$3) AND active ORDER BY area_id DESC LIMIT 1 FOR SHARE',[branchId,g,a])).rows[0]||null;
}
export async function orderCommercialSnapshot(client:PoolClient,order:Record<string,any>,creatorId:string,details:Record<string,any>,reason:unknown,oldReview?:Record<string,any>){
 const quote=await shippingQuote(client,order.branch_id,details.governmentId,details.areaId);
 const exception=!quote||amount(Number(quote.amount))!==amount(Number(order.shipping_total));
 const note=typeof reason==='string'?reason.trim().slice(0,1000):'';
 if(exception&&!note)throw new Error('VALIDATION:أدخل سبب سعر الشحن الاستثنائي أو عدم وجود تعريفة.');
 const review={rateId:quote?.id||null,rateVersion:quote?.version||null,listed:quote?Number(quote.amount):null,charged:Number(order.shipping_total),exception,reason:note};
 const unchanged=oldReview&&Object.entries(review).every(([key,value])=>oldReview[key]===value);
 await client.query('UPDATE online_orders SET shipping_review=$2 WHERE id=$1',[order.id,JSON.stringify(unchanged?oldReview:review)]);
 const existing=(await client.query('SELECT * FROM sales_commissions WHERE order_id=$1 FOR UPDATE',[order.id])).rows[0];
 if(existing){await client.query('UPDATE sales_commissions SET expected=$2 WHERE order_id=$1',[order.id,commissionAmount(existing.mode,Number(existing.rate),Number(order.subtotal))]);return;}
 const rule=(await client.query('SELECT * FROM sales_commission_rules WHERE user_id=$1 AND branch_id=$2 AND active FOR SHARE',[creatorId,order.branch_id])).rows[0];
 if(rule)await client.query('INSERT INTO sales_commissions(order_id,user_id,branch_id,mode,rate,expected) VALUES($1,$2,$3,$4,$5,$6)',[order.id,creatorId,order.branch_id,rule.mode,rule.value,commissionAmount(rule.mode,Number(rule.value),Number(order.subtotal))]);
}
export async function issueWarranty(client:PoolClient,saleItemId:string,actorId:string){
 const item=(await client.query(`SELECT i.id,i.product_id,i.quantity,i.bundle_snapshot,i.recipe_snapshot,s.branch_id,s.created_at,s.status,p.device_details FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN products p ON p.id=i.product_id WHERE i.id=$1 FOR SHARE OF s,i,p`,[saleItemId])).rows[0];
 if(!item||item.status!=='COMPLETED'||Number(item.quantity)!==1)return null;
 let warrantyProductId=item.product_id,identity=item.device_details;
 if(!deviceIdentifiers(identity).length&&item.bundle_snapshot&&Array.isArray(item.recipe_snapshot)){
  for(const component of item.recipe_snapshot){
   if(typeof component?.productId!=='string')continue;
   const row=(await client.query('SELECT id,device_details FROM products WHERE id=$1',[component.productId])).rows[0];
   if(row&&deviceIdentifiers(row.device_details).length){warrantyProductId=row.id;identity=row.device_details;break;}
  }
 }
 if(!deviceIdentifiers(identity).length)return null;
 if((await client.query("SELECT 1 FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE ri.sale_item_id=$1 AND r.status='COMPLETED'",[saleItemId])).rowCount)return null;
 const months=Number(identity.warrantyMonths||0);if(!Number.isInteger(months)||months<1||months>120)return null;
 return (await client.query(`INSERT INTO device_warranties(sale_item_id,product_id,branch_id,identity,starts_at,ends_at,created_by) VALUES($1,$2,$3,$4,$5,$5::timestamptz+make_interval(months=>$6),$7) ON CONFLICT(sale_item_id) DO UPDATE SET sale_item_id=EXCLUDED.sale_item_id RETURNING id`,[item.id,warrantyProductId,item.branch_id,JSON.stringify(identity),item.created_at,months,actorId])).rows[0];
}
