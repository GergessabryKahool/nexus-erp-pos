import assert from 'node:assert/strict';
import test from 'node:test';
import { onlineImportColumns,parseOnlineOrderRows } from '../src/lib/online-import';
import { canOpenOnline,onlinePages } from '../src/lib/online-config';
import { connectedView } from '../src/lib/view-routing';
import { validateSaleInput } from '../src/lib/domain/validation';

const lookups={branches:[{id:'branch',code:'MAIN'}],warehouses:[{id:'warehouse',code:'MAIN',branch_id:'branch'}],products:[{id:'product-a',sku:'A'},{id:'product-b',sku:'B'}]};
const row=['Web','ORDER-1','MAIN','MAIN','Test buyer','01012345678','Address','DELIVERY','A','1.25','20','Handle cold'];
test('online import preserves phone text, decimal weights and groups matching order items',()=>{
 const result=parseOnlineOrderRows([onlineImportColumns,row,[...row.slice(0,8),'B','2',...row.slice(10)]],lookups);
 assert.equal(result.length,1);assert.equal(result[0].customerPhone,'01012345678');assert.equal(result[0].shippingTotal,20);assert.deepEqual(result[0].items,[{productId:'product-a',quantity:1.25},{productId:'product-b',quantity:2}]);
});
test('online import rejects inconsistent order data, duplicate products and inaccessible warehouses',()=>{
 assert.throws(()=>parseOnlineOrderRows([onlineImportColumns,row,row],lookups),/مكرر/);
 const changed=[...row];changed[5]='01111111111';changed[8]='B';assert.throws(()=>parseOnlineOrderRows([onlineImportColumns,row,changed],lookups),/مختلفة/);
 assert.throws(()=>parseOnlineOrderRows([onlineImportColumns,row],{...lookups,warehouses:[]}),/المخزن/);
 assert.throws(()=>parseOnlineOrderRows([onlineImportColumns.slice(1),row],lookups),/عناوين/);
});
test('all online menu destinations are connected and online entry needs the view permission',()=>{
 for(const page of onlinePages)assert.deepEqual(connectedView(page.id),{kind:'workflow',view:'online'});
 assert.equal(canOpenOnline(['online.create']),false);assert.equal(canOpenOnline(['online.view']),true);assert.equal(canOpenOnline(['system.admin']),true);
 for(const id of ['inventory-control','inventory-control-batches','inventory-control-history','stock-count','main-store'])assert.deepEqual(connectedView(id),{kind:'workflow',view:'inventory-control'});
});
test('courier payment is reserved for internal online fulfillment settlements',()=>{
 const sale={items:[{quantity:1}],payments:[{method:'COURIER',amount:100}]};
 assert.throws(()=>validateSaleInput(sale),/Payment/);assert.doesNotThrow(()=>validateSaleInput({...sale,onlineOrderId:'internal-order'}));
});
