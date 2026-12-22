import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';

const runId = 'catalog-inventory-20261025', out = 'docs/audit/phase-closure-20261025';
const base = 'http://127.0.0.1:4343', sku = 'UI-CATALOG-ARABIC-25';
await mkdir(`${out}/screenshots`, { recursive: true });
const result = { at: new Date().toISOString(), buildId: (await readFile('.next/BUILD_ID', 'utf8')).trim(), realApiAndDatabase: true, applicationResponsesMocked: false, liveProviderCalls: false, syntheticDataOnly: true, checks: [], jsErrors: [], networkFault: 'One inventory POST is committed by route.fetch(), then its response is deliberately lost via route.abort(). Retry uses the real API again.' };
let fixture, browser, context, page, db, productId, warehouseId, priceBranchId;
async function check(name, fn) {
  try { await fn(); result.checks.push({ name, status: 'pass' }); console.log('PASS ' + name); }
  catch (error) { result.checks.push({ name, status: 'fail', error: error.message.slice(0, 1800) }); console.error('FAIL ' + name + ': ' + error.message.slice(0, 400)); await page?.screenshot({ path: `${out}/screenshots/catalog-failure-${result.checks.length}.png`, timeout: 2000 }).catch(() => {}); }
}
async function workspace(tab) { await page.goto(base + '/?tab=' + tab); await expect(page.locator('.workspace')).toBeVisible(); }
async function posted(path, button, method = 'POST') {
  const pending = page.waitForResponse(response => new URL(response.url()).pathname === path && response.request().method() === method, { timeout: 15000 });
  await button.click(); const response = await pending; const body = await response.json(); assert.ok(response.ok(), body.error || `HTTP ${response.status()}`); return body;
}
async function stock() { return Number((await db.query('SELECT COALESCE(SUM(quantity),0) AS n FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [productId, warehouseId])).rows[0].n); }
async function productRow() { return page.locator('.product-catalog tbody tr').filter({ hasText: sku }); }
async function catalog() { await workspace('product-list'); await page.getByLabel('بحث عن منتج', { exact: true }).fill(sku); }
async function inventory() { await workspace('inventory-control'); await expect(page.getByLabel(/^المخزن/)).toBeEnabled(); await page.getByLabel(/^المخزن/).selectOption(warehouseId); await page.getByLabel(/^بحث بالاسم أو الكود/).fill(sku); await expect(page.locator('tbody tr').filter({ hasText: sku })).toBeVisible(); }
async function adjustment(action, quantity, expected, lost = false) {
  const row = page.locator('tbody tr').filter({ hasText: sku });
  await expect(row.getByRole('button', { name: action, exact: true })).toBeEnabled();
  await row.getByRole('button', { name: action, exact: true }).click();
  const form = page.locator('form'); await expect(form).toBeVisible();
  await form.getByLabel(/كمية الحركة|الرصيد الفعلي المعدود/).fill(String(quantity));
  if (await form.getByLabel(/^تكلفة وحدة المخزون/).count()) await form.getByLabel(/^تكلفة وحدة المخزون/).fill('4');
  await form.getByLabel(/^سبب التعديل/).fill('اختبار معزول — تدقيق الحركة والحفظ');
  if (lost) {
    let committed = false, committedStatus;
    const handler = async route => {
      if (route.request().method() !== 'POST' || committed) return route.fallback();
      const response = await route.fetch(); committedStatus = response.status(); committed = true;
      await route.abort('failed');
    };
    await page.route('**/api/inventory/workspace', handler);
    await form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true }).click();
    await expect(form.getByRole('button', { name: 'إعادة محاولة نفس الحركة', exact: true })).toBeVisible();
    assert.ok(committed); assert.equal(committedStatus, 201); assert.equal(await stock(), expected);
    await page.unroute('**/api/inventory/workspace', handler);
    await posted('/api/inventory/workspace', form.getByRole('button', { name: 'إعادة محاولة نفس الحركة', exact: true }));
  } else await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true }));
  await expect(form).toHaveCount(0); assert.equal(await stock(), expected);
}
try {
  fixture = spawn(process.execPath, ['scripts/review-browser-fixture.mjs', '--full-audit'], { env: { ...process.env, BROWSER_AUDIT_PORT: '4343', AUDIT_RUN_ID: runId }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = ''; fixture.stdout.on('data', chunk => output = (output + chunk).slice(-8192)); fixture.stderr.on('data', chunk => output = (output + chunk).slice(-8192));
  await new Promise((resolve, reject) => { const start = Date.now(); const timer = setInterval(() => { if (output.includes('READY ' + base)) { clearInterval(timer); resolve(); } else if (fixture.exitCode !== null || Date.now() - start > 45000) { clearInterval(timer); reject(new Error('Owned fixture failed to start: ' + output.slice(-600))); } }, 100); });
  const metadata = JSON.parse(await readFile(`docs/audit/${runId}/browser-fixture.json`, 'utf8')); assert.match(metadata.database, /^zain_browser_\d{13}_[a-f0-9]{12}$/);
  process.loadEnvFile('.env.local'); const url = new URL(process.env.DATABASE_URL); assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)); assert.notEqual(url.pathname, '/' + metadata.database); url.pathname = '/' + metadata.database;
  db = new pg.Pool({ connectionString: url.toString(), connectionTimeoutMillis: 5000, statement_timeout: 10000, query_timeout: 12000 }); assert.equal((await db.query('SELECT current_database() n')).rows[0].n, metadata.database);
  warehouseId = (await db.query("SELECT w.id FROM warehouses w JOIN branches b ON b.id=w.branch_id WHERE b.code='MAIN' AND w.active ORDER BY w.name LIMIT 1")).rows[0].id;
  browser = await chromium.launch({ channel: 'chrome', headless: true }); context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', acceptDownloads: true, reducedMotion: 'reduce' });
  await context.route('**/*', route => { const url = new URL(route.request().url()); return url.origin === base || ['data:', 'blob:', 'about:'].includes(url.protocol) ? route.continue() : route.abort(); });
  page = await context.newPage(); page.setDefaultTimeout(12000); page.setDefaultNavigationTimeout(15000); page.on('pageerror', error => result.jsErrors.push(error.message));
  await page.goto(base + '/login'); await page.getByLabel('اسم المستخدم أو البريد', { exact: true }).fill('admin'); await page.getByLabel('كلمة المرور', { exact: true }).fill('Browser-fixture-only-2026!'); await page.getByRole('button', { name: 'دخول النظام', exact: true }).click(); await expect(page.locator('.workspace')).toBeVisible();
  await check('product empty required inputs and cancel leave no persisted product', async () => {
    await workspace('product-add'); await expect(page.getByRole('heading', { name: 'إضافة منتج جديد', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /حفظ المنتج/, exact: false }).click();
    assert.equal((await db.query('SELECT count(*) n FROM products WHERE sku=$1', [sku])).rows[0].n, '0');
    await page.getByLabel(/^اسم المنتج/).fill('مسودة عربية لا تُحفظ'); await page.getByRole('button', { name: 'قائمة المنتجات', exact: true }).click();
    assert.equal((await db.query('SELECT count(*) n FROM products WHERE name=$1', ['مسودة عربية لا تُحفظ'])).rows[0].n, '0');
  });
  await check('product UI creates Arabic data, edits actual price/name and retains it after reload', async () => {
    await workspace('product-add'); await expect(page.getByLabel(/^اسم المنتج/)).toBeVisible();
    await page.getByLabel(/^اسم المنتج/).fill('منتج تجربة عربي "خاص"'); await page.getByLabel(/^كود الصنف/).fill(sku); await page.getByLabel(/^سعر البيع/).fill('19.5'); await page.getByLabel(/^التكلفة المرجعية/).fill('4'); priceBranchId = await page.getByLabel(/^فرع السعر/).inputValue();
    await posted('/api/products', page.getByRole('button', { name: /حفظ المنتج/ }));
    const saved = (await db.query('SELECT id,name FROM products WHERE sku=$1', [sku])).rows[0]; productId = saved.id; assert.equal(saved.name, 'منتج تجربة عربي "خاص"');
    await catalog(); const row = await productRow(); await expect(row).toBeVisible(); await row.getByRole('button', { name: 'تعديل', exact: true }).click();
    await page.getByLabel(/^اسم المنتج/).fill('منتج عربي محفوظ — تعديل'); await page.getByLabel(/^سعر البيع/).fill('21.75');
    await posted('/api/products', page.getByRole('button', { name: /حفظ المنتج/ }), 'PATCH'); await page.reload();
    await page.getByLabel('بحث عن منتج', { exact: true }).fill(sku); await expect(await productRow()).toContainText('منتج عربي محفوظ — تعديل');
    assert.equal((await db.query('SELECT name FROM products WHERE id=$1', [productId])).rows[0].name, 'منتج عربي محفوظ — تعديل');
    const products = await (await context.request.get(base + '/api/products?branchId=' + priceBranchId)).json(); assert.equal(Number(products.products.find(row => row.id === productId).price), 21.75);
    assert.equal(Number((await db.query('SELECT price FROM product_prices WHERE product_id=$1 AND branch_id=$2', [productId, priceBranchId])).rows[0].price), 21.75);
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'تصدير CSV', exact: true }).click(); const csv = await readFile(await (await download).path(), 'utf8'); assert.ok(csv.includes(sku)); assert.ok(csv.includes('منتج عربي محفوظ — تعديل')); assert.ok(csv.includes('21.75'));
  });
  await check('inventory UI receive, issue, count, waste and cancel agree with persisted stock/history', async () => {
    assert.ok(productId); await inventory(); assert.equal(await stock(), 0);
    await adjustment('إضافة كمية / استلام', 10, 10); await adjustment('صرف مخزني', 2, 8); await adjustment('جرد وتعيين الرصيد الفعلي', 7, 7); await adjustment('تسجيل هالك', 1, 6);
    await page.locator('tbody tr').filter({ hasText: sku }).getByRole('button', { name: 'إضافة كمية / استلام', exact: true }).click(); await page.locator('form').getByLabel(/كمية الحركة/).fill('999'); await page.locator('form').getByRole('button', { name: 'إلغاء', exact: true }).click(); assert.equal(await stock(), 6);
    await page.reload(); await page.getByLabel(/^بحث بالاسم أو الكود/).fill(sku); await expect(page.locator('tbody tr').filter({ hasText: sku })).toBeVisible(); assert.equal(await stock(), 6);
  });
  await check('lost committed inventory response retries same request without duplicate stock or movement', async () => {
    assert.ok(productId); await inventory(); const before = Number((await db.query('SELECT count(*) n FROM inventory_movements WHERE product_id=$1', [productId])).rows[0].n);
    await adjustment('إضافة كمية / استلام', 3, 9, true);
    const after = Number((await db.query('SELECT count(*) n FROM inventory_movements WHERE product_id=$1', [productId])).rows[0].n); assert.equal(after, before + 1); await page.reload(); assert.equal(await stock(), 9);
  });
  await check('product delete preview cancel preserves data, referenced product archives and restores with stock intact', async () => {
    assert.ok(productId); await catalog(); let row = await productRow(); await row.getByRole('button', { name: /^حذف المنتج/ }).click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('button', { name: 'نقل إلى الأرشيف', exact: true })).toBeEnabled(); await dialog.getByRole('button', { name: 'إلغاء', exact: true }).click(); assert.equal((await db.query('SELECT archived_at FROM products WHERE id=$1', [productId])).rows[0].archived_at, null);
    await row.getByRole('button', { name: /^حذف المنتج/ }).click(); await posted(`/api/products/${productId}/lifecycle`, page.getByRole('dialog').getByRole('button', { name: 'نقل إلى الأرشيف', exact: true }));
    assert.ok((await db.query('SELECT archived_at FROM products WHERE id=$1', [productId])).rows[0].archived_at); assert.equal(await stock(), 9); await expect(await productRow()).toHaveCount(0);
    await page.getByLabel('فلتر المنتجات', { exact: true }).selectOption('archived'); row = await productRow(); await expect(row).toBeVisible(); await row.getByRole('button', { name: 'استعادة', exact: true }).click(); await posted(`/api/products/${productId}/lifecycle`, page.getByRole('dialog').getByRole('button', { name: 'استعادة المنتج', exact: true }));
    await page.getByLabel('فلتر المنتجات', { exact: true }).selectOption('active'); await expect(await productRow()).toBeVisible(); assert.equal((await db.query('SELECT archived_at FROM products WHERE id=$1', [productId])).rows[0].archived_at, null); assert.equal(await stock(), 9); await page.reload(); await expect(await productRow()).toBeVisible();
  });
  await check('product CSV template, Arabic upload, partial row errors and duplicate retry match persisted rows', async () => {
    await workspace('product-import'); const pending = page.waitForEvent('download'); await page.getByRole('button', { name: 'تنزيل القالب', exact: true }).click(); const template = await readFile(await (await pending).path(), 'utf8'); assert.ok(template.includes('sku,name,unit_code,price'));
    const importedSku = 'UI-CSV-ARABIC-25', csv = `sku,name,unit_code,price,cost,tax_rate,min_stock,reorder_level\r\n${importedSku},منتج مستورد عربي,pcs,35.25,5,0,2,3\r\nUI-CSV-BAD-25,سطر مرفوض,unknownunit,1,0,0,0,0\r\n`;
    await page.getByLabel(/^ملف CSV/).setInputFiles({ name: 'arabic-products.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const data = await posted('/api/products/import', page.getByRole('button', { name: 'بدء الاستيراد', exact: true })); assert.equal(data.results.filter(row => row.success).length, 1); assert.equal(data.results.filter(row => !row.success).length, 1);
    assert.equal((await db.query('SELECT name FROM products WHERE sku=$1', [importedSku])).rows[0].name, 'منتج مستورد عربي'); assert.equal(Number((await db.query("SELECT count(*) n FROM products WHERE sku='UI-CSV-BAD-25'")).rows[0].n), 0);
    await expect(page.locator('.server-records')).toContainText('تم استيراد 1 / 2');
    await page.getByLabel(/^ملف CSV/).setInputFiles({ name: 'retry-products.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const retry = await posted('/api/products/import', page.getByRole('button', { name: 'بدء الاستيراد', exact: true })); assert.equal(retry.results.filter(row => row.success).length, 0); assert.equal(Number((await db.query('SELECT count(*) n FROM products WHERE sku=$1', [importedSku])).rows[0].n), 1);
    await page.reload(); await catalog(); await page.getByLabel('بحث عن منتج', { exact: true }).fill(importedSku); await expect(page.locator('tbody tr').filter({ hasText: importedSku })).toContainText('منتج مستورد عربي');
  });
  await check('inventory adjustment directions and thresholds persist; low-stock filter reflects changed limit', async () => {
    await inventory(); let row = page.locator('tbody tr').filter({ hasText: sku });
    await row.getByRole('button', { name: 'تعديل حدود المخزون', exact: true }).click(); let form = page.locator('form'); await form.getByLabel(/^الحد الأدنى/).fill('12'); await form.getByLabel(/^حد إعادة الطلب/).fill('15'); await form.getByLabel(/^سبب التعديل/).fill('حدود عربية لاختبار الفلتر'); await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true }));
    const limits = (await db.query('SELECT min_stock,reorder_level FROM products WHERE id=$1', [productId])).rows[0]; assert.equal(Number(limits.min_stock), 12); assert.equal(Number(limits.reorder_level), 15);
    await page.getByLabel('أقل من الحد الأدنى فقط', { exact: true }).check(); await expect(row).toBeVisible(); await page.getByLabel('أقل من الحد الأدنى فقط', { exact: true }).uncheck();
    await row.getByRole('button', { name: 'تسوية زيادة أو نقص', exact: true }).click(); form = page.locator('form'); await form.getByLabel(/^نوع التسوية/).selectOption('IN'); await form.getByLabel(/كمية الحركة/).fill('2'); await form.getByLabel(/^تكلفة وحدة المخزون/).fill('4'); await form.getByLabel(/^سبب التعديل/).fill('تسوية زيادة فعلية'); await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true })); assert.equal(await stock(), 11);
    await row.getByRole('button', { name: 'تسوية زيادة أو نقص', exact: true }).click(); form = page.locator('form'); await form.getByLabel(/^نوع التسوية/).selectOption('OUT'); await form.getByLabel(/كمية الحركة/).fill('3'); await form.getByLabel(/^سبب التعديل/).fill('تسوية نقص فعلية'); await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true })); assert.equal(await stock(), 8); await page.reload(); assert.equal(await stock(), 8);
  });
  await check('batch stock receipt and expiry correction use real lot controls and preserve quantities', async () => {
    const unit = (await db.query("SELECT id FROM units WHERE code='pcs'")).rows[0].id, branchId = (await db.query('SELECT branch_id FROM warehouses WHERE id=$1', [warehouseId])).rows[0].branch_id;
    const response = await context.request.post(base + '/api/products', { headers: { Origin: base }, data: { sku: 'UI-BATCH-EXPIRY-25', name: 'صنف اختبار تشغيلات', inventoryUnitId: unit, salesUnitId: unit, branchId, price: 15, cost: 4, trackBatches: true } }); assert.equal(response.status(), 201); const tracked = await response.json();
    await inventory(); await page.getByLabel(/^بحث بالاسم أو الكود/).fill('UI-BATCH-EXPIRY-25'); const row = page.locator('tbody tr').filter({ hasText: 'UI-BATCH-EXPIRY-25' }); await expect(row).toBeVisible(); await row.getByRole('button', { name: 'إضافة كمية / استلام', exact: true }).click();
    let form = page.locator('form'); await form.getByLabel(/كمية الحركة/).fill('5'); await form.getByLabel(/^تكلفة وحدة المخزون/).fill('4'); await form.getByLabel(/^كود التشغيلة الجديدة/).fill('UI-LOT-25'); await form.getByLabel(/^انتهاء الصلاحية/).fill('2050-10-25'); await form.getByLabel(/^سبب التعديل/).fill('استلام تشغيلة اختبار'); await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true }));
    await page.getByRole('button', { name: 'التشغيلات والصلاحية', exact: true }).click(); const lotRow = page.locator('tbody tr').filter({ hasText: 'UI-LOT-25' }); await expect(lotRow).toBeVisible(); await lotRow.getByRole('button', { name: 'تصحيح صلاحية التشغيلة', exact: true }).click(); form = page.locator('form'); await form.getByLabel(/^تاريخ الانتهاء الصحيح/).fill('2051-11-26'); await form.getByLabel(/^سبب التعديل/).fill('تصحيح صلاحية التشغيلات'); await posted('/api/inventory/workspace', form.getByRole('button', { name: 'حفظ وترحيل التعديل', exact: true }));
    const batch = (await db.query('SELECT quantity,expires_on::text expiry FROM inventory_batches WHERE product_id=$1 AND lot_code=$2', [tracked.id, 'UI-LOT-25'])).rows[0]; assert.equal(Number(batch.quantity), 5); assert.equal(batch.expiry, '2051-11-26'); await page.reload(); await page.getByLabel(/^المخزن/).selectOption(warehouseId); await page.getByLabel(/^بحث بالاسم أو الكود/).fill('UI-BATCH-EXPIRY-25'); await page.getByRole('button', { name: 'التشغيلات والصلاحية', exact: true }).click(); await expect(page.locator('tbody tr').filter({ hasText: 'UI-LOT-25' })).toContainText('2051-11-26');
  });
  await check('label preview persists batch, changes invalidate preview and real print emits only prepared labels', async () => {
    await workspace('barcode-create'); await page.locator('form').getByLabel(/^المنتج/).selectOption(productId); await page.getByLabel(/^عدد الملصقات/).fill('2');
    const batch = await posted('/api/labels', page.getByRole('button', { name: 'تجهيز المعاينة', exact: true })); assert.equal(batch.count, 2); assert.equal(Number((await db.query('SELECT label_count FROM label_batches WHERE id=$1', [batch.id])).rows[0].label_count), 2); await expect(page.locator('.prepared-label')).toHaveCount(2);
    await page.getByLabel(/^عدد الملصقات/).fill('3'); await expect(page.locator('.label-print')).toHaveCount(0); await page.getByLabel(/^التنسيق/).selectOption('QR');
    const next = await posted('/api/labels', page.getByRole('button', { name: 'تجهيز المعاينة', exact: true })); assert.equal(next.count, 3); await expect(page.locator('.prepared-label svg')).toHaveCount(3);
    // Capture PDF before invoking native print. Chrome allows one print operation per page.
    await page.emulateMedia({ media: 'print' });
    try {
      result.labelPrintMetrics = await page.evaluate(() => ({ sidebar: getComputedStyle(document.querySelector('.desco-sidebar')).display, labelBackground: getComputedStyle(document.querySelector('.label-print')).backgroundColor, visibleForm: getComputedStyle(document.querySelector('form')).display }));
      await page.pdf({ path: `${out}/screenshots/labels-paper.pdf`, format: 'A4', printBackground: true });
      assert.equal(result.labelPrintMetrics.sidebar, 'none'); assert.equal(result.labelPrintMetrics.labelBackground, 'rgb(255, 255, 255)'); assert.equal(result.labelPrintMetrics.visibleForm, 'none');
    } finally { await page.emulateMedia({ media: 'screen' }); }
    await page.evaluate(() => { window.__catalogPrintEvents = 0; window.addEventListener('beforeprint', () => window.__catalogPrintEvents++); }); await page.getByRole('button', { name: 'طباعة المعاينة الجاهزة', exact: true }).click(); assert.ok(await page.evaluate(() => window.__catalogPrintEvents > 0));
    await page.reload(); assert.ok((await context.request.get(base + '/api/resources/label-batches')).ok()); assert.ok((await db.query('SELECT id FROM label_batches WHERE id=$1', [next.id])).rowCount);
  });
  await check('catalog and inventory journeys have no uncaught JS errors', async () => { assert.deepEqual(result.jsErrors, []); await page.screenshot({ path: `${out}/screenshots/catalog-final.png` }); });
} catch (error) { result.checks.push({ name: 'owned catalog/inventory setup', status: 'fail', error: error.message.slice(0, 1800) }); console.error(error.message); }
finally {
  await browser?.close(); await db?.end();
  if (fixture && fixture.exitCode === null) { const ended = once(fixture, 'exit'); fixture.stdin.write('stop\n'); await ended; result.ownedFixtureRemoved = fixture.exitCode === 0; }
  const summary = { passed: result.checks.filter(row => row.status === 'pass').length, failed: result.checks.filter(row => row.status === 'fail').length, ownedFixtureRemoved: result.ownedFixtureRemoved };
  result.summary = summary; await writeFile(`${out}/catalog-inventory-browser.json`, JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify(summary)); if (summary.failed || !summary.ownedFixtureRemoved) process.exitCode = 1;
}
