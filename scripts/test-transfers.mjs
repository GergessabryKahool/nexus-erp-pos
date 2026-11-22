import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

export async function testTransfers({request,check,database,boot,unit}) {
  const suffix=randomBytes(4).toString('hex');
  const central=boot.branches.find(b=>b.code==='CENTRAL'),mah=boot.branches.find(b=>b.code==='MAHATTA'),gamal=boot.branches.find(b=>b.code==='GAMAL');
  const source=boot.warehouses.find(w=>w.branchId===central?.id),destination=boot.warehouses.find(w=>w.branchId===mah?.id),other=boot.warehouses.find(w=>w.branchId===gamal?.id);
  await check('requested branches have warehouses and retail registers; distribution warehouse is selected by default',async()=>{
    assert.equal(central.name,'مخزن الرئيسي');assert.equal(mah.name,'محطه');assert.equal(gamal.name,'جمال');
    assert.ok(source&&destination&&other);
    assert.equal((await request('/api/inventory/workspace')).data.warehouseId,source.id);
    assert.equal((await database.query('SELECT count(*)::int AS n FROM cash_registers WHERE branch_id=ANY($1::uuid[])',[[mah.id,gamal.id]])).rows[0].n,2);
    assert.equal((await request('/api/transfers')).data.sources[0].id,source.id);
  });
  async function user(label,branchId,permissions){const username=`transfer_${label}_${suffix}`,password=randomBytes(20).toString('hex');await request('/api/users',{username,displayName:label,password,branchId,permissions},201);return (await request('/api/auth/login',{username,password})).response.headers.get('set-cookie').split(';')[0];}
  const sender=await user('sender',central.id,['transfers.create','transfers.approve','transfers.dispatch']);
  const receiver=await user('receiver',mah.id,['transfers.receive']);
  const outsider=await user('outsider',gamal.id,['transfers.receive']);
  const product=(await request('/api/products',{sku:`TR-${suffix}`,name:'Transfer test product',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:central.id,price:25,cost:10,taxRate:0},201)).data;
  await request('/api/inventory/movements',{productId:product.id,warehouseId:source.id,unitId:unit.id,quantity:50,unitCost:10,movementType:'RECEIPT'},201);
  const body={sourceWarehouseId:source.id,destinationWarehouseId:destination.id,items:[{productId:product.id,unitId:unit.id,quantity:5}],requestKey:randomUUID()};
  const state=(id,status,key=randomUUID(),cookie=sender,expected=200)=>request(`/api/transfers/${id}/status`,{status,requestKey:key},expected,'POST',cookie);
  const balance=async warehouseId=>Number((await database.query('SELECT quantity FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2 AND variant_id IS NULL AND location_id IS NULL',[warehouseId,product.id])).rows[0]?.quantity||0);
  let transfer;
  await check('transfer-only staff can choose external destinations without reading their inventory',async()=>{
    const data=(await request('/api/transfers',undefined,200,'GET',sender)).data;
    assert.ok(data.destinations.some(w=>w.id===destination.id));assert.ok(data.products.some(p=>p.id===product.id));
    assert.ok(data.sources.every(w=>w.branchId===central.id));assert.ok(data.balances.every(b=>b.warehouseId===source.id));
    await request('/api/inventory/workspace',undefined,403,'GET',sender);
    await request('/api/transfers',{...body,sourceWarehouseId:other.id},403,'POST',sender);
    const read=(await request('/api/transfers',undefined,200,'GET',receiver)).data;
    assert.equal(read.canCreate,false);assert.deepEqual(read.balances,[]);assert.deepEqual(read.products,[]);
  });
  await check('concurrent transfer creation retries save exactly one draft and reject reuse for different items',async()=>{
    const results=await Promise.all([request('/api/transfers',body,201,'POST',sender),request('/api/transfers',body,201,'POST',sender)]);
    transfer=results[0].data;assert.equal(results[1].data.id,transfer.id);assert.equal(await balance(source.id),50);
    await request('/api/transfers',{...body,notes:'changed'},409,'POST',sender);
  });
  await check('transfer payload validation rejects null lines, missing units, incompatible units and inactive destinations',async()=>{
    for(const bad of [null,[],{...body,items:[null]},{...body,items:[]},{...body,items:[{productId:product.id,quantity:1}]},{...body,items:[...body.items,...body.items]},{...body,sourceWarehouseId:destination.id}])await request('/api/transfers',bad,400);
    await request('/api/transfers',{...body,requestKey:randomUUID(),items:[{...body.items[0],unitId:boot.units.find(u=>u.code==='kg').id}]},400);
    await database.query('UPDATE branches SET active=false WHERE id=$1',[gamal.id]);
    try{await request('/api/transfers',{...body,destinationWarehouseId:other.id,requestKey:randomUUID()},400);}finally{await database.query('UPDATE branches SET active=true WHERE id=$1',[gamal.id]);}
  });
  await check('approval and loading do not move stock; dispatch and receiving retries move it once with branch isolation',async()=>{
    await state(transfer.id,'RECEIVED',randomUUID(),receiver,400);
    for(const status of ['PENDING_APPROVAL','APPROVED','LOADED'])await state(transfer.id,status);
    assert.equal(await balance(source.id),50);assert.equal(await balance(destination.id),0);
    const dispatchKey=randomUUID();await Promise.all([state(transfer.id,'IN_TRANSIT',dispatchKey),state(transfer.id,'IN_TRANSIT',dispatchKey)]);
    assert.equal(await balance(source.id),45);assert.equal(await balance(destination.id),0);
    await state(transfer.id,'RECEIVED',randomUUID(),outsider,403);
    const receiveKey=randomUUID();await Promise.all([state(transfer.id,'RECEIVED',receiveKey,receiver),state(transfer.id,'RECEIVED',receiveKey,receiver)]);
    assert.equal(await balance(destination.id),5);
    assert.equal((await database.query("SELECT count(*)::int AS n FROM inventory_movements WHERE reference_type='stock_transfer' AND reference_id=$1",[transfer.id])).rows[0].n,2);
    const visible=(await request('/api/transfers',undefined,200,'GET',receiver)).data.transfers.find(t=>t.id===transfer.id);
    assert.equal(visible.items[0].receivedQuantity,5);
    assert.ok(!(await request('/api/transfers',undefined,200,'GET',outsider)).data.transfers.some(t=>t.id===transfer.id));
  });
  await check('insufficient stock rolls back every line and leaves transfer loaded',async()=>{
    const second=(await request('/api/products',{sku:`TR2-${suffix}`,name:'Transfer empty product',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:central.id,price:10,cost:3,taxRate:0},201)).data;
    const created=(await request('/api/transfers',{...body,requestKey:randomUUID(),items:[body.items[0],{productId:second.id,unitId:unit.id,quantity:1}]},201)).data;
    for(const status of ['PENDING_APPROVAL','APPROVED','LOADED'])await state(created.id,status);
    await state(created.id,'IN_TRANSIT',randomUUID(),sender,400);
    assert.equal(await balance(source.id),45);
    assert.equal((await database.query('SELECT status FROM stock_transfers WHERE id=$1',[created.id])).rows[0].status,'LOADED');
    assert.equal((await database.query('SELECT count(*)::int AS n FROM inventory_movements WHERE reference_id=$1',[created.id])).rows[0].n,0);
  });
  await check('receipt preserves dispatched base quantities and costs if unit conversion changes and product is archived in transit',async()=>{
    const box=boot.units.find(u=>u.code==='box');
    await database.query('INSERT INTO product_unit_conversions(product_id,unit_id,factor) VALUES($1,$2,4)',[product.id,box.id]);
    const created=(await request('/api/transfers',{...body,requestKey:randomUUID(),items:[{productId:product.id,unitId:box.id,quantity:2}]},201)).data;
    for(const status of ['PENDING_APPROVAL','APPROVED','LOADED','IN_TRANSIT'])await state(created.id,status);
    assert.equal(await balance(source.id),37);
    await database.query('UPDATE product_unit_conversions SET factor=9 WHERE product_id=$1',[product.id]);
    await request('/api/products',{id:product.id},200,'DELETE');
    await state(created.id,'RECEIVED',randomUUID(),receiver);
    assert.equal(await balance(destination.id),13);
    assert.equal(Number((await database.query('SELECT average_cost FROM inventory_balances WHERE warehouse_id=$1 AND product_id=$2',[destination.id,product.id])).rows[0].average_cost),10);
    const totals=(await database.query("SELECT sum(base_quantity)::numeric AS quantity,sum(base_quantity*unit_cost/unit_factor)::numeric AS value FROM inventory_movements WHERE reference_type='stock_transfer' AND reference_id=$1",[created.id])).rows[0];
    assert.equal(Number(totals.quantity),0);assert.equal(Number(totals.value),0);
  });
  await check('branch transfers preserve FEFO lot identities, expiry dates and quantities on receipt',async()=>{
    const lotProduct=(await request('/api/products',{sku:`LOT-TR-${suffix}`,name:'Transfer lots',inventoryUnitId:unit.id,salesUnitId:unit.id,branchId:central.id,price:25,cost:10,taxRate:0,trackBatches:true},201)).data;
    const early=new Date(Date.now()+30*86400000).toISOString().slice(0,10),later=new Date(Date.now()+60*86400000).toISOString().slice(0,10);
    for(const [lotCode,quantity,expiresOn] of [['FIRST',2,early],['SECOND',5,later]])await request('/api/inventory/movements',{productId:lotProduct.id,warehouseId:source.id,unitId:unit.id,quantity,unitCost:10,movementType:'RECEIPT',lotCode,expiresOn},201);
    const created=(await request('/api/transfers',{...body,requestKey:randomUUID(),items:[{productId:lotProduct.id,unitId:unit.id,quantity:4}]},201)).data;
    for(const status of ['PENDING_APPROVAL','APPROVED','LOADED','IN_TRANSIT'])await state(created.id,status);
    await state(created.id,'RECEIVED',randomUUID(),receiver);
    const lots=(await database.query('SELECT lot_code,quantity,expires_on::text FROM inventory_batches WHERE warehouse_id=$1 AND product_id=$2 ORDER BY lot_code',[destination.id,lotProduct.id])).rows;
    assert.deepEqual(lots.map(row=>[row.lot_code,Number(row.quantity),row.expires_on]),[['FIRST',2,early],['SECOND',2,later]]);
    assert.equal(Number((await database.query('SELECT sum(quantity) AS n FROM inventory_batches WHERE product_id=$1',[lotProduct.id])).rows[0].n),7);
  });
}
