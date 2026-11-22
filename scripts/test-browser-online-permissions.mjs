import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';

const port = '4345', base = `http://127.0.0.1:${port}`, runId = 'online-permission-ui-20261025';
const out = 'docs/audit/phase-closure-20261025';
const password = 'Browser-fixture-only-2026!';
const result = { at: new Date().toISOString(), actualBrowserHttpAndSql: true, applicationApisMocked: false,
  fixtureDataOnly: true, providerCalls: false, physicalPrinter: false, checks: [], jsErrors: [] };
let fixture, browser, database, page, admin, current, chain, warehouse, product, courier;
const contexts = [];
const suffix = randomBytes(4).toString('hex');
const check = async (name, operation) => {
  try { await operation(); result.checks.push({ name, status: 'pass' }); console.log('PASS ' + name); }
  catch (error) { result.checks.push({ name, status: 'fail', error: error.message.slice(0,1800) }); throw error; }
};
const request = async (context, path, body, expected = 200, method = 'POST') => {
  const response = await context.request.fetch(base + path, { method, headers: { Origin: base }, data: body, timeout: 12000 });
  const data = await response.json(); assert.equal(response.status(), expected, data.error || `${method} ${path}`); return data;
};
const stored = async id => (await database.query('SELECT status,version,notes,customer_name,sale_id FROM online_orders WHERE id=$1',[id])).rows[0];
async function openUser(code, permissions, tab = 'online-dashboard') {
  if (current) { await current.close(); current = undefined; }
  const username = `online-ui-${code}-${suffix}`;
  await request(admin, '/api/users', { username, displayName: 'Online UI ' + code, password,
    branchId: warehouse.branch_id, permissions }, 201);
  current = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', reducedMotion: 'reduce', acceptDownloads: true });
  contexts.push(current);
  await current.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === base || ['blob:','data:','about:'].includes(url.protocol) ? route.continue() : route.abort();
  });
  current.setDefaultTimeout(10000); current.setDefaultNavigationTimeout(15000);
  await request(current, '/api/auth/login', { username, password });
  page = await current.newPage(); page.on('pageerror', error => result.jsErrors.push(error.message));
  await page.goto(base + '/?tab=' + tab, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.workspace')).toBeVisible();
  if (permissions.includes('online.view')) {
    await expect(page.locator('.online-workspace')).toBeVisible();
    const count=Number((await database.query('SELECT count(*) AS n FROM online_orders WHERE branch_id=$1',[warehouse.branch_id])).rows[0].n);
    await expect(page.locator('.online-catalog tbody tr')).toHaveCount(count);
  }
}
const row = order => page.locator('.online-catalog tbody tr').filter({ hasText: order.orderNumber });
async function uiAction(order, label, extra, target) {
  await row(order).getByRole('button',{name:label,exact:true}).click();
  const form = page.locator('form').filter({has:page.getByRole('heading',{name:label,exact:true})});
  await expect(form).toBeVisible();
  if (extra) await extra(form);
  const response = page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/'+order.id&&response.request().method()==='POST');
  await form.getByRole('button',{name:'تأكيد العملية',exact:true}).click();
  const http = await response, body = await http.json(); assert.equal(http.status(),200,body.error);
  Object.assign(order,body); assert.equal((await stored(order.id)).status,target);
  await expect(row(order)).toBeVisible();
}

