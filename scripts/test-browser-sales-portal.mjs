import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';

const port='4351',base=`http://127.0.0.1:${port}`,runId='sales-portal-20261025',out='docs/audit/phase-closure-20261025';
const password='Browser-fixture-only-2026!',suffix=randomBytes(4).toString('hex');
const result={at:new Date().toISOString(),actualBrowserHttpAndSql:true,applicationApiResponsesMocked:false,syntheticDataOnly:true,
  providerCalls:false,shippingLocations:'Fresh synthetic database cache, not a live carrier lookup',networkFaultInjected:false,checks:[],jsErrors:[]};
let fixture,browser,db,admin,context,page,main,other,warehouse,alternate,foreignWarehouse,unit,product,alice,bob,foreign,denied,unassigned;
const check=async(name,fn)=>{try{await fn();result.checks.push({name,status:'pass'});console.log('PASS '+name);}catch(error){result.checks.push({name,status:'fail',error:error.message.slice(0,2200)});throw error;}};
async function api(ctx,path,body,expected=200,method='POST'){
 const response=await ctx.request.fetch(base+path,{method,headers:{Origin:base},data:body,timeout:12000});const data=await response.json().catch(()=>({}));assert.equal(response.status(),expected,data.error||`${method} ${path}`);return data;
}
async function user(label,branchId=main.id,permissions=['salesportal.access']){
 const username=`portal-ui-${label}-${suffix}`;const saved=await api(admin,'/api/users',{username,displayName:'Portal UI '+label,password,permissions,branchId},201);return{id:saved.id,username};
}
const body=(name,extra={})=>({requestKey:randomUUID(),warehouseId:warehouse.id,customerName:name,customerPhone:'01099900101',phone2:'01099900102',
 address:'عنوان طلب سيلز معزول',governmentId:1,areaId:10,shippingTotal:20,expectedTotal:134,items:[{productId:product.id,quantity:1}],...extra});
