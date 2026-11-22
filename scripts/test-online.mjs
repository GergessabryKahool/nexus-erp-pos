import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';

export async function testOnline({request,check,database,boot,main,other,warehouse,otherWarehouse,unit}){
  const requestKey=()=>randomUUID();
  const cashierShift=(await database.query("SELECT s.id FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND r.branch_id=$2 AND s.status='OPEN'",[boot.actor.id,main.id])).rows[0];
  if(!cashierShift){const register=(await database.query('SELECT id FROM cash_registers WHERE branch_id=$1 AND active LIMIT 1',[main.id])).rows[0];await request('/api/shifts',{action:'open',branchId:main.id,cashRegisterId:register.id,openingCash:1000},201);}
  const drawer=async()=>Number((await database.query("SELECT s.expected_cash FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND r.branch_id=$2 AND s.status='OPEN'",[boot.actor.id,main.id])).rows[0].expected_cash);
  let actorCookie,viewerCookie,productId,lotId,courier,order;
  const permissions=['online.view','online.create','online.import','online.prepare','online.dispatch','online.deliver','online.return','online.finance','online.couriers','online.print'];
  await check('online roles open their workspace without unrelated sales or stock permissions',async()=>{
    for(const [name,grants] of [['online_operator',permissions],['online_viewer',['online.view']]]){
      const password=randomBytes(20).toString('hex');await request('/api/users',{username:name,displayName:name,password,branchId:main.id,permissions:grants},201);
      const login=await request('/api/auth/login',{username:name,password});const cookie=login.response.headers.get('set-cookie').split(';')[0];
      if(name==='online_operator')actorCookie=cookie;else viewerCookie=cookie;
      const workspace=(await request('/api/online',undefined,200,'GET',cookie)).data;
      assert.ok(workspace.branches.every(branch=>branch.id===main.id));
      await request('/api/products',undefined,403,'GET',cookie);
      await request('/api/online?branchId='+other.id,undefined,403,'GET',cookie);
    }
    await request('/api/online',undefined,401,'GET','');
    await request('/api/online',{requestKey:requestKey()},403,'POST',viewerCookie);
    await request('/api/online/couriers',{requestKey:requestKey()},403,'POST',viewerCookie);
    await request('/api/online/finance',{requestKey:requestKey()},403,'POST',viewerCookie);
  });
  await check('inventory receiving is idempotent and preserves batch quantities and costs',async()=>{
    productId=(await request('/api/products',{sku:'ONLINE-REGRESSION',name:'Online tracked product',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:main.id,price:100,cost:60,taxRate:0,trackBatches:true},201)).data.id;
    const movement={requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'RECEIPT',quantity:20,unitCost:60,lotCode:'WEB-LOT',expiresOn:'2099-01-01',notes:'Test initial stock'};
    const first=(await request('/api/inventory/workspace',movement,201)).data;
    assert.deepEqual((await request('/api/inventory/workspace',movement,201)).data,first);
    const balance=(await database.query('SELECT quantity,average_cost FROM inventory_balances WHERE product_id=$1',[productId])).rows[0];
    assert.equal(Number(balance.quantity),20);assert.equal(Number(balance.average_cost),60);
    lotId=(await database.query('SELECT id FROM inventory_batches WHERE product_id=$1',[productId])).rows[0].id;
    await request('/api/inventory/workspace',movement,403,'POST',viewerCookie);
    await request('/api/inventory/workspace',{...movement,quantity:2},409);
  });
  await check('inventory counts post variance and reject stale balances and missing reasons',async()=>{
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'COUNT',expectedQuantity:20,quantity:18,notes:'Counted 18'},201);
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'COUNT',expectedQuantity:20,quantity:30,notes:'Stale count'},400);
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'WASTE',quantity:1,notes:''},400);
    assert.equal(Number((await database.query('SELECT quantity FROM inventory_batches WHERE id=$1',[lotId])).rows[0].quantity),18);
  });
  const balance=async()=>{const b=(await database.query('SELECT quantity,reserved_quantity FROM inventory_balances WHERE product_id=$1 AND warehouse_id=$2',[productId,warehouse.id])).rows[0];return{stock:Number(b.quantity),reserved:Number(b.reserved_quantity)};};
  const newOrder=(extra={})=>({requestKey:requestKey(),warehouseId:warehouse.id,customerName:'Online test buyer',customerPhone:'01012345678',address:'Test delivery address',deliveryMode:'DELIVERY',platform:'TEST',externalReference:randomUUID(),shippingTotal:20,items:[{productId,quantity:2}],...extra});
  const action=async(target,kind,extra={},expected=200,session=actorCookie)=>{
    const result=(await request('/api/online/'+target.id,{requestKey:requestKey(),version:target.version,action:kind,...extra},expected,'POST',session)).data;
    if(expected===200){target.version=result.version;target.status=result.status;Object.assign(target,result);}return result;
  };
  await check('online drafts save snapshots once without moving inventory and cannot cross branches',async()=>{
    const body=newOrder();order=(await request('/api/online',body,201,'POST',actorCookie)).data;
    assert.equal(order.total,220);assert.equal((await request('/api/online',body,201,'POST',actorCookie)).data.id,order.id);
    assert.deepEqual(await balance(),{stock:18,reserved:0});
    await request('/api/online',{...newOrder(),warehouseId:otherWarehouse.id},403,'POST',actorCookie);
    await request('/api/online/'+order.id,{...body,requestKey:requestKey(),version:999},400,'PATCH',actorCookie);
    await action(order,'confirm',{},403,viewerCookie);
    const body2={...body,requestKey:requestKey(),version:order.version,notes:'Edited before confirmation'};
    const edited=(await request('/api/online/'+order.id,body2,200,'PATCH',actorCookie)).data;order.version=edited.version;
    const courierBody={requestKey:requestKey(),branchId:main.id,name:'Online test courier',phone:'01112345678'};
    courier=(await request('/api/online/couriers',courierBody,200,'POST',actorCookie)).data;
  });
  await check('confirming online orders reserves stock and prevents counts below reservations',async()=>{
    await action(order,'confirm');assert.deepEqual(await balance(),{stock:18,reserved:2});
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'COUNT',expectedQuantity:18,quantity:1,notes:'Below reservations'},400);
    await action(order,'confirm',{},400);
    await request('/api/online/'+order.id,{...newOrder(),version:order.version},400,'PATCH',actorCookie);
  });
  await check('courier assignment can be reversed before dispatch and rejects cross-branch couriers',async()=>{
    await action(order,'prepare');
    const foreign=(await request('/api/online/couriers',{requestKey:requestKey(),branchId:other.id,name:'Foreign courier'},200)).data;
    await action(order,'assign',{courierId:foreign.id},400);
    await action(order,'assign',{courierId:courier.id});await action(order,'unassign');assert.deepEqual(await balance(),{stock:18,reserved:2});await action(order,'assign',{courierId:courier.id});
    await request('/api/online/couriers',{requestKey:requestKey(),id:courier.id,branchId:main.id,name:'Online test courier',active:false},400,'POST',actorCookie);
  });
  await check('dispatch retries issue stock once and move its value into courier transit',async()=>{
    const body={requestKey:requestKey(),version:order.version,action:'dispatch'};
    const results=await Promise.all([request('/api/online/'+order.id,body,200,'POST',actorCookie),request('/api/online/'+order.id,body,200,'POST',actorCookie)]);
    assert.deepEqual(results[0].data,results[1].data);Object.assign(order,results[0].data);
    assert.deepEqual(await balance(),{stock:16,reserved:0});
    assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance),0);
    assert.equal(Number((await database.query("SELECT sum(l.debit-l.credit) AS balance FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code='SYS-ONLINE-STOCK'")).rows[0].balance),120);
    await action(order,'unassign',{},400);
  });
  let cashBefore;
  await check('delivery creates one online sale, retains shipping and adds courier receivable without cash',async()=>{
    cashBefore=await drawer();await action(order,'deliver');assert.ok(order.saleId);assert.equal(await drawer(),cashBefore);assert.deepEqual(await balance(),{stock:16,reserved:0});
    const sale=(await database.query('SELECT total,shipping_total FROM sales WHERE id=$1',[order.saleId])).rows[0];assert.equal(Number(sale.total),220);assert.equal(Number(sale.shipping_total),20);
    assert.equal((await database.query('SELECT method FROM sale_payments WHERE sale_id=$1',[order.saleId])).rows[0].method,'COURIER');
    assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance),220);
    assert.equal((await request('/api/sales/'+order.saleId)).data.shipping,20);
    await action(order,'deliver',{},400);
    await request('/api/sales',{branchId:main.id,warehouseId:warehouse.id,items:[{productId,unitId:unit.id,quantity:1}],payments:[{method:'COURIER',amount:100}]},400);
  });
  await check('courier collection, approved expenses and advances reconcile cash and forbid overcollection',async()=>{
    const collection={requestKey:requestKey(),courierId:courier.id,kind:'COLLECTION',amount:100,notes:'Partial cash received'};
    const first=(await request('/api/online/finance',collection)).data;assert.equal(first.balance,120);
    assert.deepEqual((await request('/api/online/finance',collection)).data,first);assert.equal(await drawer(),cashBefore+100);
    await request('/api/online/finance',{...collection,requestKey:requestKey(),amount:121},400);
    await request('/api/online/finance',{requestKey:requestKey(),courierId:courier.id,kind:'EXPENSE',amount:20,notes:'Approved delivery expense'});
    await request('/api/online/finance',{...collection,requestKey:requestKey()});assert.equal(await drawer(),cashBefore+200);
    await request('/api/online/finance',{...collection,requestKey:requestKey(),kind:'ADVANCE',amount:10});assert.equal(await drawer(),cashBefore+190);
    await request('/api/online/finance',{...collection,requestKey:requestKey(),amount:10});assert.equal(await drawer(),cashBefore+200);
    assert.equal(Number((await database.query('SELECT balance FROM online_couriers WHERE id=$1',[courier.id])).rows[0].balance),0);
  });
  await check('delivered returns restore original batches and refund goods once without delivery fees',async()=>{
    const soldItem=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[order.saleId])).rows[0];
    await request('/api/returns',{saleId:order.saleId,items:[{saleItemId:soldItem.id,quantity:2}],refundMethod:'CARD'},400);
    await action(order,'request-return',{notes:'Customer returned order'});
    const returned=await action(order,'receive-return',{condition:'RESELLABLE',refundMethod:'CARD',notes:'Goods inspected'});assert.equal(returned.refundTotal,200);
    assert.deepEqual(await balance(),{stock:18,reserved:0});assert.equal(Number((await database.query('SELECT quantity FROM inventory_batches WHERE id=$1',[lotId])).rows[0].quantity),18);
    await action(order,'receive-return',{condition:'RESELLABLE',notes:'Duplicate'},400);
  });
  await check('undelivered damaged returns clear transit value without restocking or creating revenue',async()=>{
    const failed=(await request('/api/online',newOrder({items:[{productId,quantity:3}]}),201,'POST',actorCookie)).data;
    for(const kind of ['confirm','prepare','assign','dispatch'])await action(failed,kind,{courierId:courier.id});
    await action(failed,'request-return',{notes:'Rejected by customer'});await action(failed,'receive-return',{notes:'Spoiled meat',condition:'DAMAGED'});
    assert.deepEqual(await balance(),{stock:15,reserved:0});
    assert.equal((await database.query('SELECT sale_id FROM online_orders WHERE id=$1',[failed.id])).rows[0].sale_id,null);
    assert.equal(Number((await database.query("SELECT sum(l.debit-l.credit) AS balance FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code='SYS-ONLINE-STOCK'")).rows[0].balance),0);
  });
  await check('pickup orders issue stock and record direct payment without a courier',async()=>{
    const pickup=(await request('/api/online',newOrder({deliveryMode:'PICKUP',shippingTotal:0,items:[{productId,quantity:1}]}),201,'POST',actorCookie)).data;
    await action(pickup,'confirm');await action(pickup,'prepare');await action(pickup,'assign',{courierId:courier.id},400);
    await action(pickup,'deliver',{paymentMethod:'CARD'});assert.deepEqual(await balance(),{stock:14,reserved:0});
    assert.equal((await database.query('SELECT method FROM sale_payments WHERE sale_id=$1',[pickup.saleId])).rows[0].method,'CARD');
  });
  await check('draft cancellation releases reservations and exchange orders link to delivered originals',async()=>{
    const pending=(await request('/api/online',newOrder({exchangeForId:order.id}),201,'POST',actorCookie)).data;
    await action(pending,'confirm');assert.deepEqual(await balance(),{stock:14,reserved:2});await action(pending,'cancel',{notes:'No replacement needed'});assert.deepEqual(await balance(),{stock:14,reserved:0});
    assert.equal((await database.query('SELECT exchange_for_id FROM online_orders WHERE id=$1',[pending.id])).rows[0].exchange_for_id,order.id);
  });
  await check('online imports report per-order errors and prevent duplicate external orders',async()=>{
    const good=newOrder({externalReference:'IMPORT-ONLINE-1'});const bad=newOrder({items:[{productId:randomUUID(),quantity:1}]});
    const result=(await request('/api/online/import',{orders:[good,bad]},207,'POST',actorCookie)).data;
    assert.equal(result.imported,1);assert.equal(result.failed,1);
    const duplicate=(await request('/api/online/import',{orders:[{...good,requestKey:requestKey()}]},207,'POST',actorCookie)).data;assert.equal(duplicate.failed,1);
    const retry=(await request('/api/online/import',{orders:[good]},201,'POST',actorCookie)).data;assert.equal(retry.results[0].id,result.results[0].id);
    assert.deepEqual(await balance(),{stock:14,reserved:0});
  });
  await check('inventory expiry corrections and thresholds persist with audit and expired lots block reservations',async()=>{
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'THRESHOLDS',minStock:15,reorderLevel:25,notes:'New minimum'},201);
    const expiry={requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'BATCH_EXPIRY',batchId:lotId,expectedExpiry:'2099-01-01',expiresOn:'2000-01-01',notes:'Supplier expiry correction'};
    await request('/api/inventory/workspace',expiry,201);
    await request('/api/inventory/workspace',{...expiry,requestKey:requestKey(),expiresOn:'2099-01-01'},400);
    const expired=(await request('/api/online',newOrder(),201,'POST',actorCookie)).data;await action(expired,'confirm',{},400);
    const workspace=(await request('/api/inventory/workspace?warehouseId='+warehouse.id+'&q=ONLINE-REGRESSION&low=true')).data;assert.equal(workspace.balances.length,1);assert.equal(workspace.batches.find(row=>row.id===lotId).expired,true);
    await request('/api/inventory/workspace',{...expiry,requestKey:requestKey(),expectedExpiry:'2000-01-01',expiresOn:'2099-01-01'},201);
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'ADJUSTMENT',expectedQuantity:14,quantity:1,direction:'IN',batchId:lotId,unitCost:60,notes:'Reconcile found item'},201);
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'ISSUE',quantity:1,notes:'Operational issue'},201);
    await request('/api/inventory/workspace',{requestKey:requestKey(),warehouseId:warehouse.id,productId,action:'WASTE',quantity:1,batchId:lotId,notes:'Spoiled unit'},201);
    assert.deepEqual(await balance(),{stock:13,reserved:0});
    assert.ok((await database.query("SELECT 1 FROM audit_logs WHERE entity_id=$1 AND action='INVENTORY_BATCH_EXPIRY_UPDATED'",[lotId])).rowCount>=2);
  });
  await check('online journals balance, branch reads stay scoped and view-only roles cannot see courier finances',async()=>{
    const result=(await request('/api/online',undefined,200,'GET',viewerCookie)).data;assert.ok(result.couriers.every(row=>row.balance===null));assert.deepEqual(result.transactions,[]);
    assert.ok(result.orders.every(row=>row.branch_id===main.id));assert.ok(result.orders.every(row=>!('stock_value' in row)));
    const mismatch=(await database.query("SELECT j.id FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING ABS(SUM(l.debit-l.credit))>0.0001")).rows;assert.deepEqual(mismatch,[]);
    const courierLedger=Number((await database.query("SELECT sum(l.debit-l.credit) AS balance FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code='SYS-COURIER'")).rows[0].balance);const balances=Number((await database.query('SELECT sum(balance) AS total FROM online_couriers')).rows[0].total);assert.equal(courierLedger,balances);
  });
}
