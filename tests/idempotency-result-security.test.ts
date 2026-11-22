import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { encryptIdempotencyResult, decryptIdempotencyResult, storeIdempotencyResult, readIdempotencyResult } from '../src/lib/security/idempotency-result';
import { idempotentOperation } from '../src/lib/domain/requests';

process.env.SESSION_SECRET = 'test-only-idempotency-result-secret-at-least-32-characters';
const context = { actorId: '22222222-2222-4222-8222-222222222222', requestKey: '33333333-3333-4333-8333-333333333333', operation: 'gift-issue' };
const result = { id: '44444444-4444-4444-8444-444444444444', giftCode: 'GFT-TEST-ONLY-NOT-A-REAL-CODE', balance: 250 };

test('gift-code replay results are authenticated encrypted JSON with randomized nonces', () => {
  const first = encryptIdempotencyResult(result, context);
  const second = encryptIdempotencyResult(result, context);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
  assert.equal(JSON.stringify(first).includes(result.giftCode), false);
  assert.deepEqual(decryptIdempotencyResult(first, context), result);
});

test('changing actor, request key or operation prevents ciphertext replay', () => {
  const encrypted = encryptIdempotencyResult(result, context);
  for (const changed of [{ ...context, actorId: result.id }, { ...context, requestKey: result.id }, { ...context, operation: 'gift-toggle' }]) {
    assert.throws(() => decryptIdempotencyResult(encrypted, changed), /cannot be read/);
  }
});

test('tampered IV, tag, ciphertext and malformed or plaintext envelopes fail closed', () => {
  const encrypted = encryptIdempotencyResult(result, context);
  const change = (value: string) => `${value[0] === 'A' ? 'B' : 'A'}${value.slice(1)}`;
  for (const value of [{ ...encrypted, iv: change(encrypted.iv) }, { ...encrypted, tag: change(encrypted.tag) },
    { ...encrypted, ciphertext: change(encrypted.ciphertext) }, { ...encrypted, v: 2 }, { ...encrypted, extra: true },
    { ...encrypted, tag: '' }, result, null, []]) assert.throws(() => decryptIdempotencyResult(value, context), /cannot be read/);
});

test('non-gift operation results preserve their existing replay contract', () => {
  const ordinary = { ...context, operation: 'stock-reserve' };
  assert.equal(storeIdempotencyResult(result, ordinary), result);
  assert.equal(readIdempotencyResult(result, ordinary), result);
});

test('generic transactional idempotency stores encrypted gift results and exact retries recover without reissuing', async () => {
  let saved: { operation: string; request_hash: string; result: unknown } | null = null;
  let executions = 0;
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.startsWith('SELECT operation')) return { rows: saved ? [saved] : [] };
    if (sql.startsWith('INSERT INTO operation_requests')) {
      saved = { operation: String(values[2]), request_hash: String(values[3]), result: JSON.parse(String(values[4])) as unknown };
    }
    return { rows: [] };
  } } as unknown as PoolClient;
  const work = async () => { executions += 1; return result; };
  const first = await idempotentOperation(client, context.actorId, context.requestKey, context.operation, { amount: 250 }, work);
  const replay = await idempotentOperation(client, context.actorId, context.requestKey, context.operation, { amount: 250 }, work);
  assert.deepEqual(first, result);
  assert.deepEqual(replay, result);
  assert.equal(executions, 1);
  assert.equal(JSON.stringify(saved).includes(result.giftCode), false);
  await assert.rejects(idempotentOperation(client, context.actorId, context.requestKey, context.operation, { amount: 300 }, work), /already used/);
});