try {
  await mkdir(out+'/screenshots',{recursive:true});
  result.buildId = (await readFile('.next/BUILD_ID','utf8')).trim();
  fixture = spawn(process.execPath,['scripts/review-browser-fixture.mjs','--full-audit'],{env:{...process.env,BROWSER_AUDIT_PORT:port,AUDIT_RUN_ID:runId},windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='';fixture.stdout.on('data',chunk=>output=(output+chunk).slice(-8192));fixture.stderr.on('data',chunk=>output=(output+chunk).slice(-8192));
  const start=Date.now();
  while(!output.includes('READY '+base)) {
    if(fixture.exitCode!==null||Date.now()-start>45000)throw new Error('Owned UI permission fixture failed to start');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const metadata=JSON.parse(await readFile(`docs/audit/${runId}/browser-fixture.json`,'utf8'));
  assert.match(metadata.database,/^nexus_browser_\d{13}_[a-f0-9]{12}$/);
  process.loadEnvFile('.env.local');const url=new URL(process.env.DATABASE_URL);
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));assert.notEqual(url.pathname,'/'+metadata.database);url.pathname='/'+metadata.database;
  database=new pg.Pool({connectionString:url.toString(),connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});
  assert.equal((await database.query('SELECT current_database() AS n')).rows[0].n,metadata.database);
  browser=await chromium.launch({channel:'chrome',headless:true});admin=await browser.newContext();
  await request(admin,'/api/auth/login',{username:'admin',password});
  warehouse=(await database.query("SELECT w.id,w.branch_id,w.code FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE b.code='MAIN' AND w.active LIMIT 1")).rows[0];
  product=(await database.query("SELECT id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  courier=await request(admin,'/api/online/couriers',{requestKey:randomUUID(),branchId:warehouse.branch_id,name:'UI role courier',phone:'01099900010'});
  const fixtures={};
  const states=['DRAFT','CONFIRMED','PREPARED','ASSIGNED','OUT_FOR_DELIVERY','DELIVERED','RETURN_PENDING'];
  for(const [index,state] of states.entries()) {
    const order=await request(admin,'/api/online',{requestKey:randomUUID(),warehouseId:warehouse.id,customerName:'UI role '+state,
      customerPhone:'01099900011',address:'Isolated role UI address',deliveryMode:'DELIVERY',shippingTotal:0,items:[{productId:product.id,quantity:1}]},201);
    const actions=['confirm','prepare','assign','dispatch','deliver','request-return'];
    for(const action of actions.slice(0,index))Object.assign(order,await request(admin,'/api/online/'+order.id,{requestKey:randomUUID(),version:order.version,action,courierId:courier.id,notes:'Isolated UI state setup'}));
    assert.equal((await stored(order.id)).status,state);fixtures[state]=order;
  }
  const allLabels=['تعديل','تأكيد وحجز المخزون','تم التجهيز','إسناد للمندوب','إلغاء الإسناد','تسليم للمندوب وخصم المخزون','تأكيد تسليم العميل','طلب إرجاع','فحص واستلام المرتجع','إلغاء الطلب','طلب استبدال جديد','تجهيز للطباعة'];
  await check('view-only browser shows details and hides every mutating and print action',async()=>{
    await openUser('viewer',['online.view']);
    await expect(row(fixtures.DRAFT).getByRole('button',{name:'التفاصيل والسجل',exact:true})).toBeVisible();
    for(const label of allLabels)await expect(page.locator('.online-row-actions').getByRole('button',{name:label,exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'طلب جديد',exact:true})).toHaveCount(0);
    const detailsResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/'+fixtures.DRAFT.id&&response.request().method()==='GET');
    await row(fixtures.DRAFT).getByRole('button',{name:'التفاصيل والسجل',exact:true}).click();assert.equal((await detailsResponse).status(),200);
    const details=page.locator('section[aria-labelledby="online-details-title"]');await expect(details).toContainText('إنشاء الطلب');
    await details.getByRole('button',{name:'إغلاق',exact:true}).click();await expect(details).toHaveCount(0);
    await page.goto(base+'/?tab=online-couriers');
    await expect(page.getByText('ليس لديك صلاحية لهذه الشاشة',{exact:true})).toBeVisible();
    await expect(page.locator('.online-workspace')).toHaveCount(0);
  });
  await check('action permissions without online.view cannot enter the online workspace directly',async()=>{
    await openUser('no-view',['online.create','online.prepare','online.dispatch','online.deliver','online.return','online.print']);
    await expect(page.getByText('ليس لديك صلاحية لهذه الشاشة',{exact:true})).toBeVisible();
    await expect(page.locator('.online-workspace')).toHaveCount(0);
    assert.equal((await current.request.get(base+'/api/online')).status(),403);
  });
  await check('create-role browser cancels an unsaved form then creates and reloads a persisted order',async()=>{
    await openUser('create',['online.view','online.create']);
    await expect(row(fixtures.DELIVERED).getByRole('button',{name:'طلب استبدال جديد',exact:true})).toHaveCount(0);
    const count=Number((await database.query('SELECT count(*) AS n FROM online_orders')).rows[0].n);
    await page.getByRole('button',{name:'طلب جديد',exact:true}).click();
    let form=page.locator('form').filter({has:page.getByRole('heading',{name:'بيانات الطلب الجديد',exact:true})});
    await form.getByLabel(/^اسم العميل/).fill('Cancelled unsaved fixture');await form.getByRole('button',{name:'إلغاء',exact:true}).click();
    assert.equal(Number((await database.query('SELECT count(*) AS n FROM online_orders')).rows[0].n),count);
    await page.getByRole('button',{name:'طلب جديد',exact:true}).click();form=page.locator('form').filter({has:page.getByRole('heading',{name:'بيانات الطلب الجديد',exact:true})});
    await form.getByLabel(/^اسم العميل/).fill('عميل دورة الواجهة');await form.getByLabel(/^رقم الهاتف الدولي/).fill('+201099900012');
    await form.getByLabel(/^العنوان/).fill('عنوان دورة أونلاين معزولة');await form.getByLabel(/^المخزن/).selectOption(warehouse.id);await form.getByLabel(/^الصنف/).selectOption(product.id);
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online'&&response.request().method()==='POST');
    await form.getByRole('button',{name:'حفظ الطلب',exact:true}).click();const response=await pending;chain=await response.json();assert.equal(response.status(),201,chain.error);
    assert.equal((await stored(chain.id)).customer_name,'عميل دورة الواجهة');await page.reload();await expect(row(chain)).toBeVisible();
    const before=await stored(chain.id);await row(chain).getByRole('button',{name:'تعديل',exact:true}).click();
    const edit=page.locator('form').filter({has:page.getByRole('heading',{name:'تعديل الطلب',exact:true})});await edit.getByLabel(/^ملاحظات$/).fill('Unsaved edit');await edit.getByRole('button',{name:'إلغاء',exact:true}).click();
    assert.deepEqual(await stored(chain.id),before);
    await row(chain).getByRole('button',{name:'تعديل',exact:true}).click();const savedEdit=page.locator('form').filter({has:page.getByRole('heading',{name:'تعديل الطلب',exact:true})});
    await savedEdit.getByLabel(/^ملاحظات$/).fill('تعديل محفوظ من الواجهة');const pendingEdit=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/'+chain.id&&response.request().method()==='PATCH');
    await savedEdit.getByRole('button',{name:'حفظ الطلب',exact:true}).click();const edited=await pendingEdit;const editedData=await edited.json();assert.equal(edited.status(),200,editedData.error);Object.assign(chain,editedData);
    await page.reload();assert.equal((await stored(chain.id)).notes,'تعديل محفوظ من الواجهة');assert.equal((await stored(chain.id)).version,before.version+1);
  });
  await check('prepare-role browser confirms and prepares with stock reservation persisted',async()=>{
    await openUser('prepare',['online.view','online.prepare']);
    await expect(row(fixtures.CONFIRMED).getByRole('button',{name:'تم التجهيز',exact:true})).toBeVisible();
    await expect(row(fixtures.DRAFT).getByRole('button',{name:'تعديل',exact:true})).toHaveCount(0);
    await uiAction(chain,'تأكيد وحجز المخزون',undefined,'CONFIRMED');await uiAction(chain,'تم التجهيز',undefined,'PREPARED');
    assert.ok(Number((await database.query('SELECT reserved_quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].reserved_quantity)>=1);
  });
  await check('dispatch-role browser assigns, reverses assignment and dispatches exactly one unit',async()=>{
    await openUser('dispatch',['online.view','online.dispatch']);
    const before=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
    const choose=async form=>form.getByLabel(/^المندوب/).selectOption(courier.id);
    await uiAction(chain,'إسناد للمندوب',choose,'ASSIGNED');await uiAction(chain,'إلغاء الإسناد',undefined,'PREPARED');
    await uiAction(chain,'إسناد للمندوب',choose,'ASSIGNED');await uiAction(chain,'تسليم للمندوب وخصم المخزون',undefined,'OUT_FOR_DELIVERY');
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity),before-1);
  });
  await check('delivery-role browser confirms real sale and courier receivable',async()=>{
    await openUser('deliver',['online.view','online.deliver']);const before=Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance);
    await uiAction(chain,'تأكيد تسليم العميل',undefined,'DELIVERED');const saved=await stored(chain.id);assert.ok(saved.sale_id);
    const total=Number((await database.query('SELECT total FROM sales WHERE id=$1',[saved.sale_id])).rows[0].total);
    assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance),before+total);
  });
  await check('return-role browser requests and receives a return with persisted card refund and stock restoration',async()=>{
    await openUser('return',['online.view','online.return']);const before=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
    await expect(row(fixtures.DELIVERED).getByRole('button',{name:'طلب استبدال جديد',exact:true})).toHaveCount(0);
    await uiAction(chain,'طلب إرجاع',form=>form.getByLabel(/^ملاحظات \/ سبب العملية/).fill('Customer returned isolated UI order'),'RETURN_PENDING');
    await uiAction(chain,'فحص واستلام المرتجع',async form=>{await form.getByLabel(/^ملاحظات \/ سبب العملية/).fill('Inspected fixture');await form.getByLabel(/^طريقة الدفع \/ رد القيمة/).selectOption('CARD');},'RETURNED');
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity),before+1);
    const refund=(await database.query('SELECT status,refund_method,refund_total FROM returns WHERE sale_id=$1',[(await stored(chain.id)).sale_id])).rows[0];assert.equal(refund.status,'COMPLETED');assert.equal(refund.refund_method,'CARD');assert.equal(Number(refund.refund_total),114);
    await page.reload();await expect(row(chain)).toContainText('تم استلام المرتجع');
  });
  await check('finance-role browser saves an approved deduction and reloads the exact persisted balance',async()=>{
    await openUser('finance',['online.view','online.finance'],'online-settle');
    const before=Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance);
    const form=page.locator('form').filter({has:page.getByRole('button',{name:'حفظ الحركة المالية',exact:true})});
    await form.getByLabel(/^المندوب والعهدة المستحقة/).selectOption(courier.id);await form.getByLabel(/^نوع الحركة/).selectOption('DEDUCTION');
    await form.getByLabel(/^المبلغ/).fill('1');await form.getByLabel(/^سبب الحركة \/ مرجع المستند/).fill('Browser approved deduction fixture');
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/finance'&&response.request().method()==='POST');
    await form.getByRole('button',{name:'حفظ الحركة المالية',exact:true}).click();const response=await pending;const data=await response.json();assert.equal(response.status(),200,data.error);
    assert.equal(Number(data.balance),before-1);await page.reload();
    const txn=(await database.query('SELECT kind,amount,balance_after FROM online_courier_transactions WHERE id=$1',[data.id])).rows[0];
    assert.equal(txn.kind,'DEDUCTION');assert.equal(Number(txn.amount),1);assert.equal(Number(txn.balance_after),before-1);
    await expect(page.getByRole('cell',{name:'Browser approved deduction fixture',exact:true})).toBeVisible();
  });
  await check('courier-role browser creates, cancels an edit and saves a real courier update',async()=>{
    await openUser('couriers',['online.view','online.couriers'],'online-couriers');await page.getByRole('button',{name:'إضافة مندوب',exact:true}).click();
    let form=page.locator('form').filter({has:page.getByRole('button',{name:'حفظ',exact:true})});await form.getByLabel(/^الاسم/).fill('Browser created courier');await form.getByLabel(/^الهاتف/).fill('01099900015');
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/couriers'&&response.request().method()==='POST');await form.getByRole('button',{name:'حفظ',exact:true}).click();
    const response=await pending;const data=await response.json();assert.equal(response.status(),200,data.error);await page.reload();
    let courierRow=page.locator('.operations-form tbody tr').filter({hasText:'Browser created courier'});await courierRow.getByRole('button',{name:'تعديل',exact:true}).click();
    form=page.locator('form').filter({has:page.getByRole('button',{name:'حفظ',exact:true})});await form.getByLabel(/^الهاتف/).fill('01099900016');await form.getByRole('button',{name:'إلغاء',exact:true}).click();
    assert.equal((await database.query('SELECT phone FROM online_couriers WHERE id=$1',[data.id])).rows[0].phone,'01099900015');
    await courierRow.getByRole('button',{name:'تعديل',exact:true}).click();form=page.locator('form').filter({has:page.getByRole('button',{name:'حفظ',exact:true})});await form.getByLabel(/^الاسم/).fill('Browser edited courier');
    const edited=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/couriers'&&response.request().method()==='POST');await form.getByRole('button',{name:'حفظ',exact:true}).click();assert.equal((await edited).status(),200);
    await page.reload();courierRow=page.locator('.operations-form tbody tr').filter({hasText:'Browser edited courier'});await expect(courierRow).toBeVisible();assert.equal((await database.query('SELECT name FROM online_couriers WHERE id=$1',[data.id])).rows[0].name,'Browser edited courier');
  });
  await check('import-role browser downloads the real template, imports a CSV and reports duplicate failure without another order',async()=>{
    await openUser('import',['online.view','online.import'],'online-import');
    const section=page.locator('section').filter({has:page.getByRole('heading',{name:'استيراد طلبات Excel / CSV',exact:true})});
    const pendingDownload=page.waitForEvent('download');await section.getByRole('button',{name:'تنزيل القالب',exact:true}).click();const download=await pendingDownload;
    const stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const template=Buffer.concat(chunks).toString('utf8');
    const columns=['platform','order_id','branch_code','warehouse_code','customer_name','phone','address','delivery_mode','sku','quantity','shipping_total','notes'];
    assert.deepEqual(template.replace(/^\uFEFF/,'').trim().split(',').map(value=>value.replaceAll('"','')),columns);
    const reference='BROWSER-IMPORT-'+suffix;
    const values=['UI-PERMISSIONS',reference,'MAIN',warehouse.code,'عميل استيراد الواجهة','01099900017','عنوان استيراد معزول','DELIVERY','TEST-ITEM-001','1','0','Arabic CSV fixture'];
    const csv=Buffer.from('\uFEFF'+columns.join(',')+'\r\n'+values.map(value=>'"'+value.replaceAll('"','""')+'"').join(','),'utf8');
    const file={name:'online-role.csv',mimeType:'text/csv',buffer:csv};const beforeCount=Number((await database.query('SELECT count(*) AS n FROM online_orders')).rows[0].n);
    await section.locator('input[type=file]').setInputFiles(file);await expect(section.getByRole('button',{name:'تأكيد استيراد الطلبات المعروضة',exact:true})).toBeVisible();
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/import'&&response.request().method()==='POST');await section.getByRole('button',{name:'تأكيد استيراد الطلبات المعروضة',exact:true}).click();
    const response=await pending,data=await response.json();assert.equal(response.status(),201);assert.equal(data.imported,1);await page.reload();
    const imported=(await database.query('SELECT order_number,status,customer_name FROM online_orders WHERE external_reference=$1',[reference])).rows[0];assert.equal(imported.status,'DRAFT');assert.equal(imported.customer_name,'عميل استيراد الواجهة');await expect(page.locator('.online-catalog')).toContainText(imported.order_number);
    await section.locator('input[type=file]').setInputFiles(file);const retried=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online/import'&&response.request().method()==='POST');await section.getByRole('button',{name:'تأكيد استيراد الطلبات المعروضة',exact:true}).click();
    const duplicate=await retried,body=await duplicate.json();assert.equal(duplicate.status(),207);assert.equal(body.imported,0);assert.equal(body.failed,1);await expect(section).toContainText('رقم الطلب موجود بالفعل.');
    assert.equal(Number((await database.query('SELECT count(*) AS n FROM online_orders')).rows[0].n),beforeCount+1);
  });
  await check('combined create-return browser role persists a linked exchange then cancels only the replacement',async()=>{
    await openUser('exchange',['online.view','online.create','online.return']);
    const original=await stored(fixtures.DELIVERED.id),beforeStock=Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity);
    await row(fixtures.DELIVERED).getByRole('button',{name:'طلب استبدال جديد',exact:true}).click();
    const form=page.locator('form').filter({has:page.getByRole('heading',{name:'طلب استبدال مرتبط',exact:true})});await form.getByLabel(/^ملاحظات$/).fill('بديل مرتبط من الواجهة');
    const pending=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/online'&&response.request().method()==='POST');await form.getByRole('button',{name:'حفظ الطلب',exact:true}).click();
    const response=await pending,exchange=await response.json();assert.equal(response.status(),201,exchange.error);
    assert.equal((await database.query('SELECT exchange_for_id FROM online_orders WHERE id=$1',[exchange.id])).rows[0].exchange_for_id,fixtures.DELIVERED.id);
    await uiAction(exchange,'إلغاء الطلب',form=>form.getByLabel(/^ملاحظات \/ سبب العملية/).fill('Cancelled isolated replacement'),'CANCELLED');
    assert.deepEqual(await stored(fixtures.DELIVERED.id),original);assert.equal(Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,product.id])).rows[0].quantity),beforeStock);
    await page.reload();await expect(row(exchange)).toContainText('ملغي');
  });
  await check('print-role browser prepares exact order barcode, invokes browser print, and closes without writes',async()=>{
    await openUser('print',['online.view','online.print']);
    const before=await stored(chain.id);await row(chain).getByRole('button',{name:'تجهيز للطباعة',exact:true}).click();
    const host=page.locator('.online-print-host');await expect(host).toContainText(chain.orderNumber);await expect(host.locator('.online-print-order svg')).toHaveCount(1);
    await page.evaluate(()=>{window.__onlineBeforePrint=0;window.addEventListener('beforeprint',()=>window.__onlineBeforePrint++);});
    await host.getByRole('button',{name:'طباعة الكشف والباركود',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>window.__onlineBeforePrint)).toBeGreaterThan(0);
    await page.emulateMedia({media:'print'});assert.equal(await host.locator('.online-print-order').isVisible(),true);await page.emulateMedia({media:'screen'});
    await host.getByRole('button',{name:'إغلاق الطباعة',exact:true}).click();await expect(host).toHaveCount(0);assert.deepEqual(await stored(chain.id),before);
  });
  await check('online browser role journeys have no uncaught JavaScript errors or unbalanced journals',async()=>{
    assert.deepEqual(result.jsErrors,[]);assert.equal((await database.query("SELECT j.id FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING abs(sum(l.debit-l.credit))>0.0001")).rowCount,0);
    await page.screenshot({path:out+'/screenshots/online-role-completion.png',animations:'disabled',timeout:3000});
  });
} catch(error) {
  console.error(error.message.slice(0,1800));if(!result.checks.some(row=>row.status==='fail'))result.checks.push({name:'online browser harness',status:'fail',error:error.message.slice(0,1800)});
  if(page)await page.screenshot({path:out+'/screenshots/online-role-failure.png',animations:'disabled',timeout:2000}).catch(()=>{});
} finally {
  if(browser)await browser.close();if(database)await database.end();
  if(fixture&&fixture.exitCode===null){const ended=once(fixture,'exit');fixture.stdin.write('stop\n');await ended;result.ownedFixtureRemoved=fixture.exitCode===0;}
  await writeFile(out+'/permission-online-browser.json',JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({passed:result.checks.filter(row=>row.status==='pass').length,failed:result.checks.filter(row=>row.status==='fail').length,ownedFixtureRemoved:result.ownedFixtureRemoved}));
  if(result.checks.some(row=>row.status==='fail')||!result.ownedFixtureRemoved)process.exitCode=1;
}
