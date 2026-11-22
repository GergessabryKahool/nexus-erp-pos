import { type Actor,AuthorizationError,assertActorBranch } from '@/lib/server/auth';
import { query,transaction } from '@/lib/server/db';
import { requiredUuid,requiredString } from '@/lib/server/http';
import { calculatePrice } from '@/lib/domain/pricing';
import { convertQuantity } from '@/lib/domain/units';
import { deviceIdentifiers } from '@/lib/domain/device-details';
import { saveOnlineOrder } from '@/lib/domain/online';
import { getTurboConfig } from '@/lib/server/turbo';
export function salesPortalAccess(actor:Actor){
 if(!actor.permissions.includes('system.admin')&&(!actor.permissions.includes('salesportal.access')||!actor.branchId))throw new AuthorizationError('تحتاج صلاحية صفحة السيلز وحسابًا مربوطًا بفرع.');
}
export async function portalData(actor:Actor,params:URLSearchParams){
 salesPortalAccess(actor);
 const status=params.get('status')||'';
 if(status&&!['PREPARING','DRAFT','CONFIRMED','PREPARED','ASSIGNED','OUT_FOR_DELIVERY','DELIVERED','RETURN_PENDING','RETURNED','CANCELLED'].includes(status))throw new Error('VALIDATION:Invalid order status.');
 const warehouses=(await query("SELECT id,name,branch_id FROM warehouses WHERE active AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY (code='MAIN') DESC,name",[actor.branchId])).rows;
 const warehouseId=params.get('warehouseId')||warehouses[0]?.id;
 const store=warehouses.find(w=>w.id===warehouseId);if(!store)throw new Error('VALIDATION:Choose an available warehouse.');
 const page=Math.max(1,Math.min(100000,Number(params.get('page'))||1));if(!Number.isInteger(page))throw new Error('VALIDATION:Invalid page.');
 const search=(params.get('q')||'').slice(0,100);
 const products=params.get('ordersOnly')==='1'?undefined:await transaction(async client=>{
  const rows=(await client.query(`SELECT p.id,p.name,p.sku,p.sales_unit_id,p.inventory_unit_id,p.device_details,u.name AS unit,
   COALESCE(ib.quantity-ib.reserved_quantity,0) AS available
   FROM products p JOIN units u ON u.id=p.sales_unit_id LEFT JOIN inventory_balances ib ON ib.product_id=p.id AND ib.warehouse_id=$1 AND ib.location_id IS NULL AND ib.variant_id IS NULL
   WHERE p.archived_at IS NULL AND p.track_inventory AND NOT EXISTS(SELECT 1 FROM recipes WHERE product_id=p.id AND active)
    AND (p.name ILIKE '%'||$2||'%' OR p.sku ILIKE '%'||$2||'%')
    AND EXISTS(SELECT 1 FROM product_prices WHERE product_id=p.id AND unit_id=p.sales_unit_id AND (branch_id=$3 OR branch_id IS NULL) AND effective_from<=now() AND (effective_to IS NULL OR effective_to>now()))
   ORDER BY p.name,p.id LIMIT 50`,[store.id,search,store.branch_id])).rows;
  const result=[];for(const p of rows){const price=await calculatePrice(client,p.id,p.sales_unit_id,store.branch_id);const factor=await convertQuantity(client,1,p.sales_unit_id,p.inventory_unit_id,p.id);result.push({id:p.id,name:p.name,sku:p.sku,unit:p.unit,unitPrice:price.unitPrice,taxRate:price.taxRate,available:Math.max(0,Number(p.available)/factor),identified:Boolean(deviceIdentifiers(p.device_details).length),condition:p.device_details.condition||'NEW',type:p.device_details.type||'GENERAL',brand:p.device_details.brand||'',model:p.device_details.model||'',color:p.device_details.color||'',storageGb:p.device_details.storageGb});}return result;
 });
 const summary=(await query(`SELECT COUNT(*)::int AS total,
  COUNT(*) FILTER(WHERE status='DRAFT')::int AS draft,
  COUNT(*) FILTER(WHERE status IN('CONFIRMED','PREPARED','ASSIGNED'))::int AS preparing,
  COUNT(*) FILTER(WHERE status='OUT_FOR_DELIVERY')::int AS in_transit,
  COUNT(*) FILTER(WHERE status='DELIVERED')::int AS delivered,
  COUNT(*) FILTER(WHERE status='RETURN_PENDING')::int AS return_pending,
  COUNT(*) FILTER(WHERE status='RETURNED')::int AS returned,
  COUNT(*) FILTER(WHERE status='CANCELLED')::int AS cancelled,
  COALESCE(SUM(total) FILTER(WHERE status='DELIVERED'),0) AS delivered_total,
  COALESCE(SUM(total) FILTER(WHERE status='RETURNED'),0) AS returned_total
  FROM online_orders WHERE sales_portal AND created_by=$1 AND ($2::uuid IS NULL OR branch_id=$2)`,[actor.id,actor.branchId])).rows[0];
 const orders=(await query(`SELECT o.id,o.order_number,o.customer_name,o.customer_phone,o.address,o.delivery_details,o.status,o.total,o.shipping_total,o.created_at,
  c.name AS courier_name,c.phone AS courier_phone,
  s.carrier_code,s.status_text AS carrier_status,s.status_code AS carrier_status_code,s.details AS carrier_details,s.synced_at,s.last_error,
  (SELECT jsonb_agg(jsonb_build_object('name',i.product_name,'quantity',i.quantity,'total',i.line_total)) FROM online_order_items i WHERE i.order_id=o.id) AS items
  FROM online_orders o LEFT JOIN online_couriers c ON c.id=o.courier_id AND c.branch_id=o.branch_id
  LEFT JOIN carrier_shipments s ON s.order_id=o.id WHERE o.sales_portal AND o.created_by=$1 AND ($2::uuid IS NULL OR o.branch_id=$2)
   AND ($4::text IS NULL OR ($4='PREPARING' AND o.status IN('CONFIRMED','PREPARED','ASSIGNED')) OR o.status=$4)
  ORDER BY o.created_at DESC,o.id LIMIT 21 OFFSET $3`,[actor.id,actor.branchId,(page-1)*20,status||null])).rows;
 const turboCfg=await getTurboConfig().catch(()=>({apiKey:'',clientCode:'',baseUrl:''}));
 return {actor:{name:actor.displayName},warehouses,warehouseId:store.id,products,orders:orders.slice(0,20),hasMore:orders.length>20,page,summary,carrierConfigured:Boolean(turboCfg.apiKey&&turboCfg.clientCode)};
}
export async function createPortalOrder(actor:Actor,body:Record<string,unknown>){
 salesPortalAccess(actor);const warehouseId=requiredUuid(body.warehouseId,'Warehouse');
 const warehouse=(await query('SELECT branch_id FROM warehouses WHERE id=$1 AND active',[warehouseId])).rows[0];if(!warehouse)throw new Error('VALIDATION:Warehouse not found.');assertActorBranch(actor,warehouse.branch_id);
 const governmentId=Number(body.governmentId),areaId=Number(body.areaId);
 if(!Number.isInteger(governmentId)||!Number.isInteger(areaId))throw new Error('VALIDATION:اختر المحافظة والمنطقة.');
 const government=(await query("SELECT name FROM carrier_locations WHERE kind='government' AND parent_id=0 AND external_id=$1",[governmentId])).rows[0];
 const area=(await query("SELECT name FROM carrier_locations WHERE kind='area' AND parent_id=$1 AND external_id=$2",[governmentId,areaId])).rows[0];
 if(!government||!area)throw new Error('VALIDATION:اختر محافظة ومنطقة صحيحتين من القائمة.');
 const phone2=body.phone2?requiredString(body.phone2,'Second phone'):'';
 if(phone2&&!/^[+\d()\s-]{6,25}$/.test(phone2))throw new Error('VALIDATION:رقم الهاتف الثاني غير صحيح.');
 return saveOnlineOrder({requestKey:body.requestKey,warehouseId,customerName:body.customerName,customerPhone:body.customerPhone,address:body.address,shippingTotal:body.shippingTotal,shippingReason:body.shippingReason,expectedTotal:body.expectedTotal,items:body.items,notes:body.notes,platform:'SALES_PORTAL',deliveryMode:'DELIVERY',deliveryDetails:{governmentId,government:government.name,areaId,area:area.name,phone2}},actor,undefined,false,true);
}
