// Real sidebar interactions against an owned disposable database; no application API mocks.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { chromium, expect } from '@playwright/test';

const runId=process.env.AUDIT_RUN_ID||'navigation-20261025';
assert.match(runId,/^[a-z0-9][a-z0-9-]{0,80}$/);
const port=Number(process.env.BROWSER_AUDIT_PORT||4342),base=`http://127.0.0.1:${port}`;
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const out='docs/audit/phase-closure-20261025',fixtureOut=`docs/audit/${runId}`;
await mkdir(`${out}/screenshots`,{recursive:true});
// Read the repository's actual menu IDs and parent chains, rather than duplicate labels.
const menuSource=await readFile('src/features/retail/navigation.ts','utf8');
const compiled=ts.transpileModule(menuSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const onlineConfig={};new Function('exports',ts.transpileModule(await readFile('src/lib/online-config.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(onlineConfig);
const menuModule={},nodeRequire=createRequire(import.meta.url);new Function('require','exports',compiled)(name=>name==='@/lib/online-config'?onlineConfig:nodeRequire(name),menuModule);
const flat=menuModule.flatten(menuModule.menu);
const inventory=JSON.parse(await readFile('docs/audit/full-20261024/inventory.json','utf8'));
const result={at:new Date().toISOString(),buildId:(await readFile('.next/BUILD_ID','utf8')).trim(),realApiAndDatabase:true,applicationApisMocked:false,syntheticDataOnly:true,liveProviderCalls:false,checks:[],menu:[],jsErrors:[],responsive:[]};
let fixture,browser,page,admin,setupOutput='';
async function save(){await writeFile(out+'/navigation-browser.json',JSON.stringify(result,null,2)+'\n');}
async function check(name,fn){try{await fn();result.checks.push({name,status:'pass'});console.log('PASS '+name);}catch(error){result.checks.push({name,status:'fail',error:error.message.slice(0,1600)});console.error('FAIL '+name+': '+error.message.slice(0,300));if(page)await page.screenshot({path:`${out}/screenshots/navigation-failure-${result.checks.length}.png`,timeout:2500,animations:'disabled'}).catch(()=>{});}}
async function context(){const context=await browser.newContext({viewport:{width:1280,height:900},locale:'ar-EG',timezoneId:'Africa/Cairo',reducedMotion:'reduce'});await context.route('**/*',route=>{const url=new URL(route.request().url());return url.origin===base||['data:','blob:','about:'].includes(url.protocol)?route.continue():route.abort();});return context;}
async function newPage(context){const p=await context.newPage();p.setDefaultTimeout(8000);p.setDefaultNavigationTimeout(15000);p.on('pageerror',error=>result.jsErrors.push(error.message));return p;}
async function loaded(p){await expect(p.locator('.workspace')).toBeVisible();await p.waitForFunction(()=>!Array.from(document.querySelectorAll('.workspace [aria-busy="true"]')).some(el=>el.getBoundingClientRect().height>0),{timeout:12000});await expect(p.locator('.workspace')).not.toContainText('Application error');}
async function login(p,user){await p.goto(base+'/login');await p.getByLabel('اسم المستخدم أو البريد',{exact:true}).fill(user);await p.getByLabel('كلمة المرور',{exact:true}).fill('Browser-fixture-only-2026!');await p.getByRole('button',{name:'دخول النظام',exact:true}).click();await loaded(p);}
async function openSearch(p){await p.getByRole('button',{name:'بحث في كل القوائم',exact:true}).click();const drawer=p.getByRole('dialog');await expect(drawer).toBeVisible();return drawer;}
async function clickDestination(p,item){
 const node=flat.find(node=>node.id===item.id);assert.ok(node,'Missing source menu ID '+item.id);
 const drawer=await openSearch(p);await drawer.getByRole('textbox',{name:'بحث في كل القوائم',exact:true}).fill(node.node.ar);
 const parent=node.trail.at(-2);
 const root=parent?drawer.locator(`[id="nav-submenu-${parent.id}"]`):drawer.locator('.nav-scroll');
 const button=root.locator(':scope > div > .desco-nav-row-wrap > button.nav-row').filter({has:p.locator('span.nav-label').filter({hasText:new RegExp('^'+node.node.ar.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')})});
 await expect(button).toHaveCount(1);
 await button.click();
 if(item.url==='/backend'){await expect(p).toHaveURL(base+'/backend');await expect(p.locator('body')).not.toContainText('Application error');await expect(p.getByRole('heading').first()).toBeVisible();}
 else {await loaded(p);assert.equal(new URL(p.url()).searchParams.get('tab')||'dashboard',item.target);await expect(p.locator('#desco-navigation-drawer')).toHaveCount(0);
  // These real destinations intentionally open their create dialog after the catalog loads.
  // Close it through its native cancel control before attempting the next menu journey.
  if(['restaurant-order-new','restaurant-pos'].includes(item.target)){const dialog=p.getByRole('dialog',{name:'طلب مطعم جديد',exact:true});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'إغلاق النافذة',exact:true}).click();await expect(dialog).toHaveCount(0);}
 }
 return {id:item.id,target:item.target,name:node.node.ar,parent:parent?.id||null,url:new URL(p.url()).pathname+new URL(p.url()).search,status:'pass',mechanism:'actual search input and native sidebar button click'};
}

try{
 fixture=spawn(process.execPath,['scripts/review-browser-fixture.mjs','--full-audit'],{env:{...process.env,AUDIT_RUN_ID:runId,BROWSER_AUDIT_PORT:String(port)},windowsHide:true,stdio:['pipe','pipe','pipe']});
 const observe=chunk=>setupOutput=(setupOutput+chunk).slice(-8192);fixture.stdout.on('data',observe);fixture.stderr.on('data',observe);
 await new Promise((resolve,reject)=>{const start=Date.now();const timer=setInterval(()=>{if(setupOutput.includes('READY '+base)){clearInterval(timer);resolve();}else if(fixture.exitCode!==null||Date.now()-start>40000){clearInterval(timer);reject(new Error('Owned fixture failed to start: '+setupOutput.slice(-400)));}},100);});
 const metadata=JSON.parse(await readFile(fixtureOut+'/browser-fixture.json','utf8'));assert.match(metadata.database,/^nexus_browser_\d{13}_[a-f0-9]{12}$/);assert.equal(metadata.base,base);result.database=metadata.database;
 browser=await chromium.launch({channel:'chrome',headless:true});admin=await context();page=await newPage(admin);await login(page,'admin');
 await check('drawer opens with search focus, empty state, Escape close and focus restoration',async()=>{
  const opener=page.getByRole('button',{name:'بحث في كل القوائم',exact:true});const drawer=await openSearch(page);const search=drawer.getByRole('textbox',{name:'بحث في كل القوائم',exact:true});await expect(search).toBeFocused();await search.fill('ZZZ-NO-SUCH-MENU-86382');await expect(drawer.getByText('لا توجد عناصر مطابقة',{exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(drawer).toHaveCount(0);await expect(opener).toBeFocused();
 });
 await check('group disclosure and separate submenu disclosure expand and collapse actual menu content',async()=>{
  const rail=page.locator('.desco-rail-nav').getByRole('button',{name:'البيع والمبيعات',exact:true});await rail.click();const drawer=page.getByRole('dialog');await expect(drawer).toBeVisible();const submenu=drawer.getByRole('button',{name:'القوائم الفرعية: قائمة الكاشير',exact:true});const before=await submenu.getAttribute('aria-expanded');await submenu.click();assert.notEqual(await submenu.getAttribute('aria-expanded'),before);await submenu.click();assert.equal(await submenu.getAttribute('aria-expanded'),before);await page.keyboard.press('Escape');
  const all=await openSearch(page);const group=all.getByRole('button',{name:'البيع والمبيعات',exact:true});await expect(group).toHaveAttribute('aria-expanded',/true|false/);const first=await group.getAttribute('aria-expanded');await group.click();assert.notEqual(await group.getAttribute('aria-expanded'),first);await group.click();assert.equal(await group.getAttribute('aria-expanded'),first);await page.keyboard.press('Escape');
 });
 for(const item of inventory.menuLeaves){
  try{if(new URL(page.url()).pathname==='/backend'){await page.goto(base);await loaded(page);}result.menu.push(await clickDestination(page,item));}
  catch(error){result.menu.push({id:item.id,target:item.target,status:'fail',error:error.message.slice(0,1000)});console.error('MENU FAIL '+item.id+': '+error.message.slice(0,180));await page.keyboard.press('Escape').catch(()=>{});}
  if(result.menu.length%20===0){console.log(`MENU ${result.menu.length}/${inventory.menuLeaves.length}`);await save();}
 }
 await check('all 196 discovered menu destinations navigate through actual sidebar clicks',async()=>{assert.equal(result.menu.length,196);assert.deepEqual(result.menu.filter(row=>row.status!=='pass'),[]);});
 if(new URL(page.url()).pathname==='/backend'){await page.goto(base);await loaded(page);}
 await check('browser Back, Forward and reload preserve the clicked workspace without duplicate history entries',async()=>{
  const customers=inventory.menuLeaves.find(item=>item.id==='customer-list'),report=inventory.menuLeaves.find(item=>item.id==='report-daily');await clickDestination(page,customers);await clickDestination(page,report);const before=await page.evaluate(()=>history.length);await clickDestination(page,report);assert.equal(await page.evaluate(()=>history.length),before);await page.goBack();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),'customer-list');await page.goForward();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),'report-daily');await page.reload();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),'report-daily');
 });
 await check('home brand and header shortcuts navigate through their actual click handlers',async()=>{
  await page.locator('.desco-sidebar').getByRole('button',{name:'العودة إلى الرئيسية',exact:true}).click();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),null);const shortcuts=await page.locator('.desco-header-tabs button').count();result.headerShortcuts=shortcuts;assert.ok(shortcuts>0);const report=page.locator('.desco-header-tabs').getByRole('button',{name:'التقارير',exact:true});await report.click();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),'report-daily');
 });
 await check('mobile and tablet drawer entry, search click, close button and backdrop work without document overflow',async()=>{
  for(const width of [320,768]){await page.setViewportSize({width,height:900});const opener=page.getByRole('button',{name:'فتح القائمة',exact:true});await expect(opener).toBeVisible();await opener.click();let drawer=page.getByRole('dialog');await expect(drawer).toBeVisible();await drawer.getByRole('textbox',{name:'بحث في كل القوائم',exact:true}).fill('الحساب والأمان');await drawer.getByRole('button',{name:'الحساب والأمان',exact:true}).click();await loaded(page);assert.equal(new URL(page.url()).searchParams.get('tab'),'settings-account');await expect(drawer).toHaveCount(0);await opener.click();drawer=page.getByRole('dialog');await drawer.getByRole('button',{name:'إغلاق القائمة',exact:true}).click();await expect(drawer).toHaveCount(0);await opener.click();await page.locator('.desco-nav-backdrop').click({position:{x:2,y:2}});await expect(page.getByRole('dialog')).toHaveCount(0);const dimensions=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));result.responsive.push({width,...dimensions});assert.ok(dimensions.width<=dimensions.viewport);await page.screenshot({path:`${out}/screenshots/navigation-${width}.png`,animations:'disabled'});}
 });
 await page.setViewportSize({width:1280,height:900});
 await check('restricted viewer cannot find forbidden menu actions and direct protected workspace stays denied',async()=>{
  const ctx=await context(),viewer=await newPage(ctx);try{await login(viewer,'qa_viewer');const drawer=await openSearch(viewer);await drawer.getByRole('textbox',{name:'بحث في كل القوائم',exact:true}).fill('شاشة بيع جديدة');await expect(drawer.getByText('لا توجد عناصر مطابقة',{exact:true})).toBeVisible();await viewer.keyboard.press('Escape');await viewer.goto(base+'/?tab=pos-new');await loaded(viewer);await expect(viewer.getByRole('heading',{name:'ليس لديك صلاحية لهذه الشاشة',exact:true})).toBeVisible();await expect(viewer.getByRole('button',{name:'إتمام البيع',exact:true})).toHaveCount(0);await clickDestination(viewer,inventory.menuLeaves.find(item=>item.id==='report-daily'));}finally{await ctx.close();}
 });
 await check('navigation browser journeys have no uncaught JavaScript errors',async()=>assert.deepEqual(result.jsErrors,[]));
}catch(error){result.checks.push({name:'navigation setup/run',status:'fail',error:error.message.slice(0,1800)});console.error(error.message);}
finally{
 await browser?.close();
 if(fixture&&fixture.exitCode===null){const ended=once(fixture,'exit');fixture.stdin.write('stop\n');await ended;result.ownedFixtureRemoved=fixture.exitCode===0;}
 await save();console.log(JSON.stringify({passed:result.checks.filter(row=>row.status==='pass').length,failed:result.checks.filter(row=>row.status==='fail').length,menuPassed:result.menu.filter(row=>row.status==='pass').length,menuFailed:result.menu.filter(row=>row.status==='fail').length,ownedFixtureRemoved:result.ownedFixtureRemoved}));
 if(result.checks.some(row=>row.status==='fail')||!result.ownedFixtureRemoved)process.exitCode=1;
}
