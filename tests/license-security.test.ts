import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import {
  currentLicenseState, enforceApplicationLicense, installationFingerprint, issueLicenseCode,
  LicenseConfigurationError, LicenseRequiredError, readLicenseInstanceSecret,
  readLicensePrivateKey, readLicensePublicKey, verifyLicenseCode,
} from '../src/lib/security/license';
import { getOrRegisterDeviceStatus } from '../src/lib/security/device-license';
import { memoryCache } from '../src/lib/server/memory-cache';

const configurationNames = [
  'LICENSE_PUBLIC_KEY_PEM', 'LICENSE_PUBLIC_KEY_PATH', 'LICENSE_PRIVATE_KEY_PEM', 'LICENSE_PRIVATE_KEY_PATH',
  'LICENSE_INSTANCE_SECRET', 'LICENSE_INSTANCE_SECRET_PATH', 'LICENSE_ENFORCEMENT',
] as const;
type Row = Record<string, unknown>;

async function isolatedConfig(work: (statements: string[], setRows: (rows: (sql: string) => Row[]) => void) => Promise<void>): Promise<void> {
  const oldPool = global.__gergesPool;
  const oldEnv = Object.fromEntries(configurationNames.map(name => [name, process.env[name]]));
  const statements: string[] = [];
  let rowsFor = (_sql: string): Row[] => [];
  for (const name of configurationNames) delete process.env[name];
  global.__gergesPool = {
    async query(sql: string) { statements.push(sql); const rows = rowsFor(sql); return { rows, rowCount: rows.length }; },
  } as unknown as Pool;
  memoryCache.clear();
  try { await work(statements, rows => { rowsFor = rows; }); }
  finally {
    global.__gergesPool = oldPool;
    memoryCache.clear();
    for (const name of configurationNames) { const value = oldEnv[name]; if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
}

test('license verification reads never create or replace trust material', async () => isolatedConfig(async (statements, setRows) => {
  assert.equal(await readLicensePublicKey(), null);
  assert.equal(await readLicensePrivateKey(), null);
  await assert.rejects(readLicenseInstanceSecret(), LicenseConfigurationError);
  assert.ok(statements.every(sql => /^SELECT /u.test(sql)));
  assert.equal(statements.some(sql => sql.includes('private_key')), false);
  const pair = generateKeyPairSync('ed25519');
  const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  setRows(sql => sql.includes('public_key') ? [{ public_key: publicPem }] : [{ instance_secret: 'a'.repeat(48) }]);
  assert.equal((await readLicensePublicKey())?.asymmetricKeyType, 'ed25519');
  assert.equal(await readLicenseInstanceSecret(), 'a'.repeat(48));
  assert.ok(statements.every(sql => /^SELECT /u.test(sql)));
}));

test('invalid explicit license configuration never falls back to database authority', async () => isolatedConfig(async (statements, setRows) => {
  setRows(() => [{ public_key: 'ignored', instance_secret: 'a'.repeat(48) }]);
  process.env.LICENSE_PUBLIC_KEY_PEM = 'invalid-key';
  await assert.rejects(readLicensePublicKey(), LicenseConfigurationError);
  process.env.LICENSE_INSTANCE_SECRET = 'short';
  await assert.rejects(readLicenseInstanceSecret(), LicenseConfigurationError);
  process.env.LICENSE_PRIVATE_KEY_PEM = 'invalid-key';
  await assert.rejects(readLicensePrivateKey(), LicenseConfigurationError);
  assert.equal(statements.length, 0);
}));

test('existing DB public keys and instance secrets continue validating offline licenses without DB issuer keys', async () => isolatedConfig(async (statements, setRows) => {
  const pair = generateKeyPairSync('ed25519');
  const installationId = randomUUID();
  const secret = 'a'.repeat(48);
  const fingerprint = installationFingerprint(installationId, secret)!;
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ version: 1, product: 'gerges-pos', licenseId: randomUUID(), instanceFingerprint: fingerprint, issuedAt: now - 60, expiresAt: now + 3600 }));
  const activationCode = `${payload.toString('base64url')}.${sign(null, payload, pair.privateKey).toString('base64url')}`;
  setRows(sql => sql.includes('installation_id AS') ? [{ installationId, activationCode, enforcement: 'required' }]
    : sql.includes('public_key') ? [{ public_key: pair.publicKey.export({ type: 'spki', format: 'pem' }) }]
      : [{ instance_secret: secret }]);
  const state = await currentLicenseState();
  assert.equal(state.status, 'active');
  assert.equal(state.canIssue, false);
  assert.ok(statements.every(sql => /^SELECT /u.test(sql)));
  await enforceApplicationLicense();
  assert.equal(statements.some(sql => sql.includes('private_key')), false);
}));

