import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

// Use only via test-integration.mjs, which owns the ephemeral database and server.
export async function testQaLifecycle(context) {
  await testPurchaseBoundaries(context);
  await testBusinessDays(context);
}

async function testPurchaseBoundaries({ database, request, check, main, warehouse, unit }) {
  const supplier = (await database.query("SELECT id FROM suppliers WHERE code='SUP-TEST'")).rows[0];
  const measure = (await request('/api/resources/units', {
    code: 'QA-FINE', name: 'Fine measure', dimension: 'WEIGHT', decimal_precision: 6, active: true,
  }, 201)).data;
  const fine = (await request('/api/products', {
    sku: 'QA-FINE', name: 'Saffron', inventoryUnitId: measure.id, branchId: main.id, price: 100, cost: 50,
  }, 201)).data;
  const product = (await database.query("SELECT id FROM products WHERE sku='TEST-ITEM-001'")).rows[0];
  const scope = { supplierId: supplier.id, warehouseId: warehouse.id };
  const piece = { productId: product.id, unitId: unit.id, quantity: 3, unitCost: 10 };
  const gram = { productId: fine.id, unitId: measure.id, quantity: 1, unitCost: 50 };
  const receive = async items => (await request('/api/purchases/receipts', { ...scope, items }, 201)).data;
  const receipt = await receive([gram]);
  const pieceReceipt = await receive([piece]);
  const pieceLine = (await database.query('SELECT id FROM goods_receipt_items WHERE goods_receipt_id=$1', [pieceReceipt.id])).rows[0];
  await receive([gram]); // Enough inventory for an excessive return to pass a stock-only check.
  const { id: receiptItemId } = (await database.query(
    'SELECT id FROM goods_receipt_items WHERE goods_receipt_id=$1', [receipt.id],
  )).rows[0];
  const state = async () => (await database.query(`SELECT
    (SELECT count(*) FROM purchase_orders) AS orders,
    (SELECT count(*) FROM goods_receipts) AS receipts,
    (SELECT count(*) FROM purchase_returns) AS returns,
    (SELECT count(*) FROM inventory_movements) AS movements,
    (SELECT count(*) FROM supplier_credit_notes) AS credits,
    (SELECT count(*) FROM journal_entries) AS entries,
    (SELECT sum(quantity) FROM inventory_balances) AS qty`)).rows[0];
  const original = await state();
  const failures = [];
  for (const [name, path, body] of [
    ['fractional pieces on order', 'purchases/orders', { ...scope, branchId: main.id, items: [{ ...piece, quantity: 1.5 }] }],
    ['precision beyond stored order cost', 'purchases/orders', { ...scope, branchId: main.id, items: [{ ...piece, unitCost: 10.00004 }] }],
    ['fractional pieces in mixed receipt', 'purchases/receipts', { ...scope, items: [gram, { ...piece, quantity: 0.5 }] }],
    ['precision beyond stored receipt cost', 'purchases/receipts', { ...scope, items: [{ ...piece, quantity: 1000, unitCost: 10.00004 }] }],
    ['one smallest unit over receipt', 'actions/purchase-return', { receiptItemId, quantity: 1.000001, creditAmount: 50, notes: 'Boundary probe' }],
    ['fractional pieces on supplier return', 'actions/purchase-return', { receiptItemId: pieceLine.id, quantity: 0.5, creditAmount: 5, notes: 'Whole pieces only' }],
  ]) {
    try {
      await check('Purchasing rejects ' + name, async () => {
        await request('/api/' + path, body, 400);
        assert.deepEqual(await state(), original);
      });
    } catch (error) {
      failures.push(name + ' — ' + error.message);
    }
  }
  if (failures.length) {
    const costs = (await database.query(`SELECT i.quantity*i.unit_cost AS receipt_value, l.debit AS inventory_debit
      FROM goods_receipt_items i JOIN inventory_movements m ON m.reference_id=i.goods_receipt_id AND m.product_id=i.product_id
      JOIN journal_entries j ON j.reference_id=m.id JOIN journal_lines l ON l.journal_entry_id=j.id
      JOIN accounts a ON a.id=l.account_id AND a.code='SYS-INVENTORY'
      WHERE i.quantity*i.unit_cost<>l.debit`)).rows;
    throw new Error(failures.join('\n') + '\n' + JSON.stringify({ before: original, after: await state(), costs }));
  }
  await check('Exact receipt remainder remains returnable in two credits', async () => {
    for (const quantity of [0.2, 0.8]) {
      await request('/api/actions/purchase-return', { receiptItemId, quantity, creditAmount: quantity * 50, notes: 'Correct return' }, 201);
    }
    const row = (await database.query('SELECT sum(quantity) AS qty, sum(credit_amount) AS credit FROM purchase_returns WHERE receipt_item_id=$1', [receiptItemId])).rows[0];
    assert.equal(Number(row.qty), 1);
    assert.equal(Number(row.credit), 50);
  });
}

