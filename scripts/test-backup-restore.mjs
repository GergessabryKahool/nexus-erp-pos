import assert from 'node:assert/strict';
import { createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { execFile as execute } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import pg from 'pg';

const execFile = promisify(execute);
process.loadEnvFile('.env.local');
const configured = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(configured.hostname), 'Local PostgreSQL is required.');
const suffix = `${Date.now()}_${randomBytes(4).toString('hex')}`;
const sourceName = `backup_review_${suffix}`;
const restoredName = `restore_review_${suffix}`;
const maintenanceUrl = new URL(configured); maintenanceUrl.pathname = '/postgres';
const sourceUrl = new URL(configured); sourceUrl.pathname = `/${sourceName}`;
const restoredUrl = new URL(configured); restoredUrl.pathname = `/${restoredName}`;
const maintenance = new pg.Pool({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 5000 });
const temporaryRoot = resolve(tmpdir());
const stage = await mkdtemp(join(temporaryRoot, 'zain-backup-review-'));
let source, restored;
const created = [];
try {
  for (const name of [sourceName, restoredName]) {
    assert.match(name, /^(?:backup|restore)_review_\d+_[a-f0-9]{8}$/);
    assert.notEqual(name, decodeURIComponent(configured.pathname.slice(1)));
    await maintenance.query(`CREATE DATABASE "${name}"`); created.push(name);
  }
  source = new pg.Pool({ connectionString: sourceUrl.toString() });
  restored = new pg.Pool({ connectionString: restoredUrl.toString() });
  const migrations = (await readdir('db/migrations')).filter(file => /^\d+_.+\.sql$/.test(file)).sort();
  for (const file of migrations) await source.query(await readFile(join('db/migrations', file), 'utf8'));
  const marker = randomBytes(18).toString('hex');
  await source.query('CREATE TABLE backup_review_fixture (id integer PRIMARY KEY, value text NOT NULL)');
  await source.query('INSERT INTO backup_review_fixture VALUES (1,$1)', [marker]);
  const backupKey = randomBytes(48).toString('base64url');
  await execFile(process.execPath, ['scripts/backup-local.mjs'], {
    env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: sourceUrl.toString(), BACKUP_DIRECTORY: stage, BACKUP_ENCRYPTION_KEY: backupKey },
    windowsHide: true, timeout: 90_000, maxBuffer: 1024 * 1024
  });
  const backups = (await readdir(stage)).filter(file => file.endsWith('.dump.enc'));
  assert.equal(backups.length, 1);
  const encryptedDump = await readFile(join(stage, backups[0]));
  assert.equal(encryptedDump.subarray(0, 5).toString(), 'ZENC1');
  const decipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(backupKey).digest(), encryptedDump.subarray(5, 17));
  decipher.setAuthTag(encryptedDump.subarray(17, 33));
  const decryptedBytes = Buffer.concat([decipher.update(encryptedDump.subarray(33)), decipher.final()]);
  assert.equal(decryptedBytes.subarray(0, 5).toString(), 'PGDMP');
  const dump = join(stage, 'decrypted-verify.dump');
  await writeFile(dump, decryptedBytes);
  let binary = process.env.PG_RESTORE_PATH || 'pg_restore';
  if (!process.env.PG_RESTORE_PATH && process.platform === 'win32') {
    const pgRoot = join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL');
    const versions = (await readdir(pgRoot)).filter(v => /^\d+$/.test(v)).sort((a,b) => Number(b)-Number(a));
    binary = join(pgRoot, versions[0], 'bin', 'pg_restore.exe');
  }
  await execFile(binary, ['--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', '--host', configured.hostname, '--port', configured.port || '5432', '--username', decodeURIComponent(configured.username), '--dbname', restoredName, dump], {
    env: { ...process.env, PGPASSWORD: decodeURIComponent(configured.password) },
    windowsHide: true, timeout: 90_000, maxBuffer: 1024 * 1024
  });
  assert.equal((await restored.query('SELECT value FROM backup_review_fixture WHERE id=1')).rows[0].value, marker);
  const tablesSql = "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename";
  assert.deepEqual((await restored.query(tablesSql)).rows, (await source.query(tablesSql)).rows);
  const foreignKeysSql = "SELECT conname FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY conname";
  assert.deepEqual((await restored.query(foreignKeysSql)).rows, (await source.query(foreignKeysSql)).rows);
  const report = { status: 'pass', verifiedAt: new Date().toISOString(), migrations: migrations.length, restoredPublicTables: (await restored.query(tablesSql)).rowCount, fixtureDataMatched: true, foreignKeysMatched: true, applicationDatabaseBusinessWrites: false, testOnly: true };
  await writeFile('docs/audit/backup-restore-review-20261022.json', JSON.stringify(report, null, 2) + '\n');
  console.log('PASS real pg_dump / pg_restore round-trip with all application migrations, table and foreign key inventory, and synthetic fixture data.');
} finally {
  await source?.end(); await restored?.end();
  try {
    for (const name of created) {
      assert.match(name, /^(?:backup|restore)_review_\d+_[a-f0-9]{8}$/);
      await maintenance.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    }
  } finally {
    await maintenance.end();
    if (dirname(resolve(stage)) !== temporaryRoot || !basename(stage).startsWith('zain-backup-review-')) throw new Error('Unsafe temporary backup cleanup target.');
    await rm(stage, { recursive: true, force: true });
  }
  console.log('Disposable backup databases and synthetic dump removed.');
}
