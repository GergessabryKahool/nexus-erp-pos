import { createHash } from 'node:crypto';
import { query } from '@/lib/server/db';

const subjectHash = (scope: string, subject: string) =>
  createHash('sha256').update(`request-rate-limit:${scope}:${subject}`).digest('hex');

/** A PostgreSQL-backed fixed-window limiter shared by all app instances. */
export async function consumeRequestQuota(scope: string, subject: string, limit: number, windowMs: number) {
  if (!/^[a-z0-9._-]{1,64}$/.test(scope) || !subject || subject.length > 512
    || !Number.isSafeInteger(limit) || limit < 1 || limit > 1_000_000
    || !Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > 7 * 24 * 60 * 60_000) {
    throw new Error('Invalid request quota configuration.');
  }
  const result = await query<{ request_count: number }>(
    `INSERT INTO request_rate_limits(scope,subject_hash,window_started_at,request_count)
     VALUES($1,$2,now(),1)
     ON CONFLICT(scope,subject_hash) DO UPDATE SET
       request_count=CASE
         WHEN request_rate_limits.window_started_at <= now()-($3 * interval '1 millisecond') THEN 1
         ELSE LEAST(request_rate_limits.request_count::bigint+1, $4::bigint+1)::integer
       END,
       window_started_at=CASE
         WHEN request_rate_limits.window_started_at <= now()-($3 * interval '1 millisecond') THEN now()
         ELSE request_rate_limits.window_started_at
       END,
       updated_at=now()
     RETURNING request_count`,
    [scope, subjectHash(scope, subject), windowMs, limit]
  );
  if (Math.random() < 0.01) {
    void query("DELETE FROM request_rate_limits WHERE updated_at < now()-interval '30 days'").catch(error => {
      const code: unknown = (error as { code?: unknown })?.code;
      console.error('Request quota cleanup failed', { code: typeof code === 'string' && /^[A-Z0-9]{5}$/u.test(code) ? code : undefined });
    });
  }
  const count = Number(result.rows[0]?.request_count ?? limit + 1);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}
