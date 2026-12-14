import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { Pool } from 'pg';
import { parseCsvRecords } from '@/lib/domain/csv';
import { importQuotaResponse } from '@/lib/server/import-quota';
import { normalizeCustomerPhone } from '@/lib/server/customer-messages';
import { GET as publicReviews } from '@/app/api/public/reviews/route';

test('CSV parsing stops at configured row, field and column bounds, including quoted fields and EOF',()=>{
  assert.deepEqual(parseCsvRecords('a,b\n"one\nline","two ""quoted"""',{maxRecords:2,maxColumns:2,maxFieldLength:20}),[['a','b'],['one\nline','two "quoted"']]);
  assert.throws(()=>parseCsvRecords('a\nb\nc',{maxRecords:2}),/row count/);
  assert.throws(()=>parseCsvRecords('a,b,c',{maxColumns:2}),/column count/);
  assert.throws(()=>parseCsvRecords('"abcd"',{maxFieldLength:3}),/field.*length/);
  assert.throws(()=>parseCsvRecords('abcd',{maxFieldLength:3}),/field.*length/);
  assert.throws(()=>parseCsvRecords('a',{maxRecords:0}),/configuration/);
  assert.throws(()=>parseCsvRecords(Array.from({length:502},()=> 'a').join('\n')),/row count/);
});

test('import quota rejects before body parsing and stores only a hashed actor subject',async()=>{
  const previous=global.__gergesPool;
  const pool=new Pool();
  const random=mock.method(Math,'random',()=>0.5);
  let returnedCount=11;
  const calls:unknown[][]=[];
  const query=mock.method(pool,'query',async(_sql:string,values:unknown[])=>{calls.push(values);return {rows:[{request_count:returnedCount}]};});
  global.__gergesPool=pool;
  try{
    const limited=await importQuotaResponse('synthetic-private-actor','products');
    assert.equal(limited?.status,429);
    assert.equal(limited?.headers.get('Retry-After'),'900');
    assert.equal(JSON.stringify(calls).includes('synthetic-private-actor'),false);
    assert.equal(calls[0][0],'import.products');
    assert.match(String(calls[0][1]),/^[a-f0-9]{64}$/);
    returnedCount=10;
    assert.equal(await importQuotaResponse('synthetic-private-actor','sales'),null);
  }finally{query.mock.restore();random.mock.restore();global.__gergesPool=previous;await pool.end();}
});

test('international phone formatting is accepted while text, URLs and overlong values cannot be sanitized into another identity',()=>{
  assert.equal(normalizeCustomerPhone('+20 (100) 123-4567'),'201001234567');
  for(const value of ['account201001234567','https://invalid.test/201001234567','201001234567'.repeat(5),'20+1001234567'])assert.throws(()=>normalizeCustomerPhone(value));
});

test('public reviews reject malformed, duplicate and unknown query parameters before database access',async()=>{
  for(const query of ['branchId=invalid','branchId=11111111-1111-4111-8111-111111111111&branchId=11111111-1111-4111-8111-111111111111','unexpected=1']){
    const response=await publicReviews(new Request('http://localhost/api/public/reviews?'+query));
    assert.equal(response.status,400);
  }
});
