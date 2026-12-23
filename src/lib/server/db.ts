import { Pool, type PoolClient, type QueryResultRow } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __gergesPool: Pool | undefined;
}

function createPool() {
  const rawConnectionString = process.env.DATABASE_URL;
  if (!rawConnectionString) {
    throw new Error('DATABASE_URL is required for server data access.');
  }

  let connectionString = rawConnectionString;
  let useRelaxedSsl = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false';
  try {
    const parsed = new URL(rawConnectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const isSupabaseHost = /(?:^|\.)supabase\.(?:co|com)$/i.test(parsed.hostname);
    if (isSupabaseHost && sslMode !== 'verify-full' && sslMode !== 'disable') {
      useRelaxedSsl = true;
    }
    if (useRelaxedSsl && sslMode && sslMode !== 'verify-full' && sslMode !== 'disable') {
      parsed.searchParams.delete('sslmode');
      connectionString = parsed.toString();
    }
  } catch {
    // Let pg handle malformed URLs consistently.
  }

  return new Pool({
    connectionString,
    ...(useRelaxedSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    max: process.env.VERCEL ? 3 : 12,
    idleTimeoutMillis: process.env.VERCEL ? 10_000 : 30_000,
    connectionTimeoutMillis: process.env.VERCEL ? 10_000 : 5_000,
    statement_timeout: 30_000,
  });
}

export function getDb(): Pool {
  if (!global.__gergesPool) global.__gergesPool = createPool();
  return global.__gergesPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []) {
  return getDb().query<T>(text, values);
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDb().connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      // Evict an unusable connection without replacing the original business error.
      releaseError = rollbackError instanceof Error ? rollbackError : new Error('Transaction rollback failed.');
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