// Five ordered operating stages. Use actual posting timestamps, separate
// business dates on supplier documents and never backdate the stock ledger.
async function testBusinessDays({database:db,request,check,main,warehouse,unit}) {
  const branchId=main.id, warehouseId=warehouse.id, unitId=unit.id;
  const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
  const post=async(path,body,session,status=201,method='POST')=>(await request('/api/'+path,body,status,method,session)).data;
  const actor=async(username,permissions)=>{
    const password=randomBytes(24).toString('hex');
    const user=await post('users',{username,password,displayName:username,permissions,branchId});
    const login=await request('/api/auth/login',{username,password},200,'POST','');
    return {id:user.id,session:login.response.headers.get('set-cookie').split(';')[0]};
  };
  const purchasing=await actor('qa_buy',['purchases.create','purchases.view','suppliers.view']);
  const receiver=await actor('qa_receive',['purchases.receive','inventory.view','inventory.count','transfers.create','transfers.approve','transfers.dispatch']);
  const cashier=await actor('qa_counter',['sales.create','sales.return']);
  const finance=await actor('qa_finance',['purchases.pay','accounting.journal','cash.move']);
  let productId, customerId, supplierId, destination, oldSale, customerInvoice, supplierInvoice;
  const sheet=async()=>one('SELECT quantity::float8 AS qty,average_cost::float8 AS cost FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2',[productId,warehouseId]);
  const businessDate=async days=>(await one("SELECT ((now() AT TIME ZONE 'Africa/Cairo')::date-$1::int)::text AS d",[days])).d;
  const sell=async(quantity,payments)=>post('sales',{branchId,warehouseId,customerId,items:[{productId,unitId,quantity}],payments},cashier.session);
  await check('Day 1: three branches, 120 catalog entries, approved PO, receipt and part-paid supplier',async()=>{
    const branch=await post('resources/branches',{name:'QA Alexandria الإسكندرية',code:'QA-ALX',active:true});
    destination=await post('resources/warehouses',{name:'QA Coastal',code:'QA-COAST',branch_id:branch.id,active:true});
    await db.query("INSERT INTO cash_registers(branch_id,code,name) VALUES($1,'POS-QA','QA second till')",[branchId]);
    await db.query("INSERT INTO product_categories(code,name) VALUES('QA-F','Food'),('QA-B','Beverages')");
    await db.query(`INSERT INTO products(sku,name,category_id,inventory_unit_id,sales_unit_id,tax_rate,min_stock)
      SELECT 'DAYS-'||n,'منتج QA '||n,c.id,$1,$1,CASE WHEN n%3=0 THEN 14 ELSE 0 END,5
      FROM generate_series(1,120) n JOIN product_categories c ON c.code=CASE WHEN n%2=0 THEN 'QA-F' ELSE 'QA-B' END`,[unitId]);
    await db.query(`INSERT INTO product_prices(product_id,unit_id,branch_id,price,cost)
      SELECT id,$1,$2,39+substring(sku,6)::int,23+substring(sku,6)::int FROM products WHERE sku LIKE 'DAYS-%'`,[unitId,branchId]);
    await db.query("INSERT INTO product_barcodes(product_id,unit_id,code,symbology,primary_barcode) SELECT id,$1,'BAR-'||sku,'CODE128',true FROM products WHERE sku LIKE 'DAYS-%'",[unitId]);
    assert.equal((await one("SELECT count(*)::int AS n FROM products WHERE sku LIKE 'DAYS-%'")).n,120);
    productId=(await one("SELECT id FROM products WHERE sku='DAYS-1'")).id;
    supplierId=(await one("INSERT INTO suppliers(code,name) VALUES('QA-SUP','QA Wholesale') RETURNING id")).id;
    customerId=(await one("INSERT INTO customers(code,name,credit_limit) VALUES('QA-CRM','QA Cafe',500) RETURNING id")).id;
    const items=[{productId,unitId,quantity:20,unitCost:24}];
    const order=await post('purchases/orders',{supplierId,warehouseId,branchId,items},purchasing.session);
    for(const status of ['PENDING_APPROVAL','APPROVED'])await post('purchases/orders',{id:order.id,status},undefined,200,'PATCH');
    const receipt=await post('purchases/receipts',{supplierId,warehouseId,items,purchaseOrderId:order.id},receiver.session);
    assert.deepEqual(await sheet(),{qty:20,cost:24});
    supplierInvoice=await post('actions/supplier-invoice',{branchId,receiptId:receipt.id,supplierId,date:await businessDate(4),number:'QA-P1',amount:480},purchasing.session);
    await post('actions/supplier-payment',{id:supplierInvoice.id,method:'BANK',amount:200},finance.session);
  });
  await check('Day 2: credit sale and branch-scoped negative permission check',async()=>{
    oldSale=await sell(5,[{method:'CREDIT',amount:200}]);
    customerInvoice=await one('SELECT id,total FROM customer_invoices WHERE sale_id=$1',[oldSale.id]);
    assert.equal(Number(customerInvoice.total),200);
    assert.deepEqual(await sheet(),{qty:15,cost:24});
    await request('/api/finance/summary',undefined,403,'GET',cashier.session);
  });
  await check('Day 3: credit return, collection, supplier payment and weighted receipt',async()=>{
    const item=await one('SELECT id FROM sale_items WHERE sale_id=$1',[oldSale.id]);
    await post('returns',{saleId:oldSale.id,requestKey:randomUUID(),refundMethod:'CARD',items:[{saleItemId:item.id,quantity:2,condition:'RESELLABLE'}]},cashier.session);
    await post('actions/customer-payment',{id:customerInvoice.id,method:'CARD',amount:70},finance.session);
    await post('actions/supplier-payment',{id:supplierInvoice.id,method:'BANK',amount:180},finance.session);
    const receipt=await post('purchases/receipts',{supplierId,warehouseId,items:[{productId,unitId,quantity:17,unitCost:30}]},receiver.session);
    await post('actions/supplier-invoice',{branchId,receiptId:receipt.id,supplierId,date:await businessDate(2),number:'QA-P2',amount:510},purchasing.session);
    assert.deepEqual(await sheet(),{qty:34,cost:27});
  });
  await check('Day 4: reprice, change cost, split sale, transfer, retain original invoice',async()=>{
    const product=(await request('/api/products?q=DAYS-1')).data.products.find(p=>p.id===productId);
    await post('products',{...product,branchId,price:45,cost:30},undefined,200,'PATCH');
    const current=await sell(2,[{method:'CARD',amount:60},{method:'BANK',amount:30}]);
    assert.equal(current.total,90);
    const transfer=await post('transfers',{sourceWarehouseId:warehouseId,destinationWarehouseId:destination.id,items:[{productId,unitId,quantity:3}],requestKey:randomUUID()});
    for(const status of ['PENDING_APPROVAL','APPROVED','LOADED','IN_TRANSIT','RECEIVED'])await post('transfers/'+transfer.id+'/status',{status,requestKey:randomUUID()},undefined,200);
    assert.deepEqual(await sheet(),{qty:29,cost:27});
    const original=(await request('/api/sales/'+oldSale.id)).data;
    assert.deepEqual([original.items[0].unitPrice,original.total],[40,200]);
    const costs=(await db.query('SELECT unit_cost::float8 AS cost FROM sale_items WHERE product_id=$1 ORDER BY unit_cost',[productId])).rows;
    assert.deepEqual(costs,[{cost:24},{cost:27}]);
  });
  await check('Day 5: physical count and independent stock, COGS, revenue, AR and AP reconstruction',async()=>{
    await post('actions/stock-count',{warehouseId,productId,expectedQuantity:29,countedQuantity:28,notes:'QA shrinkage'},receiver.session);
    assert.deepEqual(await sheet(),{qty:28,cost:27});
    const final=await one(`SELECT
      (SELECT SUM(base_quantity)::float8 FROM inventory_movements WHERE product_id=$1) AS stock,
      (SELECT SUM(quantity*average_cost)::float8 FROM inventory_balances WHERE product_id=$1) AS valuation,
      (SELECT SUM(total-paid_total-credit_total)::float8 FROM customer_invoices WHERE customer_id=$2) AS ar,
      (SELECT SUM(total-paid_total-credit_total)::float8 FROM supplier_invoices WHERE supplier_id=$3) AS ap,
      (SELECT SUM(l.credit-l.debit)::float8 FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code='SYS-SALES') AS revenue,
      (SELECT SUM(l.debit-l.credit)::float8 FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code='SYS-COGS') AS cogs`,[productId,customerId,supplierId]);
    assert.deepEqual(final,{stock:31,valuation:837,ar:50,ap:610,revenue:210,cogs:126});
    assert.equal((await one('SELECT quantity::float8 AS qty FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[destination.id,productId])).qty,3);
  });
}
