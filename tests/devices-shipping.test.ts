import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceDetails,deviceIdentifiers } from '../src/lib/domain/device-details';
import { parseTurboShipment,lookupTurboShipment } from '../src/lib/server/turbo';
import { requestId } from '../src/lib/client-request-id';
test('device identity validation normalizes serials and rejects ambiguous IMEIs and invalid phone fields',()=>{
 const details=deviceDetails({type:'PHONE',condition:'USED',serial:' abc ',imei1:'123456789012345',imei2:'123456789012346',batteryHealth:88,attributes:[{name:'  Finish ',value:'  Matte black  '}]});
 assert.equal(details.serial,'ABC');assert.equal(deviceIdentifiers(details).length,3);assert.deepEqual(details.attributes,[{name:'Finish',value:'Matte black'}]);
 for(const input of [{imei1:'123'},{imei1:'123456789012345',imei2:'123456789012345'},{imei2:'123456789012345'},{batteryHealth:101},{condition:'REFURBISHED'},{storageGb:-1},{attributes:[{name:'Color',value:'Red'},{name:' color ',value:'Blue'}]},{attributes:[{name:'Only name',value:''}]},{attributes:Array.from({length:21},()=>({name:'a',value:'b'}))},[]])assert.throws(()=>deviceDetails(input));
});
test('Turbo parsing requires one matching verified shipment and keeps provider text without numeric status assumptions',()=>{
 const parsed=parseTurboShipment({result:[{code:'990001',status_code:3,status:'Accepted',authentication_key:'must-not-be-retained',captain:'Fixture'}]},'990001');
 assert.equal(parsed.statusText,'Accepted');assert.equal(parsed.statusCode,'3');assert.equal(JSON.stringify(parsed).includes('must-not-be-retained'),false);
 assert.throws(()=>parseTurboShipment({result:[{code:'2',status_code:5,status:'Delivered'}]},'1'));
 assert.throws(()=>parseTurboShipment({result:[{code:'1',status:5}]},'1'));
});
test('carrier transport uses only trusted HTTPS search endpoint, disables redirects and sanitizes failure details',async()=>{
 const original=globalThis.fetch,oldKey=process.env.TURBO_API_KEY,oldClient=process.env.TURBO_CLIENT_CODE;
 process.env.TURBO_API_KEY='fixture-secret';process.env.TURBO_CLIENT_CODE='fixture-client';
 try{
  globalThis.fetch=async(input,init)=>{assert.equal(String(input),'https://platform.turbo.info/external-api/search-order');assert.equal(init?.redirect,'error');assert.ok(init?.signal);return Response.json({result:[{code:'123',status_code:3,status:'In progress'}],success:true});};
  assert.equal((await lookupTurboShipment('123')).statusText,'In progress');
  globalThis.fetch=async()=>{throw new Error('fixture-secret');};
  await assert.rejects(lookupTurboShipment('123'),error=>!String(error).includes('fixture-secret'));
 }finally{globalThis.fetch=original;if(oldKey===undefined)delete process.env.TURBO_API_KEY;else process.env.TURBO_API_KEY=oldKey;if(oldClient===undefined)delete process.env.TURBO_CLIENT_CODE;else process.env.TURBO_CLIENT_CODE=oldClient;}
});
test('LAN request IDs remain UUIDv4 with cryptographic randomness when randomUUID is unavailable',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'crypto');
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:original?.get?original.get.call(globalThis).getRandomValues.bind(original.get.call(globalThis)):globalThis.crypto.getRandomValues.bind(globalThis.crypto)}});
 try{const values=new Set(Array.from({length:100},()=>requestId()));assert.equal(values.size,100);for(const value of values)assert.match(value,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);}finally{if(original)Object.defineProperty(globalThis,'crypto',original);}
});
