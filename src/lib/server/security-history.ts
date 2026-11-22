import type { PoolClient } from 'pg';
import { decryptIdempotencyResult, encryptIdempotencyResult } from '@/lib/security/idempotency-result';

type Client = Pick<PoolClient, 'query'>;
type SavedGift = { user_id: string; request_key: string; result: unknown };
export type SecurityHistoryReport = {
  legacyPlaintextGiftResults: number;
  encryptedGiftResults: number;
  malformedGiftResults: number;
  legacyPrivateSigningMaterial: boolean;
  legacyRecoveryMaterial: boolean;
};

/** Only aggregate counts/booleans cross the maintenance tool's output boundary. */
export async function inspectSecurityHistory(client: Client): Promise<SecurityHistoryReport> {
  const result = await client.query<SecurityHistoryReport>(`
    SELECT
      (SELECT count(*)::int FROM operation_requests WHERE operation='gift-issue'
        AND jsonb_typeof(result)='object' AND result ? 'giftCode'
        AND coalesce(result->>'type','')<>'encrypted-idempotency-result') AS "legacyPlaintextGiftResults",
      (SELECT count(*)::int FROM operation_requests WHERE operation='gift-issue'
        AND result->>'type'='encrypted-idempotency-result') AS "encryptedGiftResults",
      (SELECT count(*)::int FROM operation_requests WHERE operation='gift-issue'
        AND coalesce(result->>'type','')<>'encrypted-idempotency-result'
        AND NOT (jsonb_typeof(result)='object' AND result ? 'giftCode')) AS "malformedGiftResults",
      EXISTS(SELECT 1 FROM app_license_state WHERE nullif(trim(private_key),'') IS NOT NULL) AS "legacyPrivateSigningMaterial",
      EXISTS(SELECT 1 FROM app_license_state WHERE nullif(trim(master_recovery_key),'') IS NOT NULL) AS "legacyRecoveryMaterial"
  `);
  return result.rows[0];
}

/** Caller owns a transaction and must keep the running application's signing key. */
export async function protectLegacyGiftResults(client: Client, limit = 500): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new Error('Invalid reconciliation batch limit.');
  let protectedCount = 0;
  while (protectedCount < limit) {
    const rows: SavedGift[] = (await client.query<SavedGift>(`
      SELECT user_id,request_key,CASE WHEN octet_length(result::text)<=1048576 THEN result ELSE NULL END AS result
      FROM operation_requests
      WHERE operation='gift-issue' AND jsonb_typeof(result)='object' AND result ? 'giftCode'
        AND coalesce(result->>'type','')<>'encrypted-idempotency-result'
      ORDER BY user_id,request_key LIMIT $1 FOR UPDATE
    `, [Math.min(25, limit - protectedCount)])).rows;
    if (!rows.length) break;
    for (const row of rows) {
      const result = row.result as Record<string, unknown>;
      if (!result || typeof result.id !== 'string' || typeof result.giftCode !== 'string' || !result.giftCode)
        throw new Error('A legacy gift result requires operator review. No changes committed.');
      const context = { actorId: row.user_id, requestKey: row.request_key, operation: 'gift-issue' };
      const encrypted = encryptIdempotencyResult(result, context);
      // Verify before replacing the original. Request hash and timestamps are untouched.
      decryptIdempotencyResult(encrypted, context);
      await client.query(`UPDATE operation_requests SET result=$3::jsonb
        WHERE user_id=$1 AND request_key=$2 AND operation='gift-issue'`,
        [row.user_id, row.request_key, JSON.stringify(encrypted)]);
      protectedCount++;
    }
  }
  return protectedCount;
}

export async function verifyProtectedGiftResults(client: Client, limit = 5000): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new Error('Invalid verification limit.');
  let verified = 0, lastActor: string | null = null, lastRequest: string | null = null;
  while (true) {
    const rows: SavedGift[] = (await client.query<SavedGift>(`
      SELECT user_id,request_key,CASE WHEN octet_length(result::text)<=2097152 THEN result ELSE NULL END AS result
      FROM operation_requests
      WHERE operation='gift-issue' AND result->>'type'='encrypted-idempotency-result'
        AND ($1::uuid IS NULL OR (user_id,request_key)>($1::uuid,$2::uuid))
      ORDER BY user_id,request_key LIMIT 25
    `, [lastActor, lastRequest])).rows;
    if (!rows.length) break;
    for (const row of rows) {
      if (++verified > limit) throw new Error('Protected gift history exceeds this verification limit; plan a bounded operator migration.');
      decryptIdempotencyResult(row.result, { actorId: row.user_id, requestKey: row.request_key, operation: 'gift-issue' });
      lastActor = row.user_id; lastRequest = row.request_key;
    }
  }
  return verified;
}
