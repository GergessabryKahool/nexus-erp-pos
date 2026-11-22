import test from 'node:test';
import assert from 'node:assert/strict';
import { checkIngressBody } from '../src/lib/security/request-ingress';

const request = (body: ReadableStream<Uint8Array>, signal?: AbortSignal) => new Request('http://localhost/api/fixture', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal, duplex: 'half',
} as RequestInit & { duplex: 'half' });

test('ingress consumes every fragment while the downstream clone retains the full payload', async () => {
  const bytes = new TextEncoder().encode('{"name":"عميل عربي","quantity":3.125}');
  const source = request(new ReadableStream({ async start(controller) {
    controller.enqueue(bytes.slice(0, 9));
    await new Promise(resolve => setTimeout(resolve, 5));
    controller.enqueue(bytes.slice(9)); controller.close();
  } }));
  const downstream = source.clone();
  assert.equal(await checkIngressBody(source, 1024, 500), null);
  assert.deepEqual(await downstream.json(), { name: 'عميل عربي', quantity: 3.125 });
});

test('ingress deadline returns408 even if cancellation never resolves', async () => {
  const source = request(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([123])); }, cancel() { return new Promise(() => {}); } }));
  const result = await checkIngressBody(source, 100, 15);
  assert.equal(result?.status, 408);
  assert.match(result?.error || '', /too long/);
});

test('ingress rejects declared or streamed overflow without accepting a truncated prefix', async () => {
  const declared = new Request('http://localhost/api/fixture', { method: 'POST', headers: { 'Content-Length': '11' }, body: 'x' });
  assert.equal((await checkIngressBody(declared, 10, 100))?.status, 400);
  const streamed = request(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(6)); controller.enqueue(new Uint8Array(5)); controller.close(); } }));
  assert.equal((await checkIngressBody(streamed, 10, 100))?.status, 400);
});

test('an interrupted ingress body fails closed and a complete body is accepted at its exact byte cap', async () => {
  const abort = new AbortController(); abort.abort();
  const interrupted = request(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([123])); } }), abort.signal);
  assert.equal((await checkIngressBody(interrupted, 100, 100))?.status, 408);
  assert.equal(await checkIngressBody(new Request('http://localhost/api/fixture', { method: 'POST', body: '12345' }), 5, 100), null);
});