const count=async who=>Number((await db.query('SELECT count(*) AS n FROM online_orders WHERE sales_portal AND created_by=$1',[who.id])).rows[0].n);
const stock=async()=>Number((await db.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
const orderSection=()=>page.locator('section.card').filter({has:page.getByRole('heading',{name:'طلباتي',exact:true})});
const form=()=>page.locator('form').filter({has:page.getByRole('heading',{name:'أوردر جديد',exact:true})});
async function fillOrder(name,quantity=1){
 const f=form();await f.getByLabel(/^مخزن التجهيز/).selectOption(warehouse.id);await f.getByLabel(/^اسم العميل/).fill(name);await f.getByLabel(/^رقم التليفون/).fill('01099900101');await f.getByLabel(/^تليفون إضافي/).fill('01099900102');
 await f.getByLabel(/^المحافظة/).selectOption('1');await expect(f.getByLabel(/^المنطقة/).locator('option')).toHaveCount(2);await f.getByLabel(/^المنطقة/).selectOption('10');await f.getByLabel(/^العنوان بالتفصيل/).fill('عنوان طلب سيلز معزول');
 await expect(f.getByLabel(/^الشحن \(جنيه\)/)).toHaveValue('20');await f.getByLabel(/^بحث المنتجات/).fill(product.sku);await expect(f.locator('.portal-catalog article')).toHaveCount(1);
 await f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true}).click();await f.getByLabel('كمية '+product.name,{exact:true}).fill(String(quantity));
}
try{
 await mkdir(out+'/screenshots',{recursive:true});result.buildId=(await readFile('.next/BUILD_ID','utf8')).trim();
 fixture=spawn(process.execPath,['scripts/review-browser-fixture.mjs','--full-audit'],{env:{...process.env,AUDIT_RUN_ID:runId,BROWSER_AUDIT_PORT:port},windowsHide:true,stdio:['pipe','pipe','pipe']});
 let output='';fixture.stdout.on('data',chunk=>output=(output+chunk).slice(-8192));fixture.stderr.on('data',chunk=>output=(output+chunk).slice(-8192));const started=Date.now();while(!output.includes('READY '+base)){if(fixture.exitCode!==null||Date.now()-started>45000)throw new Error('Owned portal fixture failed to start');await new Promise(resolve=>setTimeout(resolve,100));}
 const metadata=JSON.parse(await readFile(`docs/audit/${runId}/browser-fixture.json`,'utf8'));assert.match(metadata.database,/^nexus_browser_\d{13}_[a-f0-9]{12}$/);
 process.loadEnvFile('.env.local');const url=new URL(process.env.DATABASE_URL);assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));assert.notEqual(url.pathname,'/'+metadata.database);url.pathname='/'+metadata.database;
 db=new pg.Pool({connectionString:url.toString(),connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});assert.equal((await db.query('SELECT current_database() AS n')).rows[0].n,metadata.database);
 browser=await chromium.launch({channel:'chrome',headless:true});admin=await browser.newContext();await api(admin,'/api/auth/login',{username:'admin',password});
 main=(await db.query("SELECT id FROM branches WHERE code='MAIN'")).rows[0];other=(await db.query("SELECT id FROM branches WHERE code='MAHATTA'")).rows[0];
 warehouse=(await db.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active ORDER BY (code=\'MAIN\') DESC,name LIMIT 1',[main.id])).rows[0];foreignWarehouse=(await db.query('SELECT id FROM warehouses WHERE branch_id=$1 AND active LIMIT 1',[other.id])).rows[0];
 alternate=(await db.query("INSERT INTO warehouses(branch_id,code,name) VALUES($1,$2,'مخزن سيلز بديل معزول') RETURNING id",[main.id,'PORTAL-ALT-'+suffix])).rows[0];unit=(await db.query("SELECT id FROM units WHERE code='pcs'")).rows[0];
 product=await api(admin,'/api/products',{sku:'PORTAL-UI-'+suffix,name:'صنف اختبار السيلز',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:100,cost:60,taxRate:14},201);product.sku='PORTAL-UI-'+suffix;product.name='صنف اختبار السيلز';
 await api(admin,'/api/inventory/workspace',{requestKey:randomUUID(),warehouseId:warehouse.id,productId:product.id,action:'RECEIPT',quantity:20,unitCost:60,notes:'Owned portal UI fixture'},201);
 const adminId=(await api(admin,'/api/me',undefined,200,'GET')).actor.id;
 await db.query("INSERT INTO carrier_locations(kind,parent_id,external_id,name) VALUES('government',0,1,'محافظة الاختبار'),('area',1,10,'منطقة الاختبار') ON CONFLICT(kind,parent_id,external_id) DO UPDATE SET name=EXCLUDED.name,updated_at=now()");
 await db.query('INSERT INTO shipping_rates(branch_id,government_id,area_id,amount,updated_by) VALUES($1,1,10,20,$2)',[main.id,adminId]);
 alice=await user('alice');bob=await user('bob');foreign=await user('foreign',other.id);denied=await user('denied',main.id,['dashboard.view']);unassigned=await user('unassigned',null);
 context=await browser.newContext({viewport:{width:1280,height:900},locale:'ar-EG',timezoneId:'Africa/Cairo',reducedMotion:'reduce'});context.setDefaultTimeout(10000);context.setDefaultNavigationTimeout(15000);
 await context.route('**/*',route=>{const url=new URL(route.request().url());return url.origin===base||['data:','blob:','about:'].includes(url.protocol)?route.continue():route.abort();});
 page=await context.newPage();page.on('pageerror',error=>result.jsErrors.push(error.message));
 await check('portal browser rejects invalid login and authenticates least-privilege branch sales staff through its own login form',async()=>{
   await page.goto(base+'/sales-portal');const login=page.locator('form').filter({has:page.getByRole('heading',{name:'دخول موظف السيلز',exact:true})});await expect(login).toBeVisible();await login.getByLabel(/^اسم المستخدم/).fill(alice.username);await login.getByLabel(/^كلمة المرور/).fill('Wrong-fixture-password');await login.getByRole('button',{name:'دخول',exact:true}).click();await expect(page.locator('.sales-portal > .server-error')).toContainText('بيانات الدخول غير صحيحة');
   await login.getByLabel(/^كلمة المرور/).fill(password);await login.getByRole('button',{name:'دخول',exact:true}).click();await expect(form()).toBeVisible();const me=await api(context,'/api/me',undefined,200,'GET');assert.deepEqual(me.actor.permissions,['salesportal.access']);assert.equal(me.actor.branchId,main.id);
 });
 await check('portal warehouse, product search, remove and warehouse switch controls change the real catalog without creating orders',async()=>{
   const f=form();const options=await f.getByLabel(/^مخزن التجهيز/).locator('option').evaluateAll(options=>options.map(option=>option.value));assert.ok(options.includes(warehouse.id)&&options.includes(alternate.id));assert.ok(!options.includes(foreignWarehouse.id));
   await f.getByLabel(/^بحث المنتجات/).fill(product.sku);await expect(f.locator('.portal-catalog article')).toHaveCount(1);await f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true}).click();await expect(f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true})).toBeDisabled();
   await f.getByRole('button',{name:'حذف '+product.name+' من الأوردر',exact:true}).click();await expect(f.getByLabel('كمية '+product.name,{exact:true})).toHaveCount(0);
   await f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true}).click();await f.getByLabel(/^مخزن التجهيز/).selectOption(alternate.id);await expect(f.getByLabel('كمية '+product.name,{exact:true})).toHaveCount(0);await expect(f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true})).toBeDisabled();
   await f.getByLabel(/^مخزن التجهيز/).selectOption(warehouse.id);await expect(f.locator('.portal-catalog article').getByRole('button',{name:'إضافة',exact:true})).toBeEnabled();await f.getByLabel(/^بحث المنتجات/).fill('NO-PRODUCT-'+suffix);await expect(f.locator('.portal-catalog article')).toHaveCount(0);await expect(f).toContainText('لا توجد منتجات مطابقة');assert.equal(await count(alice),0);assert.equal(await stock(),20);
 });
 await check('portal cached locations and shipping quote load through real APIs; invalid quantity prevents save; double-click persists one draft',async()=>{
   await fillOrder('عميل أوردر المتصفح',2);await form().getByRole('button',{name:'إعادة تحميل المناطق',exact:true}).click();await expect(form().getByLabel(/^المنطقة/).locator('option')).toHaveCount(2);
   const quantity=form().getByLabel('كمية '+product.name,{exact:true});await quantity.fill('0');assert.equal(await quantity.evaluate(input=>input.validity.rangeUnderflow),true);await form().getByRole('button',{name:'إرسال إلى البيك أب',exact:true}).click();assert.equal(await count(alice),0);await quantity.fill('2');
   const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/sales-portal'&&response.request().method()==='POST');await form().getByRole('button',{name:'إرسال إلى البيك أب',exact:true}).dblclick();const response=await pending,data=await response.json();assert.equal(response.status(),201,data.error);
   assert.equal(await count(alice),1);const stored=(await db.query('SELECT status,total,shipping_total,created_by,branch_id,sales_portal,delivery_details,shipping_review FROM online_orders WHERE id=$1',[data.id])).rows[0];assert.equal(stored.status,'DRAFT');assert.equal(Number(stored.total),248);assert.equal(Number(stored.shipping_total),20);assert.equal(stored.created_by,alice.id);assert.equal(stored.branch_id,main.id);assert.equal(stored.sales_portal,true);assert.equal(stored.shipping_review.exception,false);assert.equal(stored.delivery_details.areaId,10);assert.equal(await stock(),20);
   await page.reload();await expect(orderSection()).toContainText(data.orderNumber);await expect(form().getByLabel('كمية '+product.name,{exact:true})).toHaveCount(0);
 });
 await check('portal retries an uncertain response with the same saved operation and never creates a duplicate',async()=>{
   await fillOrder('عميل إعادة المحاولة',1);let intercepted=false,firstKey;
   await page.route(base+'/api/sales-portal',async route=>{if(!intercepted&&route.request().method()==='POST'){intercepted=true;firstKey=route.request().postDataJSON().requestKey;const response=await route.fetch();assert.equal(response.status(),201);result.networkFaultInjected=true;result.transportFault='Actual successful backend response discarded once, no fabricated application response';await route.abort('failed');}else await route.continue();});
   await form().getByRole('button',{name:'إرسال إلى البيك أب',exact:true}).click();await expect(form().getByRole('button',{name:'إعادة محاولة حفظ نفس الأوردر',exact:true})).toBeVisible();assert.equal(await count(alice),2);await expect(form().getByLabel(/^اسم العميل/)).toHaveValue('عميل إعادة المحاولة');await expect(form().getByLabel(/^اسم العميل/)).toBeDisabled();
   const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/sales-portal'&&response.request().method()==='POST');await form().getByRole('button',{name:'إعادة محاولة حفظ نفس الأوردر',exact:true}).click();const response=await pending;assert.equal(response.status(),201);assert.equal(response.request().postDataJSON().requestKey,firstKey);assert.equal(await count(alice),2);assert.equal(Number((await db.query("SELECT count(*) AS n FROM online_orders WHERE customer_name='عميل إعادة المحاولة' AND created_by=$1",[alice.id])).rows[0].n),1);await page.unroute(base+'/api/sales-portal');
 });
 await check('portal permission, branch, ownership and malformed location requests reject or remain scoped without business writes',async()=>{
   const before=await count(alice);await api(context,'/api/sales-portal',body('Foreign forbidden',{warehouseId:foreignWarehouse.id}),403);await api(context,'/api/sales-portal?warehouseId='+foreignWarehouse.id,undefined,400,'GET');await api(context,`/api/sales-portal/shipping?warehouseId=${foreignWarehouse.id}&governmentId=1&areaId=10`,undefined,403,'GET');await api(context,'/api/sales-portal/locations?government=bad',undefined,400,'GET');await api(context,'/api/sales-portal',body('Bad location',{areaId:9999}),400);await api(context,'/api/online',undefined,403,'GET');assert.equal(await count(alice),before);
   for(const user of [denied,unassigned]){const c=await browser.newContext();await api(c,'/api/auth/login',{username:user.username,password});await api(c,'/api/sales-portal',undefined,403,'GET');await api(c,'/api/sales-portal',body('Denied portal'),403);await c.close();}
   const bobContext=await browser.newContext();await api(bobContext,'/api/auth/login',{username:bob.username,password});for(let i=0;i<2;i++)await api(bobContext,'/api/sales-portal',body('طلب موظف آخر '+i),201);await bobContext.close();
   await db.query("INSERT INTO online_orders(branch_id,warehouse_id,customer_name,customer_phone,address,delivery_mode,sales_portal,created_by,total) VALUES($1,$2,'Foreign secret order','01099900103','Foreign fixture','DELIVERY',true,$3,999)",[other.id,foreignWarehouse.id,foreign.id]);
   const listing=await api(context,'/api/sales-portal?userId='+bob.id+'&branchId='+other.id,undefined,200,'GET');const expectedIds=(await db.query('SELECT id FROM online_orders WHERE created_by=$1 AND sales_portal',[alice.id])).rows.map(row=>row.id).sort();assert.deepEqual(listing.orders.map(row=>row.id).sort(),expectedIds);assert.equal(listing.summary.total,2);
 });
 await check('portal actual status filters and pagination match only the current sellers persisted orders',async()=>{
   const seeded=[];for(let index=0;index<21;index++)seeded.push(await api(context,'/api/sales-portal',body('طلب ترقيم '+index),201));
   await api(admin,'/api/online/'+seeded[0].id,{requestKey:randomUUID(),version:seeded[0].version,action:'cancel',notes:'Owned fixture filter cancellation'});
   let preparing=await api(admin,'/api/online/'+seeded[1].id,{requestKey:randomUUID(),version:seeded[1].version,action:'confirm'});await api(admin,'/api/online/'+seeded[1].id,{requestKey:randomUUID(),version:preparing.version,action:'prepare'});
   await page.reload();await expect(orderSection().locator('tbody tr')).toHaveCount(20);await expect(orderSection()).not.toContainText('Foreign secret order');await expect(orderSection()).not.toContainText('طلب موظف آخر');
   await orderSection().getByRole('button',{name:'التالي',exact:true}).click();await expect(orderSection().getByText('صفحة 2',{exact:true})).toBeVisible();await expect(orderSection().locator('tbody tr')).toHaveCount(3);await expect(orderSection().getByRole('button',{name:'التالي',exact:true})).toBeDisabled();
   await orderSection().getByRole('button',{name:'السابق',exact:true}).click();await expect(orderSection().getByText('صفحة 1',{exact:true})).toBeVisible();await orderSection().getByLabel(/^تصفية الحالة/).selectOption('CANCELLED');await expect(orderSection().locator('tbody tr')).toHaveCount(1);await expect(orderSection()).toContainText(seeded[0].orderNumber);
   await page.locator('.sales-portal-summary').getByRole('button',{name:/قيد التجهيز/}).click();await expect(orderSection().locator('tbody tr')).toHaveCount(1);await expect(orderSection()).toContainText(seeded[1].orderNumber);
   const dbSummary=(await db.query("SELECT count(*)::int AS total,count(*) FILTER(WHERE status IN('CONFIRMED','PREPARED','ASSIGNED'))::int AS preparing,count(*) FILTER(WHERE status='CANCELLED')::int AS cancelled FROM online_orders WHERE created_by=$1 AND sales_portal",[alice.id])).rows[0];assert.deepEqual(dbSummary,{total:23,preparing:1,cancelled:1});const live=await api(context,'/api/sales-portal?ordersOnly=1',undefined,200,'GET');assert.equal(live.summary.total,23);assert.equal(live.summary.preparing,1);assert.equal(live.summary.cancelled,1);
 });
 await check('portal theme survives reload and logout revokes the actual session and hides order data',async()=>{
   const before=await page.evaluate(()=>document.documentElement.dataset.theme);await page.getByRole('button',{name:before==='dark'?'فاتح':'داكن',exact:true}).click();const after=await page.evaluate(()=>document.documentElement.dataset.theme);assert.notEqual(after,before);await page.reload();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),after);
   await page.getByRole('button',{name:'خروج',exact:true}).click();await expect(page.getByRole('heading',{name:'دخول موظف السيلز',exact:true})).toBeVisible();assert.equal((await context.request.get(base+'/api/me')).status(),401);await expect(page.getByRole('heading',{name:'طلباتي',exact:true})).toHaveCount(0);
 });
 await check('portal browser has no uncaught JavaScript errors or queued customer messages',async()=>{
   assert.deepEqual(result.jsErrors,[]);assert.equal(Number((await db.query('SELECT count(*) AS n FROM customer_message_outbox')).rows[0].n),0);assert.equal(Number((await db.query('SELECT count(*) AS n FROM carrier_shipments')).rows[0].n),0);await page.screenshot({path:out+'/screenshots/sales-portal-completion.png',animations:'disabled',timeout:3000});
 });
}catch(error){console.error(error.message.slice(0,2200));if(!result.checks.some(row=>row.status==='fail'))result.checks.push({name:'sales portal browser harness',status:'fail',error:error.message.slice(0,2200)});if(page)await page.screenshot({path:out+'/screenshots/sales-portal-failure.png',animations:'disabled',timeout:2000}).catch(()=>{});}
finally{if(browser)await browser.close();if(db)await db.end();if(fixture&&fixture.exitCode===null){const ended=once(fixture,'exit');fixture.stdin.write('stop\n');await ended;result.ownedFixtureRemoved=fixture.exitCode===0;}await writeFile(out+'/sales-portal-browser.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:result.checks.filter(row=>row.status==='pass').length,failed:result.checks.filter(row=>row.status==='fail').length,ownedFixtureRemoved:result.ownedFixtureRemoved}));if(result.checks.some(row=>row.status==='fail')||!result.ownedFixtureRemoved)process.exitCode=1;}
