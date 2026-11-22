import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import idempotencyResult from '../src/lib/security/idempotency-result.ts';
const { decryptIdempotencyResult, encryptIdempotencyResult } = idempotencyResult;

process.loadEnvFile('.env.local');
const source = new URL(process.env.DATABASE_URL || '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) throw new Error('This test requires local PostgreSQL.');
const databaseName = `gpos_history_${Date.now()}_${randomBytes(4).toString('hex')}`;
if (!/^gpos_history_\d+_[a-f0-9]{8}$/.test(databaseName)) throw new Error('Unsafe fixture database name.');
const target = new URL(source); target.pathname = `/${databaseName}`;
const secret = randomBytes(48).toString('base64url');
process.env.SESSION_SECRET = secret;
const env = { ...process.env, DATABASE_URL: target.toString(), SESSION_SECRET: secret };
const admin = new pg.Pool({ connectionString: source.toString(), connectionTimeoutMillis: 5000 });
let pool, created = false, removed = false;
const results = [];
const giftCode = 'SYNTHETIC-GIFT-' + randomBytes(16).toString('hex');
const signingMarker = 'SYNTHETIC-OLD-PRIVATE-' + randomBytes(16).toString('hex');
const recoveryMarker = 'SYNTHETIC-OLD-RECOVERY-' + randomBytes(16).toString('hex');
const actor = randomUUID();
const applyArgs = ['--apply', '--database-name', databaseName, '--acknowledge-backup'];
const check = async (name, fn) => { await fn(); results.push({ name, status: 'pass' }); console.log('PASS ' + name); };
async function run(args = [], expected = 0, overrides = {}) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/reconcile-security-history.ts', ...args],
    { env: { ...env, ...overrides }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { output += value; });
  const [code] = await once(child, 'exit');
  assert.equal(code, expected, 'Reconciliation exited with an unexpected status; private diagnostics suppressed.');
  for (const marker of [giftCode, signingMarker, recoveryMarker, secret, target.toString()]) assert.equal(output.includes(marker), false, 'Maintenance output exposed private fixture data.');
  return code === 0 ? JSON.parse(output) : output;
}
const snapshot = async () => (await pool.query('SELECT user_id,request_key,operation,request_hash,result,created_at FROM operation_requests ORDER BY user_id,request_key')).rows;
const insert = (requestKey, value, operation = 'gift-issue') => pool.query(
  'INSERT INTO operation_requests(user_id,request_key,operation,request_hash,result,created_at) VALUES($1,$2,$3,$4,$5,$6)',
  [actor, requestKey, operation, 'unchanged-request-hash', JSON.stringify(value), '2025-01-02T03:04:05.000Z']);