test('missing license keys and misspelled enforcement fail closed, and cached expiry cannot grant extra access', async () => isolatedConfig(async (_statements, setRows) => {
  const installationId = randomUUID();
  setRows(sql => sql.includes('installation_id AS') ? [{ installationId, activationCode: null, enforcement: 'required' }]
    : sql.includes('instance_secret') ? [{ instance_secret: 'a'.repeat(48) }] : []);
  assert.equal((await currentLicenseState()).status, 'configuration_required');
  await assert.rejects(enforceApplicationLicense(), LicenseConfigurationError);
  memoryCache.clear();
  process.env.LICENSE_ENFORCEMENT = 'requried';
  await assert.rejects(currentLicenseState(), LicenseConfigurationError);
  delete process.env.LICENSE_ENFORCEMENT;
  memoryCache.set('license:state', { enforcement: 'required', status: 'active', publicKeyConfigured: true, instanceSecretConfigured: true, license: { expiresAt: Math.floor(Date.now() / 1000) - 1 } }, 30_000, 'license');
  await assert.rejects(enforceApplicationLicense(), LicenseRequiredError);
}));

test('license issuance requires explicitly provisioned Ed25519 issuer credentials and bounded duration', async () => isolatedConfig(async (statements) => {
  await assert.rejects(issueLicenseCode('a'.repeat(64), 365), LicenseConfigurationError);
  for (const duration of [NaN, Infinity, 0.5, -1, 36501]) await assert.rejects(issueLicenseCode('a'.repeat(64), duration), /VALIDATION:/);
  const pair = generateKeyPairSync('ed25519');
  process.env.LICENSE_PRIVATE_KEY_PEM = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const code = await issueLicenseCode('a'.repeat(64), 365);
  assert.equal(verifyLicenseCode(code, pair.publicKey, 'a'.repeat(64)).status, 'active');
  assert.equal(statements.length, 0);
}));

test('expired enrolled device status stays unauthorized without writing an unsupported expired status', async () => isolatedConfig(async (statements, setRows) => {
  setRows(sql => sql.includes('device_enforcement') ? [{ device_enforcement: 'required' }]
    : sql.startsWith('SELECT id, device_fingerprint') ? [{ id: randomUUID(), device_fingerprint: 'DEV-1234-ABCD', device_name: 'Device', status: 'active', expires_at: new Date(Date.now() - 1000) }] : []);
  const result = await getOrRegisterDeviceStatus({ fingerprint: 'DEV-1234-ABCD' });
  assert.equal(result.authorized, false);
  assert.equal(result.status, 'expired');
  assert.equal('id' in result.device, false);
  assert.equal(statements.some(sql => /SET status\s*=\s*'expired'/u.test(sql)), false);
}));

test('unauthenticated device checks do not insert when enforcement is off or overwrite metadata on existing devices', async () => isolatedConfig(async (statements, setRows) => {
  setRows(sql => sql.includes('device_enforcement') ? [{ device_enforcement: 'off' }] : []);
  const offResult = await getOrRegisterDeviceStatus({ fingerprint: 'ANON-OFF-DEVICE', browser: 'Spoofed', ipAddress: '203.0.113.9', authenticated: false });
  assert.equal(offResult.authorized, true);
  assert.equal(offResult.enforcement, 'off');
  assert.equal(statements.some(sql => sql.includes('INSERT INTO authorized_devices')), false);

  statements.length = 0;
  setRows(sql => sql.includes('device_enforcement') ? [{ device_enforcement: 'required' }]
    : sql.startsWith('SELECT id, device_fingerprint') ? [{ id: randomUUID(), device_fingerprint: 'CASHIER-TERM-1', device_name: 'Main Register', status: 'active', expires_at: null }] : []);
  const anonExisting = await getOrRegisterDeviceStatus({ fingerprint: 'CASHIER-TERM-1', browser: 'Evil', os: 'Attacker', ipAddress: '203.0.113.9', authenticated: false });
  assert.equal(anonExisting.authorized, true);
  assert.equal(anonExisting.device.deviceName, '');
  assert.equal(statements.some(sql => sql.includes('UPDATE authorized_devices')), false);

  statements.length = 0;
  const authExisting = await getOrRegisterDeviceStatus({ fingerprint: 'CASHIER-TERM-1', browser: 'Chrome', os: 'Windows', authenticated: true });
  assert.equal(authExisting.device.deviceName, 'Main Register');
  assert.equal(statements.some(sql => sql.includes('UPDATE authorized_devices')), true);
}));

test('quoted PEM env vars with escaped CRLF or LF newlines load cleanly for issuance and verification', async () => isolatedConfig(async () => {
  const pair = generateKeyPairSync('ed25519');
  const pubPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString().replace(/\n/g, '\\r\\n');
  const privPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n');
  process.env.LICENSE_PUBLIC_KEY_PEM = `"${pubPem}"`;
  process.env.LICENSE_PRIVATE_KEY_PEM = `'${privPem}'`;
  const loadedPub = await readLicensePublicKey();
  const loadedPriv = await readLicensePrivateKey();
  assert.equal(loadedPub?.asymmetricKeyType, 'ed25519');
  assert.equal(loadedPriv?.asymmetricKeyType, 'ed25519');
  const code = await issueLicenseCode('c'.repeat(64), 30);
  assert.equal(verifyLicenseCode(code, loadedPub!, 'c'.repeat(64)).status, 'active');
}));
