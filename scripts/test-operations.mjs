import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import sharp from 'sharp';
export async function testOperations({request,check,database,boot,main,other,warehouse,unit}){
 const suffix=randomBytes(4).toString('hex');let sellerCookie,sellerId,foreignCookie,phone,inspection,order,courier,warranty,service;
 const ops=(action,body={},expected=200,session)=>request('/api/operations',{action,branchId:main.id,requestKey:randomUUID(),...body},expected,'POST',session);
 const get=async(tab,session)=>(await request('/api/operations?'+new URLSearchParams({tab,branchId:main.id}),undefined,200,'GET',session)).data;
 const stock=async()=>Number((await database.query('SELECT COALESCE(sum(quantity),0) AS n FROM inventory_balances WHERE product_id=$1',[phone.id])).rows[0].n);
 await database.query("INSERT INTO carrier_locations(kind,parent_id,external_id,name) VALUES('government',0,1,'Fixture government'),('area',1,10,'Fixture area') ON CONFLICT DO NOTHING");
 for(const [label,branchId,permissions] of [['seller',main.id,['salesportal.access']],['foreign',other.id,['devices.inspect','devices.service','online.commissions','online.shipping','online.view']]]){
  const username=label+'_'+suffix,password=randomBytes(20).toString('hex');const user=(await request('/api/users',{username,password,displayName:label,branchId,permissions},201)).data;const login=await request('/api/auth/login',{username,password});const cookie=login.response.headers.get('set-cookie').split(';')[0];if(label==='seller'){sellerCookie=cookie;sellerId=user.id;}else foreignCookie=cookie;
 }
 const identity={type:'PHONE',condition:'USED',serial:('OPS-'+suffix).toUpperCase(),imei1:'234567890123456',imei2:'234567890123457',warrantyMonths:6};
 phone=(await request('/api/products',{sku:'OPS-'+suffix,name:'Operations phone',inventoryUnitId:unit.id,salesUnitId:unit.id,price:100,cost:60,taxRate:0,branchId:main.id,deviceDetails:identity},201)).data;
 await request('/api/inventory/movements',{warehouseId:warehouse.id,productId:phone.id,unitId:unit.id,quantity:1,movementType:'RECEIPT',unitCost:60},201);
 await check('every operations tab returns its own data shape; verification is explicit about missing automatic connection',async()=>{
  for(const tab of ['inspections','alerts','rates','commissions','service','verification']){const data=await get(tab);assert.ok(Array.isArray(data.rows));assert.equal(data.branchId,main.id);if(tab==='verification'){assert.equal(data.automaticCheckConfigured,false);assert.ok(data.products.some(p=>p.id===phone.id));}}
  await request('/api/operations?tab=verification',undefined,401,'GET','');await request('/api/operations?tab=verification',undefined,403,'GET',sellerCookie);
 });
 await check('external reviews preserve source, reviewer, matching IMEI and manual provenance with idempotent retry',async()=>{
  const body={productId:phone.id,imei:identity.imei2,source:'GSMA',result:'NOT_LISTED',checkedAt:new Date().toISOString(),reference:'Synthetic source record',notes:'Fixture observation; no real provider queried',recordingMethod:'AUTOMATIC',requestKey:randomUUID()};
  const first=(await ops('device-review',body)).data;assert.equal(first.recordingMethod,'MANUAL');assert.equal(first.automaticCheckPerformed,false);assert.equal((await ops('device-review',body)).data.id,first.id);
  const row=(await get('verification')).rows.find(r=>r.id===first.id);assert.equal(row.imei,identity.imei2);assert.equal(row.source,'GSMA');assert.equal(row.recording_method,'MANUAL');assert.equal(row.created_by,boot.actor.id);assert.equal(row.fee_amount,null);
  assert.equal((await request('/api/operations?'+new URLSearchParams({tab:'verification',branchId:main.id,q:identity.imei2}))).data.rows.length,1);
  await ops('device-review',{...body,requestKey:randomUUID()},403,foreignCookie);await ops('device-review',{...body,requestKey:randomUUID()},403,sellerCookie);assert.equal(await stock(),1);
 });
 await check('external review validation separates fees from theft and rejects wrong devices, future dates and invalid sources',async()=>{
  const body={productId:phone.id,imei:identity.imei1,source:'TELEPHONY',result:'FEES_DUE',feeAmount:500,checkedAt:new Date().toISOString(),reference:'Fixture receipt',notes:'Synthetic fee observation'};
  const saved=(await ops('device-review',body)).data;assert.equal(Number((await get('verification')).rows.find(r=>r.id===saved.id).fee_amount),500);
  for(const patch of [{imei:'111111111111111'},{source:'POLICE_API'},{result:'LOST_STOLEN'},{feeAmount:''},{feeAmount:true},{feeAmount:-1},{checkedAt:new Date(Date.now()+86400000).toISOString()}])await ops('device-review',{...body,...patch},400);
 });
 await check('a review-only device cannot lose its identity or have its history permanently deleted',async()=>{
  const body={sku:'REVIEW-'+suffix,name:'Review-only device',inventoryUnitId:unit.id,salesUnitId:unit.id,price:100,cost:60,branchId:main.id,deviceDetails:{type:'PHONE',imei1:'345678901234567'}};
  const product=(await request('/api/products',body,201)).data;
  await ops('device-review',{productId:product.id,imei:body.deviceDetails.imei1,source:'GSMA',result:'UNKNOWN',checkedAt:new Date().toISOString(),reference:'Fixture only',notes:'Inconclusive fixture'});
  const preview=(await request('/api/products/'+product.id+'/lifecycle')).data;assert.equal(preview.outcome,'ARCHIVED');assert.ok(preview.reasons.includes('device_records'));
  await request('/api/products',{...body,id:product.id,deviceDetails:{type:'PHONE',imei1:'456789012345678'}},400,'PATCH');
 });
 await check('inspection persists checked device identity and sanitized private photos, with idempotency and branch protection',async()=>{
  const image=await sharp({create:{width:2,height:2,channels:3,background:'#135'}}).png().toBuffer();
  const checks=Object.fromEntries(['screen','battery','cameras','network','charging','audio','buttons','biometrics','accountLock'].map(k=>[k,'PASS']));checks.replacedParts='Fixture replaced battery';
  const body={productId:phone.id,checks,notes:'Fixture inspection',photos:['data:image/png;base64,'+image.toString('base64')],requestKey:randomUUID()};
  inspection=(await ops('inspection',body)).data;assert.equal((await ops('inspection',body)).data.id,inspection.id);
  const got=(await get('inspections')).rows.find(r=>r.id===inspection.id);assert.equal(got.identity.imei2,identity.imei2);assert.equal(got.photos.length,1);
  assert.equal((await request('/api/operations/photos/'+got.photos[0])).response.headers.get('content-type'),'image/jpeg');
  await request('/api/operations/photos/'+got.photos[0],undefined,403,'GET',foreignCookie);
  await ops('inspection',{...body,requestKey:randomUUID(),photos:['data:image/svg+xml;base64,PHN2Zz4=']},400);
  await ops('inspection',body,403,sellerCookie);
  assert.ok((await request('/api/products/'+phone.id+'/lifecycle')).data.reasons.includes('device_records'));
 });
 await check('shipping rates select specific area over government default and reject stale edits',async()=>{
  await ops('rate',{governmentId:1,areaId:0,amount:25,active:true});await ops('rate',{governmentId:1,areaId:10,amount:20,active:true});
  const quote=(await request('/api/sales-portal/shipping?'+new URLSearchParams({warehouseId:warehouse.id,governmentId:'1',areaId:'10'}),undefined,200,'GET',sellerCookie)).data;assert.equal(quote.amount,20);
  await ops('rate',{governmentId:1,areaId:10,amount:19,active:true,version:0},400);
  await ops('rate',{governmentId:1,areaId:10,amount:1,active:true,version:1},403,foreignCookie);
 });
 await ops('commission-rule',{userId:sellerId,mode:'FIXED',value:10,active:true});
 const create=()=>({requestKey:randomUUID(),warehouseId:warehouse.id,customerName:'Fixture buyer',customerPhone:'01012345678',address:'Fixture address',governmentId:1,areaId:10,shippingTotal:15,shippingReason:'Fixture shipping exception',expectedTotal:115,items:[{productId:phone.id,quantity:1}]});
 order=(await request('/api/sales-portal',create(),201,'POST',sellerCookie)).data;
 const action=async(kind,extra={},expected=200)=>{const r=await request('/api/online/'+order.id,{action:kind,version:order.version,requestKey:randomUUID(),...extra},expected);if(expected===200)Object.assign(order,r.data);return r;};
 await check('shipping exceptions cannot confirm until authorized approval; approval and snapshot survive retry',async()=>{
  await action('confirm',{},400);const approval={orderId:order.id,version:order.version,notes:'Fixture manager approval',requestKey:randomUUID()};await ops('approve-shipping',approval,403,sellerCookie);await ops('approve-shipping',approval);await ops('approve-shipping',approval);order.version++;
  await action('confirm');assert.equal(await stock(),1);assert.equal(Number((await database.query('SELECT reserved_quantity FROM inventory_balances WHERE product_id=$1',[phone.id])).rows[0].reserved_quantity),1);
 });
 await check('new commission rules cannot reprice existing orders; device verification blocks wrong preparation and keeps inventory',async()=>{
  await ops('commission-rule',{userId:sellerId,mode:'PERCENT',value:90,active:true});assert.equal(Number((await get('commissions')).rows.find(r=>r.order_id===order.id).expected),10);
  await action('prepare',{},400);await action('prepare',{deviceScans:{[phone.id]:'wrong'}},400);assert.equal(await stock(),1);
  await action('prepare',{deviceScans:{[phone.id]:identity.imei2}});
  assert.equal((await database.query("SELECT identifier FROM device_order_checks WHERE order_id=$1 AND stage='prepare'",[order.id])).rows[0].identifier,identity.imei2);
 });
 courier=(await request('/api/online/couriers',{branchId:main.id,name:'Fixture delivery',requestKey:randomUUID()})).data;await action('assign',{courierId:courier.id});await action('dispatch');
 await check('delivered serialized order creates one invoice-linked warranty with captured device identity',async()=>{
  await action('deliver');assert.equal(await stock(),0);
  const list=await get('service');warranty=list.rows.find(r=>r.product_id===phone.id);assert.ok(warranty);assert.equal(warranty.identity.serial,identity.serial);assert.ok(new Date(warranty.ends_at)>new Date(warranty.starts_at));
  await ops('warranty-issue',{saleItemId:warranty.sale_item_id});assert.equal((await get('service')).rows.filter(r=>r.product_id===phone.id).length,1);
 });
 const register=(await database.query('SELECT id FROM cash_registers WHERE branch_id=$1 AND active LIMIT 1',[main.id])).rows[0];await request('/api/shifts',{action:'open',branchId:main.id,cashRegisterId:register.id,openingCash:1000},201);
 await check('commission becomes due only after real recorded collections, prevents over-allocation and duplicate cash payout',async()=>{
  await ops('pay-commission',{orderId:order.id,notes:'Too early'},400);
  const txn=(await request('/api/online/finance',{requestKey:randomUUID(),courierId:courier.id,kind:'COLLECTION',amount:115,notes:'Fixture actual collection'})).data;
  await ops('allocate-collection',{orderId:order.id,transactionId:txn.id,amount:116},400);
  await ops('allocate-collection',{orderId:order.id,transactionId:txn.id,amount:50});assert.equal((await get('commissions')).rows.find(r=>r.order_id===order.id).state,'EXPECTED');
  await ops('allocate-collection',{orderId:order.id,transactionId:txn.id,amount:65});assert.equal((await get('commissions')).rows.find(r=>r.order_id===order.id).state,'DUE');
  const payout={orderId:order.id,notes:'Fixture commission payout',requestKey:randomUUID()};await ops('pay-commission',payout);await ops('pay-commission',payout);await ops('pay-commission',{...payout,requestKey:randomUUID()},400);
  assert.equal((await database.query("SELECT count(*)::int AS n FROM cash_movements WHERE reference_type='commission-payment'")).rows[0].n,1);
 });
 await check('warranty service preserves custody outside sellable stock and requires ordered transitions and matching handover scan',async()=>{
  await ops('service-open',{warrantyId:warranty.id,scanned:'wrong',complaint:'Fixture defect'},400);
  service=(await ops('service-open',{warrantyId:warranty.id,scanned:identity.serial,complaint:'Fixture screen fault'})).data;
  await ops('service-open',{warrantyId:warranty.id,scanned:identity.serial,complaint:'Duplicate'},400);
  let version=1;await ops('service-update',{caseId:service.id,version,status:'READY',notes:'Skip'},400);
  for(const status of ['DIAGNOSED','REPAIRING','READY']){await ops('service-update',{caseId:service.id,version,status,notes:'Fixture '+status,estimate:0});version++;}
  await ops('service-update',{caseId:service.id,version,status:'HANDED_OVER',notes:'Fixture handover',scanned:'wrong'},400);
  await ops('service-update',{caseId:service.id,version,status:'HANDED_OVER',notes:'Fixture handover',scanned:identity.imei1});assert.equal(await stock(),0);
  assert.equal((await get('service')).cases.find(r=>r.id===service.id).events.length,5);
 });
 await check('returned commission is flagged for recovery and physical return requires matching device before restoring one piece',async()=>{
  await action('request-return',{notes:'Fixture return'});assert.equal((await get('commissions')).rows.find(r=>r.order_id===order.id).state,'RECOVERY_DUE');
  await action('receive-return',{condition:'RESELLABLE',notes:'Fixture checked',deviceScans:{[phone.id]:'wrong'}},400);assert.equal(await stock(),0);
  await action('receive-return',{condition:'RESELLABLE',notes:'Fixture checked',deviceScans:{[phone.id]:identity.serial}});assert.equal(await stock(),1);
  assert.equal((await get('service')).rows.find(r=>r.id===warranty.id).status,'VOID');
  const recovery={orderId:order.id,notes:'Fixture cash recovery',requestKey:randomUUID()};await ops('recover-commission',recovery);await ops('recover-commission',recovery);assert.equal((await get('commissions')).rows.find(r=>r.order_id===order.id).state,'RECOVERED');
 });
 await check('overdue alerts preserve assignee and follow-up and reject cross-branch access',async()=>{
  const body={...create(),shippingTotal:20,expectedTotal:120};const draft=(await request('/api/sales-portal',body,201,'POST',sellerCookie)).data;
  await database.query("UPDATE online_orders SET status_changed_at=now()-interval '3 days' WHERE id=$1",[draft.id]);
  const alerts=await get('alerts');assert.ok(alerts.rows.some(r=>r.id===draft.id));
  await ops('followup',{orderId:draft.id,assigneeId:sellerId,nextAt:new Date(Date.now()+3600000).toISOString(),notes:'Fixture call customer'});
  assert.equal((await get('alerts')).rows.find(r=>r.id===draft.id).assignee_id,sellerId);
  await request('/api/operations?tab=alerts&branchId='+main.id,undefined,403,'GET',foreignCookie);
  await ops('alert-settings',{draft_hours:0,prepare_hours:48,shipping_hours:72,return_hours:48},400);
 });
 await check('supervisor preset is branch-scoped and cannot enumerate users, administer credentials or access other branches',async()=>{
  const username='supervisor_'+suffix,password=randomBytes(20).toString('hex');
  const user=(await request('/api/users',{username,password,displayName:'Fixture supervisor',branchId:main.id,rolePreset:'SUPERVISOR'},201)).data;
  const cookie=(await request('/api/auth/login',{username,password})).response.headers.get('set-cookie').split(';')[0];
  const actor=(await request('/api/me',undefined,200,'GET',cookie)).data.actor;
  assert.equal(actor.branchId,main.id);for(const denied of ['system.admin','users.view','users.manage','backend.backup','online.commissions'])assert.ok(!actor.permissions.includes(denied));
  assert.ok(actor.permissions.includes('online.couriers'));assert.ok(actor.permissions.includes('devices.inspect'));
  await request('/api/users',undefined,403,'GET',cookie);assert.ok((await request('/api/shifts/active',undefined,200,'GET',cookie)).data.shifts.every(s=>s.userId===user.id));
  await request('/api/online?branchId='+other.id,undefined,403,'GET',cookie);
  const couriers=(await request('/api/online',undefined,200,'GET',cookie)).data.couriers;assert.ok(couriers.some(c=>c.provider_code==='TURBO'&&c.branch_id===main.id));
  await request('/api/online/couriers',{branchId:main.id,name:'Fixture supervisor courier',requestKey:randomUUID()},200,'POST',cookie);
 });
}
