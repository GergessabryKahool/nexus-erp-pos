import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Synthetic volume fixture, not accounting fixtures. History is loaded in bulk
// without invoking the sale service, and must never feed a reconciliation test.
export async function testQaScale({database:db,request,check,main,warehouse,unit,base,adminCookie}) {
  assert.match((await db.query('SELECT current_database() AS db')).rows[0].db,/^gerges_review_\d+_[a-f0-9]{8}$/);
  const samples=[];
  async function measure(stage,name,work) {
    const timings=[];
    let data;
    for(let i=0;i<4;i++){
      const start=performance.now();
      data=await work();
      timings.push(Math.round(performance.now()-start));
    }
    const median=timings.slice(1).sort((a,b)=>a-b)[1];
    samples.push({stage,name,first:timings[0],median,ms:timings});
    console.log('TIMING',stage,name,median);
    return data;
  }
  const get=async url=>(await request(url)).data;
  let from=1;
  for(const n of [1000,10000]) {
    await check('Load synthetic catalog and verify SKU search at '+n, async()=>{
      await db.query(`INSERT INTO products(sku,name,inventory_unit_id,sales_unit_id,min_stock)
        SELECT 'QAS-'||lpad(g::text,5,'0'),'Scale صنف '||lpad(g::text,5,'0'),$1,$1,2
        FROM generate_series($2::int,$3::int) g`,[unit.id,from,n]);
      await db.query(`INSERT INTO product_prices(product_id,unit_id,price,cost)
        SELECT id,$1,100,60 FROM products WHERE sku LIKE 'QAS-%' AND substring(sku,5)::int>=$2`,[unit.id,from]);
      await db.query(`INSERT INTO product_barcodes(product_id,code,symbology,primary_barcode)
        SELECT id,'QA-EAN-'||substring(sku,5),'CODE128',true FROM products WHERE sku LIKE 'QAS-%' AND substring(sku,5)::int>=$1`,[from]);
      await db.query(`INSERT INTO customers(code,name) SELECT 'QAS-'||g,'QA عميل '||g FROM generate_series($1::int,$2::int) g`,[from,n]);
      await db.query('ANALYZE products; ANALYZE product_prices; ANALYZE product_barcodes; ANALYZE customers');
      const sku='QAS-'+String(n).padStart(5,'0');
      const data=await measure(n,'SKU',()=>get('/api/products?q='+sku));
      assert.deepEqual(data.products.map(p=>p.sku),[sku]);
      await measure(n,'catalog',()=>get('/api/products'));
      await measure(n,'bootstrap',()=>get('/api/bootstrap'));
      await measure(n,'customerPage',()=>get('/api/resources/customers?page=4'));
      from=n+1;
    });
  }
  if (!process.argv.includes('--catalog-only')) await check('50k credit sales, 100k movements and dashboard net sum',async()=>{
    await db.query(`INSERT INTO sales(sale_number,branch_id,warehouse_id,customer_id,subtotal,total,completed_at)
      SELECT 'QAS-'||g,$1,$2,c.id,100,100,now()-(g%30)*interval '1 day'
      FROM generate_series(1,50000) g JOIN customers c ON c.code='QAS-'||((g-1)%10000+1)`,[main.id,warehouse.id]);
    await db.query(`INSERT INTO sale_items(sale_id,product_id,unit_id,quantity,unit_price,unit_cost,line_total)
      SELECT s.id,p.id,$1,1,100,60,100 FROM sales s JOIN products p
      ON p.sku='QAS-'||lpad((((substring(s.sale_number,5)::int-1)%10000)+1)::text,5,'0')`,[unit.id]);
    await db.query("INSERT INTO sale_payments(sale_id,method,amount) SELECT id,'CREDIT',100 FROM sales");
    await db.query(`INSERT INTO customer_invoices(invoice_number,customer_id,branch_id,sale_id,invoice_date,total)
      SELECT sale_number,customer_id,branch_id,id,completed_at::date,total FROM sales`);
    await db.query(`INSERT INTO inventory_movements(warehouse_id,product_id,movement_type,quantity,unit_id,base_quantity,unit_cost,reference_type,reference_id)
      SELECT $1,i.product_id,v.kind,1,i.unit_id,v.qty,60,'qa_bulk',i.id FROM sale_items i
      CROSS JOIN (VALUES ('RECEIPT',1),('SALE_ISSUE',-1)) v(kind,qty)`,[warehouse.id]);
    await db.query('ANALYZE sales; ANALYZE sale_items; ANALYZE inventory_movements; ANALYZE customer_invoices');
    const row=(await db.query(`SELECT count(*)::int AS n,sum(base_quantity)::int AS net FROM inventory_movements WHERE reference_type='qa_bulk'`)).rows[0];
    assert.deepEqual(row,{n:100000,net:0});
    const dash=await measure(50000,'dashboard',()=>get('/api/dashboard?branchId='+main.id));
    assert.equal(Number(dash.sales.netTotal),5000000);
    await measure(50000,'salesReport',()=>get('/api/reports/sales?branchId='+main.id));
    await measure(100000,'movementLookup',()=>db.query('SELECT * FROM inventory_movements WHERE product_id=(SELECT id FROM products WHERE sku=$1) ORDER BY created_at DESC LIMIT 30',['QAS-10000']));
  });
  const match=await measure(10000,'barcode',()=>get('/api/products?q=QA-EAN-10000'));
  await mkdir('review-results',{recursive:true});
  await writeFile('review-results/scale-timings.json',JSON.stringify(samples,null,2)+'\n');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const ctx=await browser.newContext({serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const idx=adminCookie.indexOf('=');
    await ctx.addCookies([{url:base,name:adminCookie.slice(0,idx),value:adminCookie.slice(idx+1),httpOnly:true}]);
    const page=await ctx.newPage();
    await page.goto(base+'/?tab=pos-new');
    await check('POS finds an out-of-page barcode and keeps the item in the cart',async()=>{
      const search=page.getByRole('searchbox',{name:/بحث في كتالوج/});
      await search.fill('QAS-10000');
      const add=page.getByRole('button',{name:/إضافة Scale صنف 10000/});
      await expect(add).toBeVisible({timeout:12000});
      await search.fill('QA-EAN-10000');
      // Exact long barcodes auto-add. Shorter searches may require a click.
      await expect(page.getByRole('button',{name:'زيادة الكمية',exact:true})).toHaveCount(1,{timeout:12000});
      await expect(search).toHaveValue('');
      await expect(page.getByText(/يوجد صنف غير متاح/)).toHaveCount(0);
      const pricing=page.waitForResponse(r=>r.url().includes('/api/bootstrap?')&&r.url().includes('customerId=')&&r.ok());
      await page.locator('.customer-row select').first().selectOption({index:1});
      const updated=await (await pricing).json();
      assert.ok(updated.products.some(p=>p.sku==='QAS-10000'),'Customer repricing lost a scanned product');
      const reset=page.waitForResponse(r=>r.url().includes('cartProductIds=')&&!r.url().includes('customerId=')&&r.ok());
      await page.locator('.customer-row select').first().selectOption({index:0});
      const walkIn=await (await reset).json();
      assert.ok(walkIn.products.some(p=>p.sku==='QAS-10000'),'Walk-in reset lost the scanned product');
      await expect(page.getByRole('button',{name:'زيادة الكمية',exact:true})).toHaveCount(1);
      await expect(page.getByText(/يوجد صنف غير متاح/)).toHaveCount(0);
    });
    await page.goto(base+'/?tab=product-list');
    const field=page.getByLabel('بحث عن منتج',{exact:true});
    await expect(page.locator('tbody tr').filter({hasText:'QAS-00001'}).first()).toBeVisible({timeout:20000});
    for(const term of ['QA-EAN-10000','QAS-10000']){
      await check('Product catalog finds '+term+' beyond the first 500 rows',async()=>{
        await field.fill(term);
        const row=page.locator('tbody tr').filter({hasText:'QAS-10000'});
        try { await expect(row).toHaveCount(1,{timeout:8000}); }
        catch(error){await page.screenshot({path:'review-results/scale-missing-product.png'});throw error;}
      });
    }
    await check('Primary barcode identifies the expected SKU via API',async()=>assert.deepEqual(match.products.map(p=>p.sku),['QAS-10000']));
  } finally {await browser.close();}
}
