import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';

export async function testInventory({request,check,database,boot,main,other,warehouse,otherWarehouse,unit}) {
  const suffix=randomBytes(4).toString('hex'),products=[];
  const create=async(label,deviceDetails={})=>{
    const sku=`INV-${label}-${suffix}`;
    const product=(await request('/api/products',{sku,name:`Inventory ${label}`,inventoryUnitId:unit.id,salesUnitId:unit.id,purchaseUnitId:unit.id,price:100,cost:60,taxRate:0,branchId:main.id,deviceDetails},201)).data;
    products.push(product.id);return{...product,sku};
  };
  const movement=(product,action,extra={})=>({requestKey:randomUUID(),warehouseId:warehouse.id,productId:product.id,action,notes:`Inventory regression ${action}`,...extra});
  const post=(body,status=201)=>request('/api/inventory/workspace',body,status);
  const balance=async product=>{
    const row=(await database.query('SELECT quantity,reserved_quantity,average_cost FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL',[warehouse.id,product.id])).rows[0];
    return{quantity:Number(row?.quantity||0),reserved:Number(row?.reserved_quantity||0),cost:Number(row?.average_cost||0)};
  };
  const state=async product=>(await database.query(`SELECT
    (SELECT count(*)::int FROM inventory_balances WHERE product_id=$1) AS balances,
    (SELECT COALESCE(sum(quantity),0)::text FROM inventory_balances WHERE product_id=$1) AS quantity,
    (SELECT count(*)::int FROM inventory_movements WHERE product_id=$1) AS movements,
    (SELECT count(*)::int FROM stock_counts WHERE product_id=$1) AS counts,
    (SELECT count(*)::int FROM journal_entries j JOIN inventory_movements m ON m.id=j.reference_id WHERE j.reference_type='inventory_movement' AND m.product_id=$1) AS journals
    `,[product.id])).rows[0];
  const workspaceRow=async(product,selectedWarehouse=warehouse.id,session)=>{
    const data=(await request('/api/inventory/workspace?'+new URLSearchParams({warehouseId:selectedWarehouse,q:product.sku}),undefined,200,'GET',session)).data;
    return data.balances.find(row=>row.id===product.id);
  };
  const reserve=async(product,quantity)=>{
    const order=(await request('/api/online',{requestKey:randomUUID(),warehouseId:warehouse.id,customerName:'Inventory regression buyer',customerPhone:'01012345678',address:'Inventory fixture address',deliveryMode:'DELIVERY',platform:'INVENTORY_TEST',externalReference:randomUUID(),shippingTotal:0,items:[{productId:product.id,quantity}]},201)).data;
    const confirmed=(await request('/api/online/'+order.id,{requestKey:randomUUID(),version:order.version,action:'confirm'})).data;
    return async()=>request('/api/online/'+order.id,{requestKey:randomUUID(),version:confirmed.version,action:'cancel',notes:'Release inventory test reservation'});
  };

  const accessory=await create('ACCESSORY');
  await check('normal accessory receipt of five updates cost once and exact retries cannot double stock',async()=>{
    const body=movement(accessory,'RECEIPT',{quantity:5,unitCost:10});
    const first=(await post(body)).data;
    assert.deepEqual((await post(body)).data,first);
    assert.deepEqual(await balance(accessory),{quantity:5,reserved:0,cost:10});
    assert.equal((await state(accessory)).movements,1);
    await post({...body,quantity:6},409);
    assert.deepEqual(await balance(accessory),{quantity:5,reserved:0,cost:10});
    const row=await workspaceRow(accessory);
    assert.equal(row.identified,false);assert.equal(row.received_before,true);
  });
  await check('counts, adjustments, issue and waste preserve reservations and reject stale or invalid submissions atomically',async()=>{
    await post(movement(accessory,'COUNT',{expectedQuantity:5,quantity:3}));
    const unreserve=await reserve(accessory,2);
    for(const body of [
      movement(accessory,'COUNT',{expectedQuantity:5,quantity:4}),
      movement(accessory,'COUNT',{expectedQuantity:3,quantity:1}),
      movement(accessory,'ISSUE',{quantity:2}),
      movement(accessory,'RECEIPT',{quantity:1,unitCost:10,notes:''}),
      movement(accessory,'RECEIPT',{quantity:-1}),
      movement(accessory,'UNKNOWN',{quantity:1}),
    ]){const before=await state(accessory);await post(body,400);assert.deepEqual(await state(accessory),before);}
    const same=movement(accessory,'COUNT',{expectedQuantity:3,quantity:3});
    const before=await state(accessory);await post(same);await post(same);
    assert.equal((await state(accessory)).movements,before.movements);
    assert.equal((await state(accessory)).counts,before.counts+1);
    await post(movement(accessory,'COUNT',{expectedQuantity:3,quantity:4,unitCost:10}));
    await post(movement(accessory,'ADJUSTMENT',{expectedQuantity:4,quantity:1,direction:'OUT'}));
    const adjusted=await state(accessory);
    await post(movement(accessory,'ADJUSTMENT',{expectedQuantity:4,quantity:1,direction:'IN',unitCost:10}),400);
    assert.deepEqual(await state(accessory),adjusted);
    await unreserve();
    await post(movement(accessory,'ISSUE',{quantity:1}));await post(movement(accessory,'WASTE',{quantity:2}));
    assert.deepEqual(await balance(accessory),{quantity:0,reserved:0,cost:10});
    await post(movement(accessory,'THRESHOLDS',{minStock:2,reorderLevel:5}));
    const row=await workspaceRow(accessory);assert.equal(Number(row.min_stock),2);assert.equal(Number(row.reorder_level),5);
  });

  const phone=await create('PHONE',{type:'PHONE',serial:`INV-${suffix}`,imei1:'866001000000001'});
  await check('identified device quantity five is rejected with an explanation before any stock or journal mutation',async()=>{
    const row=await workspaceRow(phone);assert.equal(row.identified,true);assert.equal(row.received_before,false);assert.equal(row.device_details.imei1,'866001000000001');
    const before=await state(phone);
    const error=(await post(movement(phone,'RECEIPT',{quantity:5,unitCost:10000}),400)).data.error;
    assert.match(error,/IMEI/);assert.match(error,/قطعة واحدة/);
    assert.deepEqual(await state(phone),before);
  });
  await check('one identified device can be received once, retries stay idempotent and counts remain zero or one',async()=>{
    const body=movement(phone,'RECEIPT',{quantity:1,unitCost:60});
    const first=(await post(body)).data;assert.deepEqual((await post(body)).data,first);
    const received=await state(phone);await post(movement(phone,'RECEIPT',{quantity:1,unitCost:60}),400);assert.deepEqual(await state(phone),received);
    assert.equal((await workspaceRow(phone)).received_before,true);
    const unreserve=await reserve(phone,1);
    const reserved=await state(phone);await post(movement(phone,'COUNT',{expectedQuantity:1,quantity:0}),400);assert.deepEqual(await state(phone),reserved);await unreserve();
    await post(movement(phone,'COUNT',{expectedQuantity:1,quantity:1}));
    await post(movement(phone,'COUNT',{expectedQuantity:1,quantity:0}));
    assert.deepEqual(await balance(phone),{quantity:0,reserved:0,cost:60});
    const empty=await state(phone);
    for(const body of [movement(phone,'COUNT',{expectedQuantity:1,quantity:1}),movement(phone,'COUNT',{expectedQuantity:0,quantity:1,unitCost:60}),movement(phone,'COUNT',{expectedQuantity:0,quantity:5,unitCost:60})]){await post(body,400);assert.deepEqual(await state(phone),empty);}
    const error=(await post(movement(phone,'RECEIPT',{quantity:1,unitCost:60}),400)).data.error;assert.match(error,/سبق استلام/);assert.deepEqual(await state(phone),empty);
    await post(movement(phone,'COUNT',{expectedQuantity:0,quantity:0}));
  });
  await check('branch-scoped workspace exposes device receipt history as a boolean without another branch stock or warehouse',async()=>{
    const elsewhere=await create('ELSEWHERE',{type:'PHONE',imei1:'866001000000002'});
    await post({...movement(elsewhere,'RECEIPT',{quantity:1,unitCost:60}),warehouseId:otherWarehouse.id});
    const username=`inventory_viewer_${suffix}`,password=randomBytes(20).toString('hex');
    await request('/api/users',{username,password,displayName:'Inventory viewer',branchId:main.id,permissions:['inventory.view']},201);
    const login=await request('/api/auth/login',{username,password});const session=login.response.headers.get('set-cookie').split(';')[0];
    const data=(await request('/api/inventory/workspace?'+new URLSearchParams({warehouseId:warehouse.id,q:`INV-ELSEWHERE-${suffix}`}),undefined,200,'GET',session)).data;
    assert.ok(data.warehouses.every(row=>row.branch_id===main.id));
    const row=data.balances.find(row=>row.id===elsewhere.id);assert.equal(row.identified,true);assert.equal(row.received_before,true);assert.equal(Number(row.quantity),0);
    assert.equal(typeof row.received_before,'boolean');assert.ok(!JSON.stringify(row).includes(otherWarehouse.id));assert.ok(!('total_quantity' in row));
    await request('/api/inventory/workspace?warehouseId='+otherWarehouse.id,undefined,403,'GET',session);
    await request('/api/inventory/workspace',movement(elsewhere,'RECEIPT',{quantity:1}),403,'POST',session);
  });

  await check('workspace waits for the device lock before its balance lock and runs concurrently with direct inventory posting',async()=>{
    const concurrent=await create('CONCURRENT',{type:'PHONE',imei1:'866001000000003'});
    await post(movement(concurrent,'RECEIPT',{quantity:1,unitCost:60}));
    const blocker=await database.connect(),probe=await database.connect();let workspace,direct;
    const observe=promise=>promise.then(value=>({value}),error=>({error}));
    const waitForBlocked=async expected=>{
      const deadline=Date.now()+5000;
      while(Date.now()<deadline){
        const row=(await database.query("SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.datname=current_database() AND l.locktype='advisory' AND NOT l.granted AND a.query LIKE 'SELECT pg_advisory_xact_lock%' ")).rows[0];
        if(row.n>=expected)return;await new Promise(resolve=>setTimeout(resolve,20));
      }
      throw new Error('Inventory request did not wait for the device advisory lock.');
    };
    try{
      await blocker.query('BEGIN');await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['device:'+concurrent.id]);
      workspace=observe(post(movement(concurrent,'ADJUSTMENT',{expectedQuantity:1,quantity:1,direction:'IN',unitCost:60}),400));
      await waitForBlocked(1);
      // This would fail under the previous balance-before-device lock order.
      await probe.query('BEGIN');await probe.query('SELECT id FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL FOR UPDATE NOWAIT',[warehouse.id,concurrent.id]);await probe.query('ROLLBACK');
      direct=observe(request('/api/inventory/movements',{warehouseId:warehouse.id,productId:concurrent.id,unitId:unit.id,movementType:'ISSUE',quantity:1,notes:'Concurrent raw posting'},201));
      await waitForBlocked(2);await blocker.query('ROLLBACK');
      for(const result of await Promise.all([workspace,direct]))if(result.error)throw result.error;
      assert.deepEqual(await balance(concurrent),{quantity:0,reserved:0,cost:60});assert.equal((await state(concurrent)).movements,2);
    }finally{
      await probe.query('ROLLBACK');await blocker.query('ROLLBACK');probe.release();blocker.release();
      await Promise.all([workspace,direct].filter(Boolean));
    }
  });
  await check('inventory movements, stock valuations, counts and posted journals reconcile after all inventory tools',async()=>{
    const rows=(await database.query(`SELECT p.id,COALESCE((SELECT sum(b.quantity) FROM inventory_balances b WHERE b.product_id=p.id),0) AS stock,
      COALESCE((SELECT sum(m.base_quantity) FROM inventory_movements m WHERE m.product_id=p.id),0) AS movements
      FROM products p WHERE p.id=ANY($1::uuid[])`,[products])).rows;
    for(const row of rows)assert.equal(Number(row.stock),Number(row.movements));
    const value=Number((await database.query('SELECT COALESCE(sum(quantity*average_cost),0) AS n FROM inventory_balances WHERE product_id=ANY($1::uuid[])',[products])).rows[0].n);
    const ledger=Number((await database.query(`SELECT COALESCE(sum(l.debit-l.credit),0) AS n FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_entry_id JOIN inventory_movements m ON m.id=j.reference_id
      WHERE a.code='SYS-INVENTORY' AND j.reference_type='inventory_movement' AND j.status='POSTED' AND m.product_id=ANY($1::uuid[])`,[products])).rows[0].n);
    assert.equal(value,ledger);
    assert.deepEqual((await database.query("SELECT j.id FROM journal_entries j JOIN journal_lines l ON l.journal_entry_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING ABS(SUM(l.debit-l.credit))>0.0001")).rows,[]);
  });
}
