import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { Pool } from 'pg';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { ConflictError } from '@/lib/server/errors';
import { parseSaleRequest } from '@/lib/domain/sale-request';
import { parsePreferences } from '@/lib/domain/preferences';
import { parseReceiptRequest, parseRestaurantOrderRequest } from '@/lib/domain/operational-requests';
import { transaction } from '@/lib/server/db';
import { canReceiveRealtimeEvent } from '@/lib/security/realtime-policy';
import { webhookAuthenticated } from '@/lib/security/webhook-secret';
import { trustedTurboBase } from '@/lib/server/turbo';
import { getBootstrapData } from '@/lib/server/bootstrap-service';
import type { Actor } from '@/lib/server/auth';

const id='11111111-1111-4111-8111-111111111111';
const secondId='22222222-2222-4222-8222-222222222222';
const sale={requestKey:id,branchId:id,warehouseId:id,items:[{productId:id,unitId:id,quantity:1}],payments:[{method:'CARD',amount:10}]};

test('public checkout requires replay protection and rejects internal overrides, malformed lines and numeric coercion',()=>{
  assert.equal(parseSaleRequest(sale).requestKey,id);
  for(const value of [{...sale,requestKey:undefined},{...sale,stockAlreadyPosted:true},{...sale,onlineOrderId:id},{...sale,items:[null]},
    {...sale,items:[{...sale.items[0],quantity:true}]},{...sale,items:[{...sale.items[0],quote:{unitPrice:0}}]},
    {...sale,payments:[{method:'COURIER',amount:10}]},{...sale,tipTotal:true},{...sale,expectedTotal:'10'},
    {...sale,branchId:'not-a-uuid'},{...sale,notes:'x'.repeat(1001)}])assert.throws(()=>parseSaleRequest(value));
});

test('receipt and restaurant boundaries validate nested arrays, UUIDs, replay keys and calendar dates',()=>{
  const receipt={requestKey:id,supplierId:id,warehouseId:id,items:[{productId:id,unitId:id,quantity:1,unitCost:10}]};
  assert.equal(parseReceiptRequest(receipt).items[0].unitCost,10);
  assert.throws(()=>parseReceiptRequest({...receipt,items:[{...receipt.items[0],expiresOn:'2026-02-30'}]}));
  assert.throws(()=>parseReceiptRequest({...receipt,items:[{...receipt.items[0],quantity:'1'}]}));
  const order={requestKey:id,branchId:id,orderType:'TAKEAWAY',items:[{productId:id,quantity:1,modifierIds:[id]}]};
  assert.equal(parseRestaurantOrderRequest(order).orderType,'TAKEAWAY');
  assert.throws(()=>parseRestaurantOrderRequest({...order,requestKey:undefined}));
  assert.throws(()=>parseRestaurantOrderRequest({...order,items:[{productId:id,quantity:1,modifierIds:[id,id]}]}));
  assert.throws(()=>parseRestaurantOrderRequest({...order,total:1}));
});

test('preferences persist permitted account display fields with typed bounds and bounded held carts',()=>{
  assert.deepEqual(parsePreferences({theme:'dark',appearance:{fontScale:100,primaryColor:'#aabbcc',company:'not a user preference'}}),{theme:'dark',appearance:{fontScale:100,primaryColor:'#aabbcc'}});
  for(const value of [{appearance:[]},{appearance:{fontScale:-1}},{appearance:{fontFamily:'url(https://invalid.test)'}},{appearance:{compactLayout:'false'}},{heldSales:[[null]]},{heldSales:[[{sku:'A',qty:0}]]},{heldSales:Array(51).fill([])},{language:'xx'},{role:'system.admin'}])assert.throws(()=>parsePreferences(value));
});

