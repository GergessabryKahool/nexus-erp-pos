import assert from 'node:assert/strict';
import { createHash,randomBytes,randomUUID } from 'node:crypto';
import { testUserGrantBoundaries } from './test-user-grant-boundaries.mjs';

export async function testApiRegressions({request,check,database,boot,main,other,warehouse,unit,base}) {
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d{4,5}$/);
  await testUserGrantBoundaries({request,check,database,main});
  const suffix=randomBytes(4).toString('hex');
  const create=async(label,deviceDetails={})=>(await request('/api/products',{sku:`API-${label}-${suffix}`,name:`API ${label}`,inventoryUnitId:unit.id,salesUnitId:unit.id,purchaseUnitId:unit.id,price:100,cost:60,taxRate:0,branchId:main.id,deviceDetails},201)).data;
  const receive=product=>request('/api/inventory/workspace',{requestKey:randomUUID(),warehouseId:warehouse.id,productId:product.id,action:'RECEIPT',quantity:product.identified?1:5,unitCost:60,notes:'API regression stock'},201);
  const balance=async product=>Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL',[warehouse.id,product.id])).rows[0]?.quantity||0);
  const snapshot=async()=>(await database.query('SELECT (SELECT count(*) FROM goods_receipts)::int AS receipts,(SELECT count(*) FROM goods_receipt_items)::int AS receipt_items,(SELECT count(*) FROM inventory_movements)::int AS movements,(SELECT count(*) FROM journal_entries)::int AS journals,(SELECT count(*) FROM audit_logs)::int AS audits')).rows[0];
  await check('glass appearance colors persist while invalid CSS leaves saved preferences unchanged',async()=>{
    const body={appearance:{sidebarColor:'rgba(13, 20, 36, 0.92)',cardColor:'rgba(15, 23, 42, 0.78)'},language:'ar',theme:'dark'};
    await request('/api/preferences',body,200,'PATCH');
    const saved=(await request('/api/preferences')).data;
    assert.deepEqual(saved.appearance,body.appearance);assert.equal(saved.theme,'dark');
    await request('/api/preferences',{appearance:{cardColor:'rgba(256,0,0,1)'}},400,'PATCH');
    assert.deepEqual((await request('/api/preferences')).data,saved);
  });
  await check('table drill-down retains an older open ticket beyond the global hundred-ticket window and respects branch scope',async()=>{
    const table=(await database.query("INSERT INTO restaurant_tables(branch_id,code,name,seats) VALUES($1,$2,'Floor audit table',4) RETURNING id",[main.id,`FLOOR-${suffix}`])).rows[0];
    const open=(await database.query("INSERT INTO restaurant_orders(order_number,branch_id,table_id,order_type,status,created_at) VALUES($1,$2,$3,'DINE_IN','NEW',now()-interval '2 days') RETURNING id",[`FLOOR-OPEN-${suffix}`,main.id,table.id])).rows[0];
    await database.query("INSERT INTO restaurant_orders(order_number,branch_id,table_id,order_type,status) SELECT $1||n::text,$2,$3,'DINE_IN','COMPLETED' FROM generate_series(1,101) n",[`FLOOR-CLOSED-${suffix}-`,main.id,table.id]);
    const global=(await request('/api/restaurant/orders')).data.orders;assert.ok(!global.some(order=>order.id===open.id));
    const scoped=(await request(`/api/restaurant/orders?tableId=${table.id}`)).data.orders;assert.equal(scoped.length,100);assert.equal(scoped[0].id,open.id);assert.ok(scoped.every(order=>order.tableId===table.id));
    const password=randomBytes(20).toString('hex'),username=`floor_other_${suffix}`;
    await request('/api/users',{username,password,displayName:'Other branch table viewer',branchId:other.id,permissions:['restaurant.tables']},201);
    const cookie=(await request('/api/auth/login',{username,password})).response.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await request(`/api/restaurant/orders?tableId=${table.id}`,undefined,200,'GET',cookie)).data.orders,[]);
    await request('/api/restaurant/orders?tableId=invalid',undefined,400);
  });
  await check('invalid explicit movement costs return 400 without changing stock, valuation or journals',async()=>{
    const product=await create('COST');await receive(product);
    const before=await snapshot(),stock=(await database.query('SELECT quantity,average_cost FROM inventory_balances WHERE product_id=$1',[product.id])).rows;
    const body={warehouseId:warehouse.id,productId:product.id,unitId:unit.id,movementType:'RECEIPT',quantity:1};
    for(const unitCost of [true,false,null,[],{},'bad','   ',-1])await request('/api/inventory/movements',{...body,unitCost},400);
    assert.deepEqual(await snapshot(),before);assert.deepEqual((await database.query('SELECT quantity,average_cost FROM inventory_balances WHERE product_id=$1',[product.id])).rows,stock);
    await request('/api/inventory/movements',{...body,unitCost:'60'},201);
    await request('/api/inventory/movements',body,201);
    assert.equal(await balance(product),7);
  });
  await check('malformed receipt lines return 400 and atomically roll back earlier valid lines',async()=>{
    const product=await create('RECEIPT');
    const supplier=(await request('/api/resources/suppliers',{code:`API-${suffix}`,name:'Receipt validation supplier',credit_limit:0,active:true},201)).data;
    const line={productId:product.id,unitId:unit.id,quantity:1,unitCost:60},before=await snapshot();
    for(const invalid of [null,false,[],17,'invalid'])await request('/api/purchases/receipts',{requestKey:randomUUID(),supplierId:supplier.id,warehouseId:warehouse.id,items:[line,invalid]},400);
    assert.deepEqual(await snapshot(),before);assert.equal(await balance(product),0);
    await request('/api/purchases/receipts',{requestKey:randomUUID(),supplierId:supplier.id,warehouseId:warehouse.id,items:[line]},201);assert.equal(await balance(product),1);
  });
  await check('branch backend operators cannot export the database and overview activity/counts stay in branch scope',async()=>{
    const permissions=['backend.view','backend.backup','backend.audit','backend.users'];
    const password=randomBytes(20).toString('hex');
    const scoped=(await request('/api/users',{username:`api_branch_${suffix}`,password,displayName:'Branch operator',branchId:main.id,permissions},201)).data;
    const foreign=(await request('/api/users',{username:`api_other_${suffix}`,password,displayName:'Other branch',branchId:other.id,permissions:['dashboard.view']},201)).data;
    await database.query("INSERT INTO audit_logs(user_id,action,entity_type) VALUES($1,'AUDIT_SCOPE_OWN','system'),($2,'AUDIT_SCOPE_OTHER','system')",[scoped.id,foreign.id]);
    const scopedCookie=(await request('/api/auth/login',{username:`api_branch_${suffix}`,password})).response.headers.get('set-cookie').split(';')[0];
    const before=(await database.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='DATABASE_BACKUP_EXPORTED'")).rows[0].n;
    await request('/api/admin/backup',undefined,403,'GET',scopedCookie);await request('/api/admin/backup',{},403,'POST',scopedCookie);
    const overview=(await request('/api/admin/overview',undefined,200,'GET',scopedCookie)).data;
    assert.equal(overview.capabilities.backup,false);assert.equal(Number(overview.counts.branches),1);
    assert.equal(Number(overview.counts.users),(await database.query('SELECT count(*)::int AS n FROM users WHERE branch_id=$1',[main.id])).rows[0].n);
    assert.ok(overview.activity.some(item=>item.action==='AUDIT_SCOPE_OWN'));assert.ok(!overview.activity.some(item=>item.action==='AUDIT_SCOPE_OTHER'));
    assert.ok(!overview.users.some(item=>item.id===foreign.id));
    const global=(await request('/api/admin/overview')).data;assert.equal(global.capabilities.backup,true);assert.ok(global.activity.some(item=>item.action==='AUDIT_SCOPE_OTHER'));
    await request('/api/admin/backup');assert.equal((await database.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='DATABASE_BACKUP_EXPORTED'")).rows[0].n,before);
  });
  await check('a concurrently retried partial return refunds and restocks once; a separate return remains possible',async()=>{
    const product=await create('RETURN');await receive(product);
    const sale=(await request('/api/sales',{requestKey:randomUUID(),branchId:main.id,warehouseId:warehouse.id,items:[{productId:product.id,unitId:unit.id,quantity:2}],payments:[{method:'CARD',amount:200}]},201)).data;
    const item=(await database.query('SELECT id FROM sale_items WHERE sale_id=$1',[sale.id])).rows[0];
    const body={requestKey:randomUUID(),saleId:sale.id,refundMethod:'CARD',notes:'Partial return retry fixture',items:[{saleItemId:item.id,quantity:1,condition:'RESELLABLE'}]};
    const responses=await Promise.all([request('/api/returns',body,201),request('/api/returns',body,201)]);
    assert.deepEqual(responses[0].data,responses[1].data);assert.equal(responses[0].data.refundTotal,100);assert.equal(await balance(product),4);
    const before=(await database.query('SELECT count(*)::int AS n,COALESCE(sum(refund_total),0) AS refunded FROM returns WHERE sale_id=$1',[sale.id])).rows[0];
    assert.equal(before.n,1);assert.equal(Number(before.refunded),100);
    assert.deepEqual((await request('/api/returns',body,201)).data,responses[0].data);
    await request('/api/returns',{...body,items:[{saleItemId:item.id,quantity:2}]},409);
    // A fresh request reaches the quantity check; a reused key is a conflict.
    await request('/api/returns',{...body,requestKey:randomUUID(),items:[{saleItemId:item.id,quantity:2}]},400);
    assert.deepEqual((await database.query('SELECT count(*)::int AS n,COALESCE(sum(refund_total),0) AS refunded FROM returns WHERE sale_id=$1',[sale.id])).rows[0],before);
    const second=(await request('/api/returns',{...body,requestKey:randomUUID()},201)).data;
    assert.notEqual(second.id,responses[0].data.id);assert.equal(await balance(product),5);
    assert.equal((await database.query('SELECT count(*)::int AS n FROM returns WHERE sale_id=$1',[sale.id])).rows[0].n,2);
  });
  await check('malformed recovery requests return validation errors without issuing tokens or changing credentials',async()=>{
    const before=(await database.query('SELECT count(*)::int AS n FROM password_reset_requests')).rows[0].n;
    const credentials=(await database.query('SELECT id,password_hash FROM users ORDER BY id')).rows;
    for(const body of [null,[],false,{}, {email:null},{email:true},{email:''},{email:'invalid'}])await request('/api/auth/password-reset/request',body,400,'POST','');
    const response=await fetch(base+'/api/auth/password-reset/request',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{',signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,400);
    assert.equal((await database.query('SELECT count(*)::int AS n FROM password_reset_requests')).rows[0].n,before);
    assert.deepEqual((await database.query('SELECT id,password_hash FROM users ORDER BY id')).rows,credentials);
  });
  await check('concurrent recovery requests enforce five per email and retain one live OTP without exposing recovery secrets',async()=>{
    const email=`api_recovery_${suffix}@example.test`,username=`api_recovery_${suffix}`,password=randomBytes(20).toString('hex');
    const user=(await request('/api/users',{username,password,email,displayName:'Recovery regression fixture',branchId:main.id,permissions:['dashboard.view']},201)).data;
    const original=(await database.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0].password_hash;
    for(const target of [email,`missing_api_${suffix}@example.test`]){
      const responses=await Promise.all(Array.from({length:6},async()=>{
        const response=await fetch(base+'/api/auth/password-reset/request',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({email:target}),signal:AbortSignal.timeout(10000)});
        return {status:response.status,data:await response.json()};
      }));
      assert.deepEqual(responses.map(row=>row.status).sort(),[200,200,200,200,200,429]);
      for(const {status,data} of responses){for(const field of ['developmentResetLink','code','token','codeHash'])assert.equal(data[field],undefined);if(status===200)assert.equal(typeof data.message,'string');}
      const fingerprint=createHash('sha256').update(target).digest('hex');
      const row=target===email
        ?(await database.query('SELECT count(*)::int AS n,count(*) FILTER(WHERE used_at IS NULL AND expires_at>now())::int AS live FROM password_reset_codes WHERE email=$1',[target])).rows[0]
        :(await database.query('SELECT count(*)::int AS n,count(*) FILTER(WHERE token_hash IS NOT NULL AND used_at IS NULL AND expires_at>now())::int AS live FROM password_reset_requests WHERE email_fingerprint=$1',[fingerprint])).rows[0];
      assert.equal(row.n,5);assert.equal(row.live,target===email?1:0);
    }
    assert.equal((await database.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0].password_hash,original);
    await request('/api/auth/login',{username,password});
  });
  await check('legacy stock count takes the device advisory before balance locking during concurrent posting',async()=>{
    const product={...await create('LOCK',{type:'PHONE',imei1:'866001000000010'}),identified:true};await receive(product);
    const blocker=await database.connect(),probe=await database.connect();let counted,issued;
    const observe=promise=>promise.then(value=>({value}),error=>({error}));
    const wait=async expected=>{
      const deadline=Date.now()+5000;
      while(Date.now()<deadline){const row=(await database.query("SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.datname=current_database() AND l.locktype='advisory' AND NOT l.granted AND a.query LIKE 'SELECT pg_advisory_xact_lock%'")).rows[0];if(row.n>=expected)return;await new Promise(resolve=>setTimeout(resolve,20));}
      throw new Error('Legacy stock count did not wait on the identified device advisory.');
    };
    try{
      await blocker.query('BEGIN');await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['device:'+product.id]);
      counted=observe(request('/api/actions/stock-count',{requestKey:randomUUID(),warehouseId:warehouse.id,productId:product.id,expectedQuantity:1,countedQuantity:2,notes:'Rejected extra physical device'},400));
      await wait(1);await probe.query('BEGIN');await probe.query('SELECT id FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND location_id IS NULL AND variant_id IS NULL FOR UPDATE NOWAIT',[warehouse.id,product.id]);await probe.query('ROLLBACK');
      issued=observe(request('/api/inventory/movements',{warehouseId:warehouse.id,productId:product.id,unitId:unit.id,movementType:'ISSUE',quantity:1,notes:'Concurrent issue fixture'},201));await wait(2);await blocker.query('ROLLBACK');
      for(const result of await Promise.all([counted,issued]))if(result.error)throw result.error;
      assert.equal(await balance(product),0);assert.equal((await database.query('SELECT count(*)::int AS n FROM stock_counts WHERE product_id=$1',[product.id])).rows[0].n,0);
    }finally{await probe.query('ROLLBACK');await blocker.query('ROLLBACK');probe.release();blocker.release();await Promise.all([counted,issued].filter(Boolean));}
  });
}
