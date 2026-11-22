import assert from 'node:assert/strict';
import test from 'node:test';
import { serverApi, ServerApiError, withQuery } from '../src/lib/client-api';

test('HTTP validation errors retain status so inventory can allow correction instead of an uncertain retry',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({error:'تغير الرصيد؛ حدّث الشاشة.'},{status:400});
  await assert.rejects(serverApi('/fixture'),error=>error instanceof Error&&error.message==='تغير الرصيد؛ حدّث الشاشة.'&&(error as Error&{status?:number}).status===400);
 }finally{globalThis.fetch=original;}
});

test('a successful response whose body times out rejects instead of returning null to the inventory view',async()=>{
 const original=globalThis.fetch,timeout=new DOMException('Response body timed out','TimeoutError');
 try{
  globalThis.fetch=async()=>new Response(new ReadableStream({start(controller){controller.error(timeout);}}),{status:200});
  await assert.rejects(serverApi('/fixture'),error=>error===timeout);
 }finally{globalThis.fetch=original;}
});

test('Headers objects and tuple headers survive normalization while API reads bypass browser cache', async () => {
 const original = globalThis.fetch;
 const captured: RequestInit[] = [];
 try {
  globalThis.fetch = async (_input, init) => { captured.push(init || {}); return Response.json({ ok: true }); };
  await serverApi('/fixture', { headers: new Headers({ 'X-Request-Id': 'request-one' }) });
  await serverApi('/fixture', { headers: [['X-Request-Id', 'request-two']], method: 'POST', body: JSON.stringify({ quantity: 1 }) });
  assert.equal(new Headers(captured[0].headers).get('X-Request-Id'), 'request-one');
  assert.equal(new Headers(captured[1].headers).get('X-Request-Id'), 'request-two');
  assert.equal(new Headers(captured[1].headers).get('Content-Type'), 'application/json');
  assert.equal(captured[0].cache, 'no-store');
  assert.equal(captured[0].credentials, 'include');
 } finally { globalThis.fetch = original; }
});

test('multipart uploads preserve the browser-generated boundary and Request headers remain available', async () => {
 const original = globalThis.fetch;
 const captured: RequestInit[] = [];
 try {
  globalThis.fetch = async (_input, init) => { captured.push(init || {}); return Response.json({ ok: true }); };
  await serverApi('/fixture', { method: 'POST', body: new FormData() });
  await serverApi(new Request('https://example.test/fixture', { headers: { 'X-Request-Id': 'request-input' } }));
  assert.equal(new Headers(captured[0].headers).has('Content-Type'), false);
  assert.equal(new Headers(captured[1].headers).get('X-Request-Id'), 'request-input');
 } finally { globalThis.fetch = original; }
});

test('empty successful responses complete and malformed error envelopes do not expose internal objects', async () => {
 const original = globalThis.fetch;
 try {
  globalThis.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await serverApi('/fixture'), undefined);
  for (const status of [400, 500]) {
   globalThis.fetch = async () => Response.json({ error: { detail: 'internal query' } }, { status });
   await assert.rejects(serverApi('/fixture'), error => error instanceof ServerApiError && error.status === status && error.message === `Request failed (${status})`);
  }
  globalThis.fetch = async () => Response.json({ error: 'internal database exception' }, { status: 500 });
  await assert.rejects(serverApi('/fixture'), error => error instanceof ServerApiError && !error.message.includes('database'));
 } finally { globalThis.fetch = original; }
});

test('adding branch and today filters preserves existing report parameters and encoded values', () => {
 assert.equal(withQuery('/api/reports/operations?reportId=report-branch-sales', new URLSearchParams({ branchId: 'branch A' })), '/api/reports/operations?reportId=report-branch-sales&branchId=branch+A');
 assert.equal(withQuery('/api/inventory/balances?low=true', new URLSearchParams({ branchId: 'branch-1' })), '/api/inventory/balances?low=true&branchId=branch-1');
 assert.equal(withQuery('/api/sales?today=0#section', new URLSearchParams({ today: '1' })), '/api/sales?today=1#section');
});
