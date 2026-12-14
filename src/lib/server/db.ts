import { Pool, type PoolClient, type QueryResultRow } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __gergesPool: Pool | undefined;
}

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required for server data access.');
  }
  return new Pool({ connectionString, max: 12, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5000, statement_timeout: 30_000 });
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