test('same-origin protection rejects origin confusion and cross-site Fetch Metadata',()=>{
  for(const origin of ['http://pos.example','https://pos.example/path','https://user@pos.example','https://pos.example?x=1','https://pos.example#hash','null']){
    assert.throws(()=>assertSameOrigin(new Request('https://pos.example/api/sales',{method:'POST',headers:{Host:'pos.example',Origin:origin}})));
  }
  assert.throws(()=>assertSameOrigin(new Request('https://pos.example/api/sales',{method:'POST',headers:{Host:'pos.example',Origin:'https://pos.example','Sec-Fetch-Site':'cross-site'}})));
});

test('streamed JSON limits apply without Content-Length and also cap smaller authentication bodies',async()=>{
  await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:'x'.repeat(50)})}),16),/allowed size/);
  await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body:new Uint8Array([0xff])})),/Invalid JSON/);
  await assert.rejects(readJsonObject(new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),0),/configuration/);
});

test('realtime authorization requires known events, branch scope and an appropriate role',()=>{
  const actor:Actor={id,username:'fixture',displayName:'Fixture',branchId:id,permissions:['restaurant.kitchen']};
  assert.equal(canReceiveRealtimeEvent(actor,{type:'order:new',payload:{branchId:id}}),true);
  assert.equal(canReceiveRealtimeEvent(actor,{type:'order:new',payload:{branchId:secondId}}),false);
  assert.equal(canReceiveRealtimeEvent(actor,{type:'payment:confirmed',payload:{branchId:id}}),false);
  assert.equal(canReceiveRealtimeEvent(actor,{type:'order:new',payload:{}}),false);
  assert.equal(canReceiveRealtimeEvent({...actor,permissions:['system.admin']},{type:'unregistered:event',payload:{branchId:id}}),false);
});

test('carrier trust restricts destinations and webhook credentials fail closed',()=>{
  const secret='test-only-carrier-secret-at-least-32-characters';
  assert.equal(webhookAuthenticated(new Headers({Authorization:'Bearer '+secret}),secret),true);
  for(const configured of [undefined,'short'])assert.equal(webhookAuthenticated(new Headers(),configured),false);
  assert.equal(webhookAuthenticated(new Headers({Authorization:'Bearer '+secret,'X-Webhook-Secret':'conflict'}),secret),false);
  assert.equal(trustedTurboBase(undefined),'https://platform.turbo.info/external-api/');
  for(const url of ['http://platform.turbo.info/external-api/','https://attacker.test/','https://platform.turbo.info@attacker.test/external-api/','https://platform.turbo.info/external-api/?key=secret','https://platform.turbo.info/other'])assert.throws(()=>trustedTurboBase(url));
});

test('transaction rollback preserves the business failure and evicts a broken connection',async()=>{
  const pool=new Pool();
  const previous=global.__nexusPool;
  const original=new Error('synthetic business failure');
  const rollback=new Error('synthetic rollback failure');
  const calls:string[]=[];let releaseError:Error|undefined;
  const client={query:async(sql:string)=>{calls.push(sql);if(sql==='ROLLBACK')throw rollback;},release:(error?:Error)=>{releaseError=error;}};
  const stub=mock.method(pool,'connect',async()=>client);
  global.__nexusPool=pool;
  try{
    await assert.rejects(transaction(async()=>{throw original;}),error=>error===original);
    assert.deepEqual(calls,['BEGIN','ROLLBACK']);
    assert.equal(releaseError,rollback);
  }finally{stub.mock.restore();global.__nexusPool=previous;await pool.end();}
});

test('no-permission accounts cannot obtain bootstrap data before any database query',async()=>{
  await assert.rejects(getBootstrapData({id,username:'fixture',displayName:'Fixture',branchId:null,permissions:[]},new URLSearchParams()),/awaiting administrator approval/);
});

test('central conflict mapping returns409 while arbitrary errors have generic messages',async()=>{
  assert.equal(jsonError(new ConflictError()).status,409);
  const log=mock.method(console,'error',()=>{});
  try{
    const response=jsonError(new Error('secret SQL password stack content'));
    assert.equal(response.status,500);
    assert.equal(JSON.stringify(await response.json()).includes('secret'),false);
    assert.equal(JSON.stringify(log.mock.calls).includes('secret SQL'),false);
  }finally{log.mock.restore();}
});