try {
  await admin.query(`CREATE DATABASE "${databaseName}"`); created = true;
  pool = new pg.Pool({ connectionString: target.toString(), connectionTimeoutMillis: 5000 });
  for (const name of (await readdir('db/migrations')).filter(name => name.endsWith('.sql')).sort()) await pool.query(await readFile(`db/migrations/${name}`, 'utf8'));
  await pool.query('INSERT INTO users(id,username,display_name,password_hash) VALUES($1,$2,$3,$4)', [actor, 'history_fixture', 'History fixture', 'not-a-login-password']);
  await pool.query('UPDATE app_license_state SET private_key=$1,master_recovery_key=$2 WHERE singleton=true', [signingMarker, recoveryMarker]);
  const firstRequest = '00000000-0000-0000-0000-000000000001';
  const invalidRequest = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const value = { id: randomUUID(), giftCode, balance: 75 };
  await insert(firstRequest, value);
  await insert(invalidRequest, { giftCode });
  await insert(randomUUID(), { retained: 'other-operation-result' }, 'expense');
  await check('default dry-run reports only counts and leaves all historical rows untouched', async () => {
    const before = await snapshot(), report = await run();
    assert.equal(report.mode, 'dry-run'); assert.equal(report.before.legacyPlaintextGiftResults, 2);
    assert.equal(report.before.legacyPrivateSigningMaterial, true); assert.equal(report.before.legacyRecoveryMaterial, true);
    assert.deepEqual(await snapshot(), before);
  });
  await check('apply requires explicit backup acknowledgement and an exact target database', async () => {
    const before = await snapshot();
    await run(['--apply'], 1);
    await run(['--apply', '--database-name', databaseName, '--acknowledge-backup', '--dry-run'], 1);
    await run(['--apply', '--database-name', databaseName + '_wrong', '--acknowledge-backup'], 1);
    assert.deepEqual(await snapshot(), before);
  });
  await check('a malformed legacy payload rolls back earlier valid encryptions in the same batch', async () => {
    const before = await snapshot(); await run(applyArgs, 1); assert.deepEqual(await snapshot(), before);
    await pool.query('DELETE FROM operation_requests WHERE user_id=$1 AND request_key=$2', [actor, invalidRequest]);
  });
  const protectedRequest = randomUUID();
  await insert(protectedRequest, encryptIdempotencyResult(value, { actorId: actor, requestKey: protectedRequest, operation: 'gift-issue' }));
  await check('a mismatched signing key prevents migration without losing plaintext or encrypted history', async () => {
    const before = await snapshot(); await run(applyArgs, 1, { SESSION_SECRET: randomBytes(48).toString('base64url') });
    assert.deepEqual(await snapshot(), before);
  });
  for (let index = 0; index < 500; index++) await insert(randomUUID(), value);
  const before = await snapshot();
  await check('apply encrypts at most 500 legacy results and preserves their request identities and timestamps', async () => {
    const report = await run(applyArgs);
    assert.equal(report.encryptedLegacyResults, 500); assert.equal(report.verifiedEncryptedResults, 1);
    assert.equal(report.after.legacyPlaintextGiftResults, 1); assert.equal(report.after.encryptedGiftResults, 501);
    const after = await snapshot();
    assert.deepEqual(after.map(({ result, ...identity }) => identity), before.map(({ result, ...identity }) => identity));
    for (const row of after.filter(row => row.operation === 'gift-issue' && row.result.type === 'encrypted-idempotency-result'))
      assert.deepEqual(decryptIdempotencyResult(row.result, { actorId: row.user_id, requestKey: row.request_key, operation: 'gift-issue' }), value);
  });
  await check('remaining batches complete and subsequent apply is idempotent without rotating or deleting keys', async () => {
    assert.equal((await run(applyArgs)).encryptedLegacyResults, 1);
    const before = await snapshot(), report = await run(applyArgs);
    assert.equal(report.encryptedLegacyResults, 0); assert.equal(report.after.legacyPlaintextGiftResults, 0);
    assert.equal(report.verifiedEncryptedResults, 502); assert.equal(report.keysRotated, false); assert.equal(report.historicalKeysDeleted, false);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await pool.query('SELECT private_key,master_recovery_key FROM app_license_state WHERE singleton=true')).rows[0], { private_key: signingMarker, master_recovery_key: recoveryMarker });
  });
  await check('encrypted verification is read-only and invalid historical entries are counted separately', async () => {
    await insert(randomUUID(), null);
    const before = await snapshot(), report = await run(['--dry-run', '--verify-encrypted']);
    assert.equal(report.verifiedEncryptedResults, 502); assert.equal(report.before.malformedGiftResults, 1);
    assert.deepEqual(await snapshot(), before);
  });
  console.log(`${results.length} security history checks passed.`);
} catch (error) {
  results.push({ name: 'security history run', status: 'fail' });
  console.error(error instanceof assert.AssertionError ? error.message : 'Security history integration failed; private diagnostics suppressed.'); process.exitCode = 1;
} finally {
  if (pool) await pool.end();
  if (created) {
    await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
    await admin.query(`DROP DATABASE "${databaseName}"`); removed = true;
    console.log('Isolated security history database removed.');
  }
  await admin.end(); await mkdir('review-results', { recursive: true });
  await writeFile('review-results/security-history.json', JSON.stringify({ at: new Date().toISOString(), databaseIsolated: true, temporaryDatabaseRemoved: removed, results }, null, 2));
}
