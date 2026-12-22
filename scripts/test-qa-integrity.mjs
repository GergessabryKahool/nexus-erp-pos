import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export async function testQaIntegrity({database:db, request, check, main, warehouse, unit}) {
  const failures = [];
  await check('Inventory applied tables, key relationships and validated constraints', async()=>{
    const schema=(await db.query(`SELECT c.relname AS name,
      ARRAY(SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='f' ORDER BY k.conname) AS links,
      ARRAY(SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype IN ('u','p') ORDER BY k.conname) AS keys,
      ARRAY(SELECT indexname::text FROM pg_indexes WHERE schemaname='public' AND tablename=c.relname ORDER BY indexname) AS indexes
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`)).rows;
    assert.ok(schema.some(table=>table.name==='sales' && table.links.some(fk=>fk.includes('branches'))));
    const invalid=(await db.query("SELECT conname FROM pg_constraint WHERE contype='f' AND NOT convalidated AND connamespace='public'::regnamespace")).rows;
    await mkdir('review-results',{recursive:true});
    await writeFile('review-results/schema.json',JSON.stringify({schema,invalid},null,2)+'\n');
    assert.deepEqual(invalid,[]);
  });
  async function verify(name, fn) {
    try { await check(name, fn); }
    catch (err) { failures.push(name); console.error('FAIL', name, err.message.slice(0,210)); }
  }
  const one = async (sql, params=[]) => (await db.query(sql,params)).rows[0];
  const product = await one("SELECT id FROM products WHERE sku='TEST-ITEM-001'");
  const customer = await one("INSERT INTO customers(code,name,credit_limit) VALUES('QA-CAP','Credit test',113.9999) RETURNING id");
  const stock = {warehouseId:warehouse.id, productId:product.id};
  const sale = {branchId:main.id,warehouseId:warehouse.id,items:[{productId:product.id,unitId:unit.id,quantity:1}]};
  const snapshot = () => one(`SELECT
    (SELECT count(*) FROM sales) sales, (SELECT count(*) FROM sale_payments) payments,
    (SELECT count(*) FROM journal_entries) journals, (SELECT count(*) FROM inventory_movements) movements,
    (SELECT count(*) FROM customer_invoices) invoices, (SELECT count(*) FROM sale_idempotency) retries,
    (SELECT count(*) FROM stock_counts) counts, quantity, reserved_quantity
    FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2`,[product.id,warehouse.id]);
  for (const [name, payments, extra] of [
    ['Underpayment by the smallest monetary unit', [{method:'CARD',amount:113.9999}], {}],
    ['Overpayment by the smallest monetary unit', [{method:'CARD',amount:114.0001}], {}],
    ['Credit over the customer limit by 0.0001', [{method:'CREDIT',amount:114}], {customerId:customer.id}],
    ['Over-precision split tender', [{method:'CARD',amount:57.00004},{method:'CARD',amount:57.00004}], {}]
  ]) await verify(name+' rejected without writes',async()=>{
    const before=await snapshot();
    await request('/api/sales',{...sale,...extra,payments},400);
    assert.deepEqual(await snapshot(),before);
  });
  await verify('Mid-checkout SQL failure rolls back sale, payments, stock, ledger and retry key',async()=>{
    const before=await snapshot();
    const body={...sale,requestKey:randomUUID(),payments:[{method:'CARD',amount:0.1},{method:'BANK',amount:113.9}]};
    await db.query(`CREATE FUNCTION qa_stop_journal() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'QA synthetic posting failure'; END $$;
      CREATE TRIGGER qa_failure BEFORE INSERT ON journal_lines FOR EACH ROW EXECUTE FUNCTION qa_stop_journal()`);
    try { await request('/api/sales',body,500); }
    finally { await db.query('DROP TRIGGER qa_failure ON journal_lines; DROP FUNCTION qa_stop_journal()'); }
    assert.deepEqual(await snapshot(),before);
    const {data}=await request('/api/sales',body,201);
    assert.equal((await request('/api/sales',body,201)).data.id,data.id);
    const after=await snapshot();
    assert.equal(Number(after.sales),Number(before.sales)+1);
    assert.equal(Number(after.quantity),Number(before.quantity)-1);
    assert.equal(Number(after.payments),Number(before.payments)+2);
  });
  await verify('Reject fractional reservation of a count-only item',async()=>{
    const before=await snapshot();
    await request('/api/actions/stock-reserve',{...stock,quantity:0.5,reference:'QA pieces'},400);
    assert.deepEqual(await snapshot(),before);
  });
  const mass=await one("INSERT INTO units(code,name,dimension,decimal_precision) VALUES('qa_mass','QA mass','WEIGHT',6) RETURNING id");
  const measured=await one("INSERT INTO products(sku,name,inventory_unit_id) VALUES('QA-MASS','QA mass',$1) RETURNING id",[mass.id]);
  await db.query("INSERT INTO inventory_balances(warehouse_id,product_id,quantity,average_cost) VALUES($1,$2,0,0)",[warehouse.id,measured.id]);
  const count = (expectedQuantity,countedQuantity,status) => request('/api/actions/stock-count',
    {...stock,productId:measured.id,expectedQuantity,countedQuantity},status);
  await verify('Stock count rejects snapshot stale by one storage unit',async()=>{
    await count(0.000001,0.000001,400);
    assert.equal((await one("SELECT count(*) FROM stock_counts WHERE product_id=$1",[measured.id])).count,'0');
  });
  await verify('Smallest stock variance posts one linked movement', async()=>{
    await count(0,0.000001,201);
    const row=await one(`SELECT b.quantity,m.base_quantity FROM inventory_balances b LEFT JOIN inventory_movements m
      ON m.product_id=b.product_id AND m.reference_type='stock_count' AND m.reference_id IN
      (SELECT id FROM stock_counts WHERE product_id=b.product_id) WHERE b.product_id=$1`,[measured.id]);
    assert.deepEqual(row,{quantity:'0.000001',base_quantity:'0.000001'});
  });
  await verify('Database rejects a posted journal off by one storage unit at commit', async()=>{
    const client=await db.connect();
    try {
      await client.query('BEGIN');
      const entry=(await client.query("INSERT INTO journal_entries(entry_number,branch_id,entry_date,status) VALUES('QA-UNBALANCED',$1,current_date,'POSTED') RETURNING id",[main.id])).rows[0];
      await client.query(`INSERT INTO journal_lines(journal_entry_id,account_id,debit,credit)
        SELECT $1,id,CASE WHEN code='SYS-CASH' THEN 10 ELSE 0 END,CASE WHEN code='SYS-AR' THEN 9.9999 ELSE 0 END
        FROM accounts WHERE code IN ('SYS-CASH','SYS-AR')`,[entry.id]);
      await assert.rejects(client.query('COMMIT'),/Unbalanced or incomplete/);
      assert.equal((await client.query("SELECT id FROM journal_entries WHERE id=$1",[entry.id])).rowCount,0);
    } finally { await client.query('ROLLBACK');client.release(); }
  });
  await db.query("UPDATE product_prices SET price=1 WHERE product_id=$1",[product.id]);
  await db.query("UPDATE products SET tax_rate=0 WHERE id=$1",[product.id]);
  for(const value of [0.9999,1.0001]) await verify('One-unit ticket rejects tender '+value, async()=>{
    const before=await snapshot();
    await request('/api/sales',{...sale,payments:[{method:'CARD',amount:value}]},400);
    assert.deepEqual(await snapshot(),before);
  });
  for(const action of ['COUNT','RECEIPT']) await verify(action+' rejects fractional pcs in inventory workspace',async()=>{
    const before=await snapshot();
    await request('/api/inventory/workspace',{...stock,action,quantity:0.5,expectedQuantity:Number(before.quantity),
      requestKey:randomUUID(),notes:'QA pieces'},400);
    assert.deepEqual(await snapshot(),before);
  });
  await verify('Smallest possible residual quantity keeps the sale partially returnable',async()=>{
    await db.query('INSERT INTO product_prices(product_id,unit_id,price,cost) VALUES($1,$2,100,0)',[measured.id,mass.id]);
    await db.query('UPDATE products SET sales_unit_id=$2 WHERE id=$1',[measured.id,mass.id]);
    await db.query('UPDATE inventory_balances SET quantity=1 WHERE product_id=$1',[measured.id]);
    const {data}=await request('/api/sales',{...sale,items:[{productId:measured.id,unitId:mass.id,quantity:1}],
      payments:[{method:'CARD',amount:100}]},201);
    const line=await one('SELECT id FROM sale_items WHERE sale_id=$1',[data.id]);
    const send=quantity=>request('/api/returns',{saleId:data.id,refundMethod:'CARD',requestKey:randomUUID(),
      items:[{saleItemId:line.id,quantity,condition:'RESELLABLE'}]},201);
    await send(0.999999);
    assert.equal((await one('SELECT status FROM sales WHERE id=$1',[data.id])).status,'COMPLETED');
    await send(0.000001);
    assert.equal((await one('SELECT status FROM sales WHERE id=$1',[data.id])).status,'RETURNED');
  });
  await verify('Restaurant order rejects fractional COUNT item before kitchen deduction',async()=>{
    const before=Number((await one('SELECT count(*) AS n FROM restaurant_orders')).n);
    await request('/api/restaurant/orders',{branchId:main.id,warehouseId:warehouse.id,orderType:'TAKEAWAY',
      items:[{productId:product.id,quantity:0.5}]},400);
    assert.equal(Number((await one('SELECT count(*) AS n FROM restaurant_orders')).n),before);
  });
  await verify('Online order rejects fractional COUNT item before dispatch',async()=>{
    const before=Number((await one('SELECT count(*) AS n FROM online_orders')).n);
    await request('/api/online',{requestKey:randomUUID(),warehouseId:warehouse.id,customerName:'QA Fractional',
      customerPhone:'01012345678',address:'QA street',deliveryMode:'DELIVERY',platform:'QA',shippingTotal:0,
      items:[{productId:product.id,quantity:0.5}]},400);
    assert.equal(Number((await one('SELECT count(*) AS n FROM online_orders')).n),before);
  });
  await verify('Stock transfer rejects fractional COUNT item',async()=>{
    const otherWh=await one('SELECT id FROM warehouses WHERE id<>$1 AND active LIMIT 1',[warehouse.id]);
    const before=Number((await one('SELECT count(*) AS n FROM stock_transfers')).n);
    await request('/api/transfers',{sourceWarehouseId:warehouse.id,destinationWarehouseId:otherWh.id,
      items:[{productId:product.id,unitId:unit.id,quantity:0.5}],requestKey:randomUUID()},400);
    assert.equal(Number((await one('SELECT count(*) AS n FROM stock_transfers')).n),before);
  });
  await verify('Inventory movement API rejects fractional COUNT item and over-precision unitCost',async()=>{
    const before=await snapshot();
    await request('/api/inventory/movements',{warehouseId:warehouse.id,productId:product.id,unitId:unit.id,
      movementType:'RECEIPT',quantity:0.5,unitCost:10},400);
    await request('/api/inventory/movements',{warehouseId:warehouse.id,productId:product.id,unitId:unit.id,
      movementType:'RECEIPT',quantity:1,unitCost:10.00004},400);
    assert.deepEqual(await snapshot(),before);
  });
  await verify('Inventory workspace RECEIPT rejects over-precision unitCost',async()=>{
    const before=await snapshot();
    await request('/api/inventory/workspace',{...stock,action:'RECEIPT',quantity:10,unitCost:10.00004,
      requestKey:randomUUID(),notes:'QA over-precision cost'},400);
    assert.deepEqual(await snapshot(),before);
  });
  await verify('Batch receive rejects fractional COUNT item',async()=>{
    const batched=(await request('/api/products',{sku:'QA-BATCH-PCS',name:'QA Batched PCS',inventoryUnitId:unit.id,
      salesUnitId:unit.id,branchId:main.id,price:10,cost:5,trackBatches:true},201)).data;
    await request('/api/actions/batch-receive',{warehouseId:warehouse.id,productId:batched.id,quantity:0.5,
      unitCost:5,lotCode:'LOT-FRAC',requestKey:randomUUID()},400);
    assert.equal(Number((await one('SELECT count(*) AS n FROM inventory_batches WHERE product_id=$1',[batched.id])).n),0);
  });
  await verify('Decimal stock reservation and sale handle 0.3 - 0.1 = 0.2 without float drift',async()=>{
    await db.query('UPDATE inventory_balances SET quantity=0.3,reserved_quantity=0.1 WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,measured.id]);
    const online=(await request('/api/online',{requestKey:randomUUID(),warehouseId:warehouse.id,customerName:'QA Float',
      customerPhone:'01012345679',address:'QA float street',deliveryMode:'DELIVERY',platform:'QA',shippingTotal:0,
      items:[{productId:measured.id,quantity:0.2}]},201)).data;
    const confirmed=(await request('/api/online/'+online.id,{action:'confirm',version:online.version,requestKey:randomUUID()},200)).data;
    await request('/api/online/'+online.id,{action:'cancel',version:confirmed.version,notes:'QA release',requestKey:randomUUID()},200);
    await request('/api/sales',{...sale,items:[{productId:measured.id,unitId:mass.id,quantity:0.2}],
      payments:[{method:'CARD',amount:20}]},201);
    const bal=await one('SELECT quantity::text,reserved_quantity::text FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[warehouse.id,measured.id]);
    assert.deepEqual(bal,{quantity:'0.100000',reserved_quantity:'0.100000'});
  });
  assert.deepEqual(failures,[]);
}
