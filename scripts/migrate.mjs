import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const migrationConnectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!migrationConnectionString) throw new Error('Set MIGRATION_DATABASE_URL for the schema owner, or DATABASE_URL for a single-role local development database.');
const migrationsDir = join(process.cwd(), 'db', 'migrations');
const pool = new pg.Pool({ connectionString: migrationConnectionString, max: 2, connectionTimeoutMillis: 5000, statement_timeout: 30_000 });

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const files = (await readdir(migrationsDir)).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
    if (applied.rowCount) continue;
    const sql = await readFile(join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
} finally { await pool.end(); }
