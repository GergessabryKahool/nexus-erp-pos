import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { requiredUuid } from '@/lib/server/http';
import { ConflictError } from '@/lib/server/errors';
import { readIdempotencyResult, storeIdempotencyResult } from '@/lib/security/idempotency-result';
export async function idempotentOperation<T>(client: PoolClient, actorId: string, key: unknown, operation: string, input: unknown, work: () => Promise<T>): Promise<T> {
    if (key === undefined || key === null)
        return work();
    const requestKey = requiredUuid(key, 'Request key');
    const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`operation:${actorId}:${requestKey}`]);
    const previous = (await client.query<{
        operation: string;
        request_hash: string;
        result: unknown;
    }>('SELECT operation,request_hash,result FROM operation_requests WHERE user_id=$1 AND request_key=$2', [actorId, requestKey])).rows[0];
    if (previous) {
        if (previous.operation !== operation || previous.request_hash !== hash)
            throw new ConflictError('This request was already used for another operation. Review the saved records before retrying.');
        return readIdempotencyResult(previous.result, { actorId, requestKey, operation }) as T;
    }
    const result = await work();
    await client.query('INSERT INTO operation_requests(user_id,request_key,operation,request_hash,result) VALUES($1,$2,$3,$4,$5)', [actorId, requestKey, operation, hash, JSON.stringify(storeIdempotencyResult(result, { actorId, requestKey, operation }))]);
    return result;
}
