import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBundleComponents, validateBundleDeviceScan } from '@/lib/domain/bundles';

const parent='11111111-1111-4111-8111-111111111111';
const phone='22222222-2222-4222-8222-222222222222';
const caseId='33333333-3333-4333-8333-333333333333';

test('bundle composition accepts unique, positive component quantities',()=>{
  assert.deepEqual(parseBundleComponents([{productId:phone,quantity:1},{productId:caseId,quantity:2}],parent),[
    {productId:phone,quantity:1},{productId:caseId,quantity:2}
  ]);
});

test('bundle composition rejects empty, duplicate, self-referential, and invalid quantities',()=>{
  assert.throws(()=>parseBundleComponents([],parent),/1–30 components/);
  assert.throws(()=>parseBundleComponents([{productId:phone,quantity:1},{productId:phone,quantity:2}],parent),/only once/);
  assert.throws(()=>parseBundleComponents([{productId:parent,quantity:1}],parent),/different component/);
  assert.throws(()=>parseBundleComponents([{productId:phone,quantity:0}],parent),/positive quantity/);
  assert.throws(()=>parseBundleComponents([{productId:phone,quantity:1.0000001}],parent),/6 decimal places/);
});

test('identified devices in a bundle require one unit and a matching serial or IMEI',()=>{
  const components=[{deviceDetails:{serial:'SN-42',imei1:'',imei2:''}}];
  assert.equal(validateBundleDeviceScan(components,1,'SN-42'),undefined);
  assert.throws(()=>validateBundleDeviceScan(components,1,'SN-99'),/Scan the serial number or IMEI/);
  assert.throws(()=>validateBundleDeviceScan(components,2,'SN-42'),/Scan the serial number or IMEI/);
});
