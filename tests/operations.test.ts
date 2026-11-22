import test from 'node:test';
import assert from 'node:assert/strict';
import { matchDevice,commissionAmount,commissionState } from '../src/lib/domain/operations-rules';
test('device scan must match an actual identifier, including the second IMEI',()=>{
 const device={serial:'SER-1',imei1:'123456789012345',imei2:'123456789012346'};
 assert.equal(matchDevice(device,' ser-1 '),true);assert.equal(matchDevice(device,'123456789012346'),true);
 assert.equal(matchDevice(device,'wrong'),false);assert.equal(matchDevice(device,null),false);assert.equal(matchDevice({},'123'),false);
});
test('commission calculation uses the supplied product subtotal and rounds money',()=>{
 assert.equal(commissionAmount('FIXED',10,200),10);assert.equal(commissionAmount('PERCENT',5,200),10);
 assert.equal(commissionAmount('PERCENT',2.5,99.99),2.4998);
});
test('commission requires both delivery and collection; returns cancel unpaid or require recovery of paid commission',()=>{
 assert.equal(commissionState('OUT_FOR_DELIVERY',120,120,false,false),'EXPECTED');
 assert.equal(commissionState('DELIVERED',100,120,false,false),'EXPECTED');
 assert.equal(commissionState('DELIVERED',120,120,false,false),'DUE');
 assert.equal(commissionState('DELIVERED',120,120,true,false),'PAID');
 assert.equal(commissionState('RETURNED',120,120,false,false),'CANCELLED');
 assert.equal(commissionState('RETURN_PENDING',120,120,true,false),'RECOVERY_DUE');
 assert.equal(commissionState('RETURNED',120,120,true,true),'RECOVERED');
});
