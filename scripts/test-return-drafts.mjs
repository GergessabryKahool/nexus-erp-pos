import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';

export async function testReturnDrafts({request,check,database,main,warehouse,unit,base,adminCookie}) {
  const suffix=randomBytes(4).toString('hex');
  const create=async(label,extra={})=>(await request('/api/products',{sku:`DRAFT-${label}-${suffix}`,name:`Draft ${label}`,inventoryUnitId:unit.id,salesUnitId:unit.id,purchaseUnitId:unit.id,branchId:main.id,price:100,cost:60,taxRate:0,...extra},201)).data;
  const receive=(product,quantity=5)=>request('/api/inventory/movements',{warehouseId:warehouse.id,productId:product.id,unitId:unit.id,movementType:'RECEIPT',quantity,unitCost:60},201);
  const stock=async product=>Number((await database.query('SELECT COALESCE(SUM(quantity),0) AS n FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2',[product.id,warehouse.id])).rows[0].n);
  const sell=async(product,quantity=1,extra={})=>(await request('/api/sales',{requestKey:randomUUID(),branchId:main.id,warehouseId:warehouse.id,items:[{productId:product.id,unitId:unit.id,quantity}],payments:[{method:'CARD',amount:100*quantity}],...extra},201)).data;
  const draft=async sale=>{
    const item=(await database.query('SELECT id,quantity FROM sale_items WHERE sale_id=$1',[sale.id])).rows[0];
    return (await request('/api/returns',{requestKey:randomUUID(),saleId:sale.id,refundMethod:'CARD',asDraft:true,items:[{saleItemId:item.id,quantity:Number(item.quantity),condition:'RESELLABLE'}]},201)).data;
  };
  const approve=(record,expected=200)=>request('/api/returns',{action:'approve',returnId:record.id},expected,'PATCH');
  const failures=[];
  const verify=async(name,fn)=>{try{await check(name,fn);}catch(error){failures.push(name);console.error(`FAIL ${name}: ${error.message}`);}};
  await verify('concurrent approval of overlapping drafts cannot refund or restock more than sold',async()=>{
    const product=await create('concurrent');await receive(product);
    const sale=await sell(product,2),first=await draft(sale),second=await draft(sale);
    const results=await Promise.all([first,second].map(async record=>{
      const response=await fetch(base+'/api/returns',{method:'PATCH',headers:{Origin:base,Cookie:adminCookie,'Content-Type':'application/json'},body:JSON.stringify({action:'approve',returnId:record.id}),signal:AbortSignal.timeout(10000)});
      return {status:response.status,body:await response.json()};
    }));
    assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);
    assert.equal(await stock(product),5);
    const totals=(await database.query("SELECT COUNT(*) FILTER(WHERE status='COMPLETED')::int AS completed,SUM(refund_total) FILTER(WHERE status='COMPLETED') AS refunded FROM returns WHERE sale_id=$1",[sale.id])).rows[0];
    assert.equal(totals.completed,1);assert.equal(Number(totals.refunded),200);
    const winner=results.find(result=>result.status===200).body;
    await approve(winner,400);assert.equal(await stock(product),5);
    const loser=[first,second].find(record=>record.id!==winner.id);
    await request('/api/returns',{action:'void',returnId:loser.id},200,'PATCH');
    await approve(loser,400);assert.equal(await stock(product),5);
  });
  await verify('draft approval recalculates credit settlement after an intervening invoice payment',async()=>{
    const product=await create('credit');await receive(product);
    const customer=(await request('/api/resources/customers',{code:`DRAFT-CUSTOMER-${suffix}`,name:'Draft credit customer',credit_limit:1000,active:true},201)).data;
    const sale=await sell(product,1,{customerId:customer.id,payments:[{method:'CREDIT',amount:100}]}),record=await draft(sale);
    assert.equal(record.creditTotal,100);assert.equal(record.refundTotal,0);
    const invoice=(await database.query('SELECT id FROM customer_invoices WHERE sale_id=$1',[sale.id])).rows[0];
    await request('/api/actions/customer-payment',{requestKey:randomUUID(),id:invoice.id,amount:100,method:'CARD',reference:'Paid after draft'},201);
    const approved=(await approve(record)).data;
    assert.equal(approved.id,record.id);assert.equal(approved.creditTotal,0);assert.equal(approved.refundTotal,100);
    const settled=(await database.query('SELECT total,paid_total,credit_total FROM customer_invoices WHERE id=$1',[invoice.id])).rows[0];
    assert.equal(Number(settled.paid_total)+Number(settled.credit_total),Number(settled.total));
    assert.equal(await stock(product),5);
  });
  await verify('batch tracked draft returns restore the original sale allocation exactly once',async()=>{
    const product=await create('batch',{trackBatches:true});
    const supplier=(await request('/api/resources/suppliers',{code:`DRAFT-SUP-${suffix}`,name:'Draft supplier',credit_limit:0,active:true},201)).data;
    await request('/api/purchases/receipts',{requestKey:randomUUID(),supplierId:supplier.id,warehouseId:warehouse.id,items:[{productId:product.id,unitId:unit.id,quantity:5,unitCost:60,lotCode:`DRAFT-LOT-${suffix}`,expiresOn:'2099-12-31'}]},201);
    const sale=await sell(product),record=await draft(sale);
    const before=(await database.query('SELECT id,quantity FROM inventory_batches WHERE product_id=$1',[product.id])).rows[0];assert.equal(Number(before.quantity),4);
    const approved=(await approve(record)).data;assert.equal(approved.id,record.id);assert.equal(await stock(product),5);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_batches WHERE id=$1',[before.id])).rows[0].quantity),5);
    assert.equal(Number((await database.query('SELECT SUM(returned_quantity) AS n FROM sale_item_batches WHERE sale_item_id IN (SELECT id FROM sale_items WHERE sale_id=$1)',[sale.id])).rows[0].n),1);
  });
  await verify('bundle draft approval restores component stock instead of the virtual bundle product',async()=>{
    const component=await create('component');await receive(component);
    const bundle=await create('bundle',{trackInventory:false,bundleEnabled:true,bundleItems:[{productId:component.id,quantity:2}]});
    const sale=await sell(bundle),record=await draft(sale);assert.equal(await stock(component),3);
    const approved=(await approve(record)).data;assert.equal(approved.id,record.id);assert.equal(await stock(component),5);assert.equal(await stock(bundle),0);
  });
  if(failures.length)throw new Error('Draft return regression failures: '+failures.join('; '));
}
