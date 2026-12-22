// Real browser -> application API -> disposable PostgreSQL, without mocked app APIs.
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';

const runId=process.env.AUDIT_RUN_ID||'full-20261024';
assert.match(runId,/^[a-z0-9][a-z0-9-]{0,80}$/,'Use a plain audit run name.');
const out=`docs/audit/${runId}`, base='http://127.0.0.1:4338';
const journeysOnly=process.argv.includes('--journeys-only');
const evidenceFile=journeysOnly?'browser-playwright-journeys.json':'browser-playwright-results.json';
await mkdir(`${out}/screenshots`,{recursive:true});
let fixture, browser, db;
const result={at:new Date().toISOString(),realApiAndDatabase:true,applicationApisMocked:false,syntheticDataOnly:true,providerCalls:false,checks:[],menu:[],pages:[],responsive:[],jsErrors:[],consoleErrors:[],networkErrors:[],httpErrors:[],observedApis:{}};
const password='Browser-fixture-only-2026!';
async function check(name,fn){try{await fn();result.checks.push({name,status:'pass'});console.log('PASS '+name);}catch(error){result.checks.push({name,status:'fail',error:error.message.slice(0,1200)});console.log('FAIL '+name+': '+error.message.slice(0,400));}}
async function save(){await writeFile(`${out}/${evidenceFile}`,JSON.stringify(result,null,2)+'\n');}
async function context(){
 const context=await browser.newContext({viewport:{width:1280,height:900},locale:'ar-EG',timezoneId:'Africa/Cairo',acceptDownloads:true});
 await context.route('**/*',route=>{const url=new URL(route.request().url());return url.origin===base||['data:','blob:','about:'].includes(url.protocol)?route.continue():route.abort();});
 context.on('response',response=>{
  const {pathname,origin}=new URL(response.url());
  if(origin!==base)return;
  if(response.status()>=400)result.httpErrors.push({path:pathname,status:response.status()});
  if(pathname.startsWith('/api/')&&response.ok()){
   const key=response.request().method()+' '+pathname;
   result.observedApis[key]=(result.observedApis[key]||0)+1;
  }
 });
 context.on('requestfailed',req=>{
  const {origin,pathname}=new URL(req.url());
  if(origin===base&&req.failure()?.errorText!=='net::ERR_ABORTED')result.networkErrors.push({path:pathname,error:req.failure()?.errorText});
 });
 context.on('console',msg=>{if(msg.type()==='error')result.consoleErrors.push({type:msg.type(),source:new URL(msg.page()?.url()||base).pathname});});
 return context;
}
async function pageFor(context){const page=await context.newPage();page.on('pageerror',error=>result.jsErrors.push({url:page.url(),message:error.message}));page.on('dialog',async dialog=>{if(dialog.type()==='confirm'&&/إقفال الوردية|Close this shift/.test(dialog.message()))await dialog.accept();else await dialog.dismiss();});return page;}
async function login(page,username){await page.goto(base+'/login');await page.getByLabel('اسم المستخدم أو البريد',{exact:true}).fill(username);await page.getByLabel('كلمة المرور',{exact:true}).fill(password);await page.getByRole('button',{name:'دخول النظام',exact:true}).click();await expect(page.locator('.workspace')).toBeVisible({timeout:15000});}
async function workspace(page,path){
 await page.goto(base+path);
 await page.locator('.workspace').waitFor({state:'visible',timeout:15000});
 await page.waitForFunction(()=>{const root=document.querySelector('.workspace');return root&&root.innerText.trim().length>10&&!/جارٍ (?:تحميل|التحميل|تجهيز)|Loading…/.test(root.innerText)&&!Array.from(root.querySelectorAll('[aria-busy="true"]')).some(el=>el.getBoundingClientRect().height>0);},undefined,{timeout:15000});
}
async function closeOwnShift(page){
 const active=(await db.query("SELECT s.id,s.expected_cash FROM shifts s JOIN users u ON u.id=s.user_id WHERE u.username='qa_cashier' AND s.status='OPEN'")).rows[0];
 if(!active)return;
 await workspace(page,'/?tab=shift-close');
 await page.getByLabel('النقدية المعدودة فعليًا',{exact:true}).fill(active.expected_cash);
 await page.getByRole('checkbox',{name:'فتح نافذة الطباعة عند إقفال الوردية',exact:true}).uncheck();
 await page.getByRole('button',{name:'إقفال الوردية وإصدار التقرير',exact:true}).click();
 await expect(page.getByText('تم إقفال الوردية وحفظ تقريرها. يمكن إعادة طباعته من السجل.',{exact:true})).toBeVisible();
 const closed=(await db.query('SELECT status,expected_cash,actual_cash,variance FROM shifts WHERE id=$1',[active.id])).rows[0];
 assert.equal(closed.status,'CLOSED');assert.equal(Number(closed.actual_cash),Number(active.expected_cash));assert.equal(Number(closed.variance),0);
}

