import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError, jsonError, readJsonObject, readLimitedFormData } from '../src/lib/server/http';

function stalledRequest(contentType: string, signal?: AbortSignal) {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  const request = new Request('http://localhost/api/fixture', {
    method: 'POST', headers: { 'Content-Type': contentType }, body, signal, duplex: 'half',
  } as RequestInit & { duplex: 'half' });
  return { request, cancelled: () => cancelled };
}

const isTimeout = (error: unknown) => error instanceof HttpError && error.status === 408;

test('stalled JSON bodies time out with408 and cancel the underlying stream', async () => {
  const fixture = stalledRequest('application/json');
  let failure: unknown;
  try { await readJsonObject(fixture.request, 1024, 25); }
  catch (error) { failure = error; }
  assert.ok(isTimeout(failure));
  assert.equal(fixture.cancelled(), true);
  assert.equal(jsonError(failure).status, 408);
});

test('client abort interrupts an in-progress JSON body without waiting for its deadline', async () => {
  const controller = new AbortController();
  const fixture = stalledRequest('application/json', controller.signal);
  const pending = readJsonObject(fixture.request, 1024, 5000);
  controller.abort();
  await assert.rejects(pending, isTimeout);
  assert.equal(fixture.cancelled(), true);
});

test('already-aborted JSON and multipart bodies cannot be treated as empty successful requests', async () => {
  for (const contentType of ['application/json', 'multipart/form-data; boundary=fixture']) {
    const controller = new AbortController();
    controller.abort();
    const fixture = stalledRequest(contentType, controller.signal);
    const pending = contentType === 'application/json'
      ? readJsonObject(fixture.request, 1024, 1000)
      : readLimitedFormData(fixture.request, 1024, 1000);
    await assert.rejects(pending, isTimeout);
    assert.equal(fixture.cancelled(), true);
  }
});

test('stalled multipart bodies retain the timeout response and cancel their input', async () => {
  const fixture = stalledRequest('multipart/form-data; boundary=fixture');
  await assert.rejects(readLimitedFormData(fixture.request, 1024, 25), isTimeout);
  assert.equal(fixture.cancelled(), true);
});

test('bounded readers still accept complete JSON and multipart bodies', async () => {
  const json = new Request('http://localhost/api/fixture', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'fixture' }),
  });
  assert.deepEqual(await readJsonObject(json, 1024, 1000), { name: 'fixture' });
  const body = new FormData(); body.set('name', 'fixture');
  const request = new Request('http://localhost/api/fixture', { method: 'POST', body });
  const parsed = await readLimitedFormData(request, 1024, 1000);
  assert.equal(parsed.get('name'), 'fixture');
});
