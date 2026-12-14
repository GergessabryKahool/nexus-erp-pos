import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { Pool } from 'pg';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { ConflictError } from '@/lib/server/errors';
import { parseSaleRequest } from '@/lib/domain/sale-request';
import { completeSale } from '@/lib/domain/sales';
import { postSaleReturn } from '@/lib/domain/sale-returns';
import type { PoolClient } from 'pg';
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
    {...sale,items:[{...sale.items[0],quantity:true}]},{...sale,items:[{...sale.items[0],quantity:Number.MIN_VALUE}]},
    {...sale,items:[{...sale.items[0],quantity:0.0000001}]},{...sale,items:[{...sale.items[0],quantity:1.0000001}]},
    {...sale,items:[{...sale.items[0],quantity:1_000_001}]},{...sale,items:[{...sale.items[0],quantity:1e100}]},
    {...sale,items:[{...sale.items[0],quote:{unitPrice:0}}]},
    {...sale,payments:[{method:'COURIER',amount:10}]},{...sale,payments:[{method:'CARD',amount:1e-10}]},
    {...sale,tipTotal:true},{...sale,tipTotal:1e12},{...sale,expectedTotal:'10'},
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
  const previous=global.__gergesPool;
  const original=new Error('synthetic business failure');
  const rollback=new Error('synthetic rollback failure');
  const calls:string[]=[];let releaseError:Error|undefined;
  const client={query:async(sql:string)=>{calls.push(sql);if(sql==='ROLLBACK')throw rollback;},release:(error?:Error)=>{releaseError=error;}};
  const stub=mock.method(pool,'connect',async()=>client);
  global.__gergesPool=pool;
  try{
    await assert.rejects(transaction(async()=>{throw original;}),error=>error===original);
    assert.deepEqual(calls,['BEGIN','ROLLBACK']);
    assert.equal(releaseError,rollback);
  }finally{stub.mock.restore();global.__gergesPool=previous;await pool.end();}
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

test('server checkout and return enforce unit precision, disallow micro-quantity rounding to zero, and block fractional bundles or devices', async () => {
  const actor: Actor = { id, username: 'cashier', displayName: 'Cashier', branchId: id, permissions: ['sales.create'] };

  function makeSaleMockClient(unit: { dimension: string; decimal_precision: number }, price = 10): PoolClient {
    return {
      query: async (sql: string) => {
        if (sql.includes('FROM warehouses')) return { rowCount: 1, rows: [{ id }] };
        if (sql.includes('FROM settings')) return { rowCount: 1, rows: [{ value: {} }] };
        if (sql.includes('FROM units')) return { rowCount: 1, rows: [unit] };
        if (sql.includes('SELECT category_id, tax_rate FROM products')) return { rowCount: 1, rows: [{ category_id: null, tax_rate: '0' }] };
        if (sql.includes('FROM product_prices')) return { rowCount: 1, rows: [{ price: String(price), cost: '5' }] };
        if (sql.includes('FROM pricing_rules')) return { rowCount: 0, rows: [] };
        if (sql.includes('SELECT device_details FROM products')) return { rowCount: 1, rows: [{ device_details: {} }] };
        if (sql.includes('FROM recipes')) return { rowCount: 0, rows: [] };
        return { rowCount: 0, rows: [] };
      },
    } as unknown as PoolClient;
  }

  await assert.rejects(
    completeSale({ branchId: id, warehouseId: id, items: [{ productId: id, unitId: id, quantity: 0.5 }], payments: [{ method: 'CARD', amount: 5 }] }, id, makeSaleMockClient({ dimension: 'COUNT', decimal_precision: 0 })),
    /whole number/,
  );

  await assert.rejects(
    completeSale({ branchId: id, warehouseId: id, items: [{ productId: id, unitId: id, quantity: 0.000001 }], payments: [{ method: 'CARD', amount: 1 }] }, id, makeSaleMockClient({ dimension: 'WEIGHT', decimal_precision: 6 }, 10)),
    /too small/,
  );

  function makeReturnMockClient(row: Record<string, unknown>): PoolClient {
    return {
      query: async (sql: string) => {
        if (sql.includes('FROM sales WHERE')) return { rowCount: 1, rows: [{ id, branch_id: id, warehouse_id: id, customer_id: null }] };
        if (sql.includes('FROM sale_items')) return { rowCount: 1, rows: [row] };
        return { rowCount: 0, rows: [] };
      },
    } as unknown as PoolClient;
  }

  await assert.rejects(
    postSaleReturn({ saleId: id, items: [{ saleItemId: id, quantity: 0.5, condition: 'RESELLABLE' }] }, actor, makeReturnMockClient({
      id, product_id: id, unit_id: id, quantity: '1', line_total: '100', tax_total: '0',
      dimension: 'WEIGHT', decimal_precision: 3, bundle_snapshot: true, recipe_snapshot: [{ productId: secondId, unitId: id, quantity: 1 }], device_details: {},
    })),
    /Bundle return quantity must be a whole number/,
  );

  await assert.rejects(
    postSaleReturn({ saleId: id, items: [{ saleItemId: id, quantity: 0.5, condition: 'RESELLABLE' }] }, actor, makeReturnMockClient({
      id, product_id: id, unit_id: id, quantity: '1', line_total: '5000', tax_total: '0',
      dimension: 'WEIGHT', decimal_precision: 3, bundle_snapshot: false, recipe_snapshot: null, device_details: { imei1: '123456789012345' },
    })),
    /Serialized device return quantity must be a whole number/,
  );
});