try{
 if(!process.argv.includes('--reuse-fixture')){
  fixture=spawn(process.execPath,['scripts/review-browser-fixture.mjs','--full-audit'],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='';fixture.stdout.on('data',chunk=>output+=chunk);fixture.stderr.on('data',chunk=>output+=chunk);
  await new Promise((resolve,reject)=>{const interval=setInterval(()=>{if(output.includes('READY http://127.0.0.1:4338')){clearInterval(interval);resolve();}else if(fixture.exitCode!==null){clearInterval(interval);reject(new Error('Owned browser fixture did not start'));}},100);setTimeout(()=>{clearInterval(interval);reject(new Error('Fixture readiness timed out'));},20000).unref();});
 }
 const metadata=JSON.parse(await readFile(`${out}/browser-fixture.json`,'utf8'));
 assert.match(metadata.database,/^zain_browser_\d{13}_[a-f0-9]{12}$/);
 process.loadEnvFile('.env.local');const url=new URL(process.env.DATABASE_URL);
 assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));assert.notEqual(url.pathname,'/'+metadata.database);url.pathname='/'+metadata.database;
 db=new pg.Pool({connectionString:url.toString()});assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,metadata.database);
 browser=await chromium.launch({channel:'chrome',headless:true});
 const adminContext=await context(), admin=await pageFor(adminContext);
 await check('admin login, Arabic customer create/edit/cancel/refresh and CSV reflect persisted SQL rows',async()=>{
  await login(admin,'admin');await workspace(admin,'/?tab=customer-list');
  const code='AUDIT-PW-'+randomBytes(3).toString('hex');
  await admin.getByRole('button',{name:'إضافة',exact:true}).click();await admin.getByLabel('الكود',{exact:true}).fill(code);await admin.getByLabel('الاسم',{exact:true}).fill('عميل اختبار آلي');await admin.getByLabel('الهاتف',{exact:true}).fill('+201000000000');await admin.getByRole('button',{name:'حفظ',exact:true}).click();await expect(admin.getByText('تم الحفظ.',{exact:true})).toBeVisible();
  await admin.reload();const row=admin.getByRole('row').filter({hasText:code});await expect(row).toBeVisible();await row.getByRole('button',{name:'تعديل',exact:true}).click();await admin.getByLabel('الاسم',{exact:true}).fill('عميل اختبار آلي — معدل');await admin.getByRole('button',{name:'حفظ',exact:true}).click();await expect(admin.getByText('تم الحفظ.',{exact:true})).toBeVisible();
  await row.getByRole('button',{name:'تعديل',exact:true}).click();await admin.getByLabel('الاسم',{exact:true}).fill('تغيير ملغى');await admin.getByRole('button',{name:'إلغاء',exact:true}).click();await admin.reload();await expect(admin.getByText('عميل اختبار آلي — معدل',{exact:true})).toBeVisible();
  assert.equal((await db.query('SELECT name FROM customers WHERE code=$1',[code])).rows[0].name,'عميل اختبار آلي — معدل');
  const pending=admin.waitForEvent('download');await admin.getByRole('button',{name:'تصدير الصفحة CSV',exact:true}).click();const download=await pending;const text=await readFile(await download.path(),'utf8');assert.ok(text.includes(code)&&text.includes('عميل اختبار آلي — معدل'));
 });
 const viewerContext=await context(),viewer=await pageFor(viewerContext);
 await check('viewer direct protected workspaces deny access and forbidden navigation is absent',async()=>{
  await login(viewer,'qa_viewer');await workspace(viewer,'/?tab=pos-new');await expect(viewer.getByRole('heading',{name:'ليس لديك صلاحية لهذه الشاشة',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'إتمام البيع',exact:true})).toHaveCount(0);
  await viewer.getByRole('button',{name:'بحث في كل القوائم',exact:true}).click();await viewer.getByRole('textbox',{name:'بحث في كل القوائم',exact:true}).fill('شاشة بيع جديدة');await expect(viewer.getByText('لا توجد عناصر مطابقة',{exact:true})).toBeVisible();await viewer.keyboard.press('Escape');
  await workspace(viewer,'/?tab=hr-checkin');await expect(viewer.getByRole('heading',{name:'ليس لديك صلاحية لهذه الشاشة',exact:true})).toBeVisible();
 });
 const cashContext=await context(),cashier=await pageFor(cashContext);
 await check('cashier opens shift, sells two units, persists payment/stock, closes with zero variance and saved report',async()=>{
  await login(cashier,'qa_cashier');await closeOwnShift(cashier);
  await workspace(cashier,'/?tab=shift-open');await cashier.getByLabel('رصيد الافتتاح',{exact:true}).fill('100');await cashier.getByRole('button',{name:'فتح الوردية',exact:true}).click();await expect(cashier.getByText('تم فتح ورديتك. ستظهر لباقي المستخدمين تلقائيًا.',{exact:false})).toBeVisible();
  const before=(await db.query("SELECT b.quantity FROM inventory_balances b JOIN products p ON p.id=b.product_id WHERE p.sku='TEST-ITEM-001' ORDER BY b.quantity DESC LIMIT 1")).rows[0].quantity;
  const saleCount=Number((await db.query('SELECT COUNT(*) AS n FROM sales')).rows[0].n);
  if(await cashier.locator('html').getAttribute('data-theme')!=='light'){
   const themeSaved=cashier.waitForResponse(response=>response.url().endsWith('/api/preferences')&&response.request().method()==='PATCH'&&response.request().postDataJSON()?.theme==='light'&&response.ok());
   await cashier.getByRole('button',{name:'تبديل الوضع',exact:true}).click();await themeSaved;
  }
  await workspace(cashier,'/?tab=pos-new');await cashier.getByRole('button',{name:'إضافة Test Item 001 إلى السلة',exact:true}).click();await cashier.getByRole('button',{name:'زيادة الكمية',exact:true}).click();await cashier.getByLabel('المبلغ المستلم',{exact:true}).fill('228');await cashier.getByRole('button',{name:'إتمام البيع',exact:true}).click();await expect(cashier.getByText('تم حفظ الفاتورة بنجاح',{exact:true})).toBeVisible();
  const stored=(await db.query('SELECT s.id,s.total,(SELECT SUM(p.amount) FROM sale_payments p WHERE p.sale_id=s.id) AS paid FROM sales s ORDER BY s.created_at DESC LIMIT 1')).rows[0];assert.equal(Number(stored.total),228);assert.equal(Number(stored.paid),228);assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM sales')).rows[0].n),saleCount+1);
  const after=(await db.query("SELECT b.quantity FROM inventory_balances b JOIN products p ON p.id=b.product_id WHERE p.sku='TEST-ITEM-001' ORDER BY b.quantity DESC LIMIT 1")).rows[0].quantity;assert.equal(Number(after),Number(before)-2);
  const ink=await cashier.locator('.a4-doc-type').evaluate(el=>getComputedStyle(el).color);result.receiptInk=ink;
  const channels=ink.match(/[\d.]+/g).slice(0,3).map(Number).map(value=>{const c=value/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;});
  result.receiptContrast=1.05/(0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2]+0.05);assert.ok(result.receiptContrast>=4.5,'Invoice label must remain readable on white paper in light mode');
  await cashier.screenshot({path:`${out}/screenshots/playwright-receipt.png`});await cashier.getByRole('button',{name:'إغلاق نافذة الطباعة',exact:true}).click();await cashier.reload();await expect(cashier.getByRole('button',{name:'إضافة Test Item 001 إلى السلة',exact:true})).toBeVisible();await closeOwnShift(cashier);
  await cashier.reload();await expect(cashier.getByRole('button',{name:'عرض وطباعة',exact:true}).first()).toBeVisible();
 });
 await check('inventory and accountant fixture roles log in with appropriate allowed and denied workspaces',async()=>{
  for(const [username,allowed,denied] of [['qa_inventory','stock-balance','pos-new'],['qa_accountant','finance-pnl','hr-checkin']]){
   const ctx=await context(),page=await pageFor(ctx);await login(page,username);await workspace(page,'/?tab='+allowed);assert.ok(!(await page.locator('.workspace').innerText()).includes('ليس لديك صلاحية'));await workspace(page,'/?tab='+denied);await expect(page.getByRole('heading',{name:'ليس لديك صلاحية لهذه الشاشة',exact:true})).toBeVisible();await ctx.close();
  }
 });
 const inventory=JSON.parse(await readFile(`${out}/inventory.json`,'utf8'));
 if(!journeysOnly){
 for(const item of inventory.menuLeaves){
  try{
   if(item.url==='/backend'){await admin.goto(base+'/backend');await expect(admin.locator('body')).not.toContainText('Application error');await admin.getByRole('heading').first().waitFor();}
   else await workspace(admin,item.url);
   const data=await admin.evaluate(()=>{const root=document.querySelector('.workspace')||document.body;return {headings:Array.from(root.querySelectorAll('h1,h2,h3')).map(el=>el.innerText).slice(0,5),errors:Array.from(root.querySelectorAll('.server-error')).map(el=>el.innerText),width:document.documentElement.scrollWidth,viewport:innerWidth};});
   result.menu.push({id:item.id,url:item.url,family:item.family,status:data.errors.length?'visible-error':'loaded',...data});
  }catch(error){result.menu.push({id:item.id,url:item.url,status:'failed',error:error.message.slice(0,300)});}
  if(result.menu.length%20===0){console.log(`MENU ${result.menu.length}/${inventory.menuLeaves.length}`);await save();}
 }
 await check('all 196 discovered menu leaves load without application errors',async()=>{assert.equal(result.menu.length,196);assert.deepEqual(result.menu.filter(row=>row.status!=='loaded'),[]);});
 await layoutChecks(admin,'rtl');
 }
 async function layoutChecks(admin,dir){
 for(const [width,height] of [[320,900],[1280,900],[1920,1080],[1440,900],[1366,768],[1024,768],[768,1024],[390,844],[360,800]]){
  await admin.setViewportSize({width,height});
  for(const id of ['dashboard','pos-new','customer-list','stock-balance','report-margin','settings-account']){
   try{
    await workspace(admin,'/?tab='+id);
    const dimensions=await admin.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,direction:document.documentElement.dir}));
    const ok=dimensions.width<=dimensions.viewport&&dimensions.direction===dir;
    result.responsive.push({id,dir,height,...dimensions,status:ok?'pass':'layout-error'});
    if(!ok)await admin.screenshot({path:`${out}/screenshots/${id}-${dir}-${width}.png`});
   }catch(error){result.responsive.push({id,dir,width,height,status:'failed',error:error.message.slice(0,200)});}
  }
 }
 await check(dir+' desktop, tablet and mobile workspaces have correct direction and no page overflow',async()=>assert.deepEqual(result.responsive.filter(row=>row.dir===dir&&row.status!=='pass'),[]));
 }
 await admin.setViewportSize({width:1280,height:900});await workspace(admin,'/?tab=finance-pnl');await expect(admin.getByRole('heading',{name:'أرصدة الإيرادات والمصروفات من القيود المرحّلة',exact:true})).toBeVisible();
 await check('profit-and-loss navigation requests only revenue/expense balances',async()=>{const rows=await admin.locator('.workspace tbody tr').allTextContents();assert.ok(rows.every(row=>!row.includes('ASSET')&&!row.includes('LIABILITY')));});
 await check('English language persists after confirmed preference save and refresh with LTR document direction',async()=>{
  const saved=admin.waitForResponse(response=>response.url().endsWith('/api/preferences')&&response.request().method()==='PATCH'&&response.request().postDataJSON()?.language==='en'&&response.ok());
  await admin.getByRole('button',{name:'التبديل إلى الإنجليزية',exact:true}).click();await expect(admin.getByRole('button',{name:'Switch to Arabic',exact:true})).toBeVisible();await saved;await admin.reload();await expect(admin.getByRole('button',{name:'Switch to Arabic',exact:true})).toBeVisible();assert.equal(await admin.locator('html').getAttribute('dir'),'ltr');
 });
 await admin.screenshot({path:`${out}/screenshots/final-report-desktop.png`});
 if(!journeysOnly)await layoutChecks(admin,'ltr');
 const publicContext=await context(),publicPage=await pageFor(publicContext);
 for(const entry of inventory.pages){
  const path=entry.route.replace('[token]','00000000-0000-4000-8000-000000000000').replace('[id]','00000000-0000-4000-8000-000000000000');
  try{const response=await publicPage.goto(base+path);await publicPage.locator('body').waitFor();const text=await publicPage.locator('body').innerText();assert.ok(!/Application error|Internal Server Error/.test(text));result.pages.push({route:entry.route,status:'loaded',http:response?.status(),verification:/\[/.test(entry.route)?'missing-record/auth state only':'public or auth-required state'});}catch(error){result.pages.push({route:entry.route,status:'failed',error:error.message.slice(0,200)});}
 }
 await check('all 15 page routes render a public/auth/missing-record state without application failure',async()=>assert.deepEqual(result.pages.filter(row=>row.status==='failed'),[]));
 await check('public reservation persists and exposes its real tracking link and copy confirmation',async()=>{
  const guest='حجز اختبار آلي '+randomBytes(3).toString('hex');await publicPage.goto(base+'/book');await publicPage.getByLabel('الاسم',{exact:true}).fill(guest);await publicPage.getByLabel('الهاتف الدولي',{exact:true}).fill('+201000000000');const when=new Date(Date.now()+48*3600000);const local=new Date(when.getTime()-when.getTimezoneOffset()*60000).toISOString().slice(0,16);await publicPage.getByLabel('موعد الحجز — بتوقيت جهازك',{exact:true}).fill(local);await publicPage.getByRole('button',{name:'إرسال طلب الحجز',exact:true}).click();await expect(publicPage.getByRole('heading',{name:'وصلنا طلبك',exact:true})).toBeVisible();const link=await publicPage.getByLabel('رابط متابعة الحجز',{exact:true}).inputValue();assert.ok(link.startsWith(base+'/reservation/'));assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM reservations WHERE guest_name=$1',[guest])).rows[0].n),1);await publicPage.getByRole('button',{name:'نسخ رابط المتابعة',exact:true}).click();await expect(publicPage.getByRole('button',{name:'تم نسخ الرابط',exact:true})).toBeVisible();await publicPage.goto(link);await expect(publicPage.getByText('طلبك بانتظار تأكيد الموظف',{exact:true})).toBeVisible();await publicPage.getByRole('button',{name:'إلغاء الحجز',exact:true}).click();await publicPage.getByRole('button',{name:'الاحتفاظ بالحجز',exact:true}).click();assert.equal((await db.query('SELECT status FROM reservations WHERE guest_name=$1',[guest])).rows[0].status,'PENDING');await publicPage.getByRole('button',{name:'إلغاء الحجز',exact:true}).click();await publicPage.getByRole('button',{name:'تأكيد إلغاء الحجز',exact:true}).click();await expect(publicPage.getByText('أُلغي الحجز',{exact:true})).toBeVisible();assert.equal((await db.query('SELECT status FROM reservations WHERE guest_name=$1',[guest])).rows[0].status,'CANCELLED');
 });
 await check('authenticated customer fixture reads real purchase history and persists a real review; OTP delivery is separate',async()=>{
  const customer=(await db.query("SELECT id,phone_normalized FROM customers WHERE code LIKE 'AUDIT-PW-%' ORDER BY created_at DESC LIMIT 1")).rows[0];
  const sale=(await db.query('SELECT id FROM sales ORDER BY created_at DESC LIMIT 1')).rows[0];
  // Fixture association and session creation are declared setup, not a claim of OTP delivery.
  await db.query('UPDATE sales SET customer_id=$1 WHERE id=$2',[customer.id,sale.id]);
  const identity=(await db.query('INSERT INTO customer_identities(phone_normalized) VALUES($1) ON CONFLICT(phone_normalized) DO UPDATE SET verified_at=now() RETURNING id',[customer.phone_normalized])).rows[0];const token=randomBytes(32).toString('base64url');await db.query("INSERT INTO customer_sessions(identity_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[identity.id,createHash('sha256').update('customer-session:'+token).digest('hex')]);
  await publicContext.addCookies([{name:'gerges_customer',value:token,url:base,httpOnly:true,sameSite:'Lax'}]);await publicPage.goto(base+'/customer');await expect(publicPage.getByRole('heading',{name:'طلباتي وفواتيري',exact:true})).toBeVisible();await publicPage.locator('summary').filter({hasText:'قيّم الفاتورة'}).first().click();await publicPage.getByLabel('ملاحظتك (اختياري)',{exact:true}).first().fill('تقييم اختبار آلي محفوظ');await publicPage.getByRole('button',{name:'إرسال للمراجعة',exact:true}).click();await expect(publicPage.getByText('تم حفظ طلبك بنجاح.',{exact:true})).toBeVisible();assert.equal(Number((await db.query("SELECT COUNT(*) AS n FROM customer_reviews WHERE sale_id=$1 AND comment='تقييم اختبار آلي محفوظ'",[sale.id])).rows[0].n),1);await publicPage.reload();await expect(publicPage.locator('tbody')).toContainText('تم إرسال التقييم');
  await publicPage.locator(`a[href='/customer/receipt/${sale.id}']`).click();await expect(publicPage.getByRole('heading',{name:'تفاصيل مشترياتك',exact:true})).toBeVisible();await expect(publicPage.locator('body')).toContainText('Test Item 001');
  await publicPage.goto(base+'/reviews');await expect(publicPage.getByText('تقييم اختبار آلي محفوظ',{exact:true})).toHaveCount(0);
  await admin.goto(base+'/manage/customer-reviews');const review=admin.locator('article').filter({hasText:'تقييم اختبار آلي محفوظ'});await review.getByRole('button',{name:'موافقة ونشر',exact:true}).click();await expect(admin.getByText('تمت الموافقة على التقييم ونشره.',{exact:true})).toBeVisible();assert.equal((await db.query('SELECT status FROM customer_reviews WHERE sale_id=$1',[sale.id])).rows[0].status,'APPROVED');await publicPage.goto(base+'/reviews');await expect(publicPage.getByText('تقييم اختبار آلي محفوظ',{exact:true})).toBeVisible();
 });
 await check('no HTTP 5xx in browser journeys',async()=>assert.deepEqual(result.httpErrors.filter(row=>row.status>=500),[]));
 await check('no uncaught JavaScript errors occurred in tested browser journeys',async()=>assert.deepEqual(result.jsErrors,[]));
}catch(error){result.checks.push({name:'browser audit setup/run',status:'fail',error:error.message.slice(0,1500)});console.error(error.message);}
finally{
 await browser?.close();await db?.end();
 if(fixture&&fixture.exitCode===null){const ended=once(fixture,'exit');fixture.stdin.write('stop\n');await ended;result.ownedFixtureRemoved=fixture.exitCode===0;}
 await save();console.log(JSON.stringify({passed:result.checks.filter(row=>row.status==='pass').length,failed:result.checks.filter(row=>row.status==='fail').length,menu:result.menu.length,pages:result.pages.length}));
 if(result.checks.some(row=>row.status==='fail'))process.exitCode=1;
}
