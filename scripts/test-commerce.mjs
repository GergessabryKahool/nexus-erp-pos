import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
export async function testCommerce({request,check,database,boot,main,other,warehouse,otherWarehouse,unit,webhookSecret}){
 const callback=(body,expected=200)=>request('/api/shipping/turbo/webhook',body,expected,'POST','',{Authorization:'Bearer '+webhookSecret});
 const suffix=randomBytes(4).toString('hex');let product,order,seller,second;
 const details={type:'PHONE',condition:'USED',serial:'DEVICE-'+suffix,imei1:'123456789012345',imei2:'123456789012346',brand:'Fixture',batteryHealth:90};
 const productBody={sku:'DEVICE-'+suffix,name:'Fixture phone',inventoryUnitId:unit.id,salesUnitId:unit.id,purchaseUnitId:unit.id,branchId:main.id,price:100,cost:60,taxRate:0,weighted:false,trackInventory:true,trackBatches:false,deviceDetails:details};
 const balance=async()=>{const r=(await database.query('SELECT COALESCE(sum(quantity),0) AS stock,COALESCE(sum(reserved_quantity),0) AS reserved FROM inventory_balances WHERE product_id=$1',[product.id])).rows[0];return {stock:Number(r.stock),reserved:Number(r.reserved)};};
 await check('phone fields persist; serial and cross-slot IMEI duplicates are rejected',async()=>{
  product=(await request('/api/products',productBody,201)).data;
  const got=(await request('/api/products?branchId='+main.id)).data.products.find(p=>p.id===product.id);assert.equal(got.deviceDetails.batteryHealth,90);
  await request('/api/products',{...productBody,sku:'DUP-'+suffix,deviceDetails:{...details,serial:'different',imei1:details.imei2,imei2:''}},409);
  await request('/api/products',{...productBody,sku:'BAD-'+suffix,deviceDetails:{imei1:'12'}},400);
 });
 await check('identified device receipts serialize across warehouses and prevent duplicate stock or identity edits',async()=>{
  await request('/api/inventory/movements',{productId:product.id,warehouseId:warehouse.id,unitId:unit.id,quantity:1,movementType:'RECEIPT',unitCost:60},201);
  await request('/api/inventory/movements',{productId:product.id,warehouseId:otherWarehouse.id,unitId:unit.id,quantity:1,movementType:'RECEIPT',unitCost:60},400);
  await request('/api/products',{...productBody,id:product.id,deviceDetails:{...details,serial:'changed'}},400,'PATCH');assert.deepEqual(await balance(),{stock:1,reserved:0});
  await request('/api/actions/batch-enable',{productId:product.id,requestKey:randomUUID()},400);
  assert.equal((await database.query('SELECT track_batches FROM products WHERE id=$1',[product.id])).rows[0].track_batches,false);
 });
 await check('dedicated seller permission exposes own branch catalog without cost or device identifiers',async()=>{
  for(const n of ['seller','second']){const password=randomBytes(20).toString('hex');await request('/api/users',{username:n+'_'+suffix,password,displayName:n,branchId:main.id,permissions:['salesportal.access']},201);const cookie=(await request('/api/auth/login',{username:n+'_'+suffix,password})).response.headers.get('set-cookie').split(';')[0];if(n==='seller')seller=cookie;else second=cookie;}
  const data=(await request('/api/sales-portal?warehouseId='+warehouse.id,undefined,200,'GET',seller)).data;
  const p=data.products.find(p=>p.id===product.id);assert.equal(p.unitPrice,100);assert.equal(p.cost,undefined);assert.equal(p.imei1,undefined);assert.equal(p.serial,undefined);assert.ok(data.warehouses.every(w=>w.branch_id===main.id));
  await request('/api/sales-portal?warehouseId='+otherWarehouse.id,undefined,400,'GET',seller);await request('/api/online',undefined,403,'GET',seller);await request('/api/sales-portal',undefined,401,'GET','');
 });
 await database.query("INSERT INTO carrier_locations(kind,parent_id,external_id,name) VALUES('government',0,1,'Fixture government'),('area',1,10,'Fixture area')");
 await database.query('INSERT INTO shipping_rates(branch_id,government_id,area_id,amount,updated_by) VALUES($1,1,0,20,$2)',[main.id,boot.actor.id]);
 const body=()=>({warehouseId:warehouse.id,customerName:'Fixture customer',customerPhone:'01012345678',address:'Fixture address',governmentId:1,areaId:10,shippingTotal:20,expectedTotal:120,items:[{productId:product.id,quantity:1}],requestKey:randomUUID()});
 await check('seller order creation uses server prices, validates location and deduplicates retry without moving stock',async()=>{
  await request('/api/sales-portal',{...body(),expectedTotal:1},400,'POST',seller);await request('/api/sales-portal',{...body(),areaId:11},400,'POST',seller);await request('/api/sales-portal',{...body(),items:[{productId:product.id,quantity:2}]},400,'POST',seller);
  const b=body();const a=await request('/api/sales-portal',b,201,'POST',seller),retry=await request('/api/sales-portal',b,201,'POST',seller);assert.equal(a.data.id,retry.data.id);order=a.data;assert.deepEqual(await balance(),{stock:1,reserved:0});
  const row=(await database.query('SELECT * FROM online_orders WHERE id=$1',[order.id])).rows[0];assert.equal(row.sales_portal,true);assert.equal(row.delivery_mode,'DELIVERY');assert.equal(Number(row.total),120);
  assert.ok((await request('/api/online?pickupQueue=1')).data.orders.some(o=>o.id===order.id));
  assert.ok((await request('/api/sales-portal',undefined,200,'GET',seller)).data.orders.some(o=>o.id===order.id));assert.equal((await request('/api/sales-portal',undefined,200,'GET',second)).data.orders.length,0);
 });
 const action=async(kind,extra={})=>{const result=await request('/api/online/'+order.id,{action:kind,version:order.version,requestKey:randomUUID(),...extra});Object.assign(order,result.data);};
 await check('confirmation reserves one device, dispatch retry deducts once and shipment binding does not change stock',async()=>{
  await action('confirm');assert.deepEqual(await balance(),{stock:1,reserved:1});await action('prepare',{deviceScans:{[product.id]:details.imei1}});
  const courier=(await request('/api/online/couriers',{requestKey:randomUUID(),branchId:main.id,name:'Fixture carrier',phone:'01044444444'},200)).data;await action('assign',{courierId:courier.id});
  const ownOrder=async()=>(await request('/api/sales-portal?ordersOnly=1',undefined,200,'GET',seller)).data.orders.find(o=>o.id===order.id);
  assert.equal((await ownOrder()).courier_phone,'01044444444');
  await request('/api/online/couriers',{id:courier.id,requestKey:randomUUID(),branchId:main.id,name:'Updated carrier',phone:'01055555555'});
  const updated=await ownOrder();assert.equal(updated.courier_name,'Updated carrier');assert.equal(updated.courier_phone,'01055555555');assert.equal(updated.balance,undefined);
  await action('unassign');assert.equal((await ownOrder()).courier_phone,null);await action('assign',{courierId:courier.id});
  const dispatch={action:'dispatch',requestKey:randomUUID(),version:order.version};const r=await request('/api/online/'+order.id,dispatch);await request('/api/online/'+order.id,dispatch);Object.assign(order,r.data);assert.deepEqual(await balance(),{stock:0,reserved:0});
  await request('/api/shipping/turbo',{action:'bind',orderId:order.id,carrierCode:'990001'});assert.deepEqual(await balance(),{stock:0,reserved:0});
  await request('/api/shipping/turbo',{action:'bind',orderId:order.id,carrierCode:'990002'},400);
 });
 await check('unauthenticated webhook is rejected; authenticated hints use verified lookup, deduplicate and ignore forged status',async()=>{
  const count=async()=>Number((await database.query('SELECT count(*) AS n FROM carrier_status_events WHERE order_id=$1',[order.id])).rows[0].n);
  await database.query("UPDATE carrier_shipments SET next_sync_at=now()-interval '1 second',last_attempt_at=NULL WHERE order_id=$1",[order.id]);
  const n=await count();
  await request('/api/shipping/turbo/webhook',{order_number:990001,status:5},401,'POST','');
  await request('/api/shipping/turbo/webhook',{order_number:990001,status:5},401,'POST','',{Authorization:'Bearer '+randomBytes(48).toString('base64url')});
  assert.equal(await count(),n);assert.deepEqual(await balance(),{stock:0,reserved:0});
  for(let i=0;i<2;i++)await callback({order_number:990001,status:5,status_text:'FORGED DELIVERED',return_reason:'forged'});
  assert.equal(await count(),n);const data=(await request('/api/sales-portal',undefined,200,'GET',seller)).data.orders.find(o=>o.id===order.id);assert.equal(data.carrier_status,'Fixture: carrier received');assert.equal(data.status,'OUT_FOR_DELIVERY');assert.deepEqual(await balance(),{stock:0,reserved:0});
  await request('/api/shipping/turbo',{action:'sync',orderId:order.id},403,'POST',seller);
 });
 await check('seller sees verified courier phones, contact-only updates and cleared numbers only on their own orders',async()=>{
  const ownOrder=async()=>(await request('/api/sales-portal?ordersOnly=1',undefined,200,'GET',seller)).data.orders.find(o=>o.id===order.id);
  const before=await ownOrder();assert.equal(before.carrier_details.captain,'Fixture captain');assert.equal(before.carrier_details.captain_number1,'01011111111');assert.equal(before.carrier_details.captain_number2,'01022222222');
  const count=async()=>Number((await database.query('SELECT count(*) AS n FROM carrier_status_events WHERE order_id=$1',[order.id])).rows[0].n);const events=await count();
  await database.query("UPDATE carrier_shipments SET carrier_code='990003',next_sync_at=now()-interval '1 second',last_attempt_at=NULL WHERE order_id=$1",[order.id]);
  await callback({order_number:990003,captain_number1:'FORGED PHONE'});
  const after=await ownOrder();assert.equal(after.carrier_status,before.carrier_status);assert.equal(after.carrier_details.captain,'Updated captain');assert.equal(after.carrier_details.captain_number1,'01033333333');assert.equal(after.carrier_details.captain_number2,'');assert.equal(await count(),events+1);
  assert.equal((await request('/api/sales-portal?ordersOnly=1',undefined,200,'GET',second)).data.orders.length,0);assert.deepEqual(await balance(),{stock:0,reserved:0});
 });
 await check('provider failure preserves verified status and records retry without inventory or financial mutations',async()=>{
  // Test-only fixture simulates a disappeared provider shipment, with no live network requests.
  await database.query("UPDATE carrier_shipments SET carrier_code='990099',next_sync_at=now()-interval '1 second',last_attempt_at=NULL WHERE order_id=$1",[order.id]);
  await callback({order_number:990099,status:5},400);
  await request('/api/shipping/turbo',{action:'sync',orderId:order.id},400);
  const r=(await database.query('SELECT status_text,last_error FROM carrier_shipments WHERE order_id=$1',[order.id])).rows[0];assert.equal(r.status_text,'Fixture: carrier received');assert.ok(r.last_error);assert.deepEqual(await balance(),{stock:0,reserved:0});
 });
 await check('returned carrier status never restocks; physical received return restores the device once',async()=>{
  await database.query("UPDATE carrier_shipments SET carrier_code='990002',next_sync_at=now()-interval '1 second',last_attempt_at=NULL WHERE order_id=$1",[order.id]);
  await callback({order_number:990002,status:5});assert.deepEqual(await balance(),{stock:0,reserved:0});
  assert.equal((await database.query('SELECT status_text FROM carrier_shipments WHERE order_id=$1',[order.id])).rows[0].status_text,'Fixture: returned');
  await action('request-return',{notes:'Fixture return request'});const b={action:'receive-return',deviceScans:{[product.id]:details.imei1},condition:'RESELLABLE',notes:'Fixture inspected',version:order.version,requestKey:randomUUID()};await request('/api/online/'+order.id,b);await request('/api/online/'+order.id,b);assert.deepEqual(await balance(),{stock:1,reserved:0});
 });
}
