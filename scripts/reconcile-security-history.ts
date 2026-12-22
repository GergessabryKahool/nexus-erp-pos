import pg from 'pg';
import { inspectSecurityHistory, protectLegacyGiftResults, verifyProtectedGiftResults } from '../src/lib/server/security-history';
import { signingSecret } from '../src/lib/security/signing-secret';

// Read-only by default. This tool never rotates keys, deletes history, changes
// licenses, or reads gift codes/private keys into its output.
async function main() {
  const args = process.argv.slice(2);
  const known = new Set(['--apply', '--dry-run', '--database-name', '--acknowledge-backup', '--verify-encrypted']);
  let expectedDatabase: string | undefined;
  for (let index = 0; index < args.length; index++) {
    if (!known.has(args[index])) throw new Error('Unknown option.');
    if (args[index] === '--database-name') {
      expectedDatabase = args[++index];
      if (!expectedDatabase || expectedDatabase.startsWith('--')) throw new Error('Provide the exact database name.');
    }
  }
  const apply = args.includes('--apply');
  if (apply && args.includes('--dry-run')) throw new Error('Choose either --apply or --dry-run.');
  if (apply && (!expectedDatabase || !args.includes('--acknowledge-backup')))
    throw new Error('--apply requires --database-name and --acknowledge-backup.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured explicitly.');
  const url = new URL(process.env.DATABASE_URL);
  const configuredDatabase = decodeURIComponent(url.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !configuredDatabase || configuredDatabase === 'postgres')
    throw new Error('Use an application PostgreSQL database.');
  if (expectedDatabase && configuredDatabase !== expectedDatabase) throw new Error('Database confirmation does not match the configured connection.');
  if (apply || args.includes('--verify-encrypted')) signingSecret();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 30_000 });
  const client = await pool.connect().catch(async error => { await pool.end(); throw error; });
  try {
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
    await client.query("SET LOCAL lock_timeout='5s'");
    const actual = (await client.query<{ name: string }>('SELECT current_database() AS name')).rows[0]?.name;
    if (actual !== configuredDatabase) throw new Error('Connected database identity does not match the configured target.');
    const before = await inspectSecurityHistory(client);
    let verifiedEncryptedResults: number | undefined;
    if (apply || args.includes('--verify-encrypted')) verifiedEncryptedResults = await verifyProtectedGiftResults(client);
    const encryptedLegacyResults = apply ? await protectLegacyGiftResults(client) : 0;
    const after = apply ? await inspectSecurityHistory(client) : before;
    await client.query('COMMIT');
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', databaseIdentityVerified: true,
      before, after, encryptedLegacyResults, verifiedEncryptedResults,
      keysRotated: false, historicalKeysDeleted: false,
      note: 'Review historical signing/recovery material and formerly shared accounts separately. Keep SESSION_SECRET unchanged while reconciling encrypted gift history.' }, null, 2));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); await pool.end(); }
}

void main().catch(error => {
  // SQL diagnostics/connection strings and private payloads must never be emitted.
  const code = typeof error?.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : 'CHECK_FAILED';
  console.error(`Security history reconciliation stopped (${code}); no uncommitted changes were retained. Review configuration, backup acknowledgement, target database and current signing key.`);
  process.exitCode = 1;
});
