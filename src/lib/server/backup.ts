import { access, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { transaction } from '@/lib/server/db';

const execute = promisify(execFile);

/** Encrypts a backup archive with AES-256-GCM when BACKUP_ENCRYPTION_KEY is configured. */
export function encryptBackupPayload(payload: Buffer): { buffer: Buffer; encrypted: boolean } {
  const secret = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!secret) return { buffer: payload, encrypted: false };
  if (secret.length < 32) {
    throw new Error('VALIDATION:BACKUP_ENCRYPTION_KEY must be at least 32 characters when configured.');
  }
  const key = createHash('sha256').update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encryptedBody = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { buffer: Buffer.concat([Buffer.from('ZENC1'), iv, tag, encryptedBody]), encrypted: true };
}

export async function pgDumpBinary() {
  if (process.env.PG_DUMP_PATH) {
    await access(process.env.PG_DUMP_PATH);
    return process.env.PG_DUMP_PATH;
  }
  if (process.platform !== 'win32') return 'pg_dump';
  const root = join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL');
  try {
    const versions = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory() && /^\d+$/.test(entry.name)).sort((a, b) => Number(b.name) - Number(a.name));
    for (const version of versions) {
      const binary = join(root, version.name, 'bin', 'pg_dump.exe');
      try {
        await access(binary);
        return binary;
      } catch {}
    }
  } catch {}
  throw new Error('VALIDATION:Install PostgreSQL client tools or configure PG_DUMP_PATH on the server.');
}

export async function createDatabaseBackup() {
  const connection = new URL(process.env.DATABASE_URL || '');
  const binary = await pgDumpBinary();
  const { stdout } = await execute(binary, ['--format=custom', '--no-owner', '--no-acl', '--host', connection.hostname, '--port', connection.port || '5432', '--username', decodeURIComponent(connection.username), '--dbname', decodeURIComponent(connection.pathname.slice(1))], {
    encoding: 'buffer', windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PGPASSWORD: decodeURIComponent(connection.password), PGSSLMODE: connection.searchParams.get('sslmode') || 'prefer' },
  });
  if (!stdout.subarray(0, 5).equals(Buffer.from('PGDMP'))) throw new Error('Backup did not produce a PostgreSQL archive.');
  return stdout;
}

export async function createJsonDatabaseBackup(): Promise<string> {
  const tables = [
    'branches', 'warehouses', 'product_categories', 'units', 'products', 'product_variants',
    'customers', 'suppliers', 'sales', 'sale_items', 'sale_payments', 'purchase_orders',
    'purchase_order_items', 'goods_receipts', 'goods_receipt_items', 'inventory_balances', 'inventory_movements',
    'shifts', 'online_orders', 'online_order_items'
  ];

  return transaction(async client=>{
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const snapshot: Record<string, unknown[]> = {};
    let totalRecords=0;
    let bytes=0;
    for(const table of tables){
      // Names come exclusively from the static allowlist above, never a request.
      const result=await client.query(`SELECT * FROM ${table} ORDER BY id LIMIT $1`,[50_001-totalRecords]);
      totalRecords+=result.rows.length;
      if(totalRecords>50_000)throw new Error('VALIDATION:JSON export is limited to 50,000 records. Use a PostgreSQL archive for the full database.');
      bytes+=Buffer.byteLength(JSON.stringify(result.rows));
      if(bytes>48*1024*1024)throw new Error('VALIDATION:JSON export is too large. Use a PostgreSQL archive.');
      snapshot[table]=result.rows;
    }
    return JSON.stringify({version:'1.9.0',kind:'business-data-snapshot',restorable:false,exportedAt:new Date().toISOString(),totalRecords,tables,data:snapshot});
  });
}
