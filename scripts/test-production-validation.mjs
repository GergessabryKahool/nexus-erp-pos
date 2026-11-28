import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { hasSafeHsts, isPlaceholder, isValidCustomerMessageEndpoint, parseProductionOrigin } from './production-validation.mjs';

test('shipped secret placeholders are rejected while synthetic test credentials are not', async () => {
  const template = await readFile(new URL('../.env.production.example', import.meta.url), 'utf8');
  for (const key of ['SESSION_SECRET', 'RESEND_API_KEY', 'CUSTOMER_MESSAGE_TOKEN', 'BACKUP_ENCRYPTION_KEY']) {
    const value = new RegExp('^' + key + '=(.*)$', 'm').exec(template)?.[1].trim();
    assert.ok(value, key + ' exists in the shipped template');
    assert.equal(isPlaceholder(value), true, key + ' template value must not pass production validation');
  }
  const devTemplate = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  const devBackupKey = /^BACKUP_ENCRYPTION_KEY=(.*)$/m.exec(devTemplate)?.[1].trim();
  assert.ok(devBackupKey, 'BACKUP_ENCRYPTION_KEY exists in .env.example');
  assert.equal(isPlaceholder(devBackupKey), true);
  for (const value of [undefined, '', '  ', 'CHANGE_ME', 'change-me-now', 'REPLACE_WITH_PRIVATE_ADAPTER_TOKEN', 'replace-with-a-long-random-secret', 'YOUR_API_KEY', 'your-secret', 'URL_ENCODED_DATABASE_APP_PASSWORD']) assert.equal(isPlaceholder(value), true);
  for (const value of ['synthetic-test-provider-key', 'fixture-key', 'aF9rQn5V2mP8xW7kL0cD3sY6uH4jB1zE']) assert.equal(isPlaceholder(value), false);
});

test('gitignore excludes secret files, keys, backups and archive bundles, and leaked archive is removed', async () => {
  const gitignore = await readFile(new URL('../.gitignore', import.meta.url), 'utf8');
  const lines = new Set(gitignore.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  for (const required of ['.env', '.env.local', '.env.production', '*.zip', '*.dump', '*.enc', '*.pem', '*.key', '*.p12', '*.pfx', '.local-backups/']) {
    assert.equal(lines.has(required), true, `.gitignore must exclude ${required}`);
  }
  await assert.rejects(
    () => readFile(new URL('../nexus.zip', import.meta.url)),
    error => error?.code === 'ENOENT',
    'legacy nexus.zip archive containing .env.local must stay removed'
  );
});

test('production origin accepts public HTTPS origins and rejects template, private and credentialed values', () => {
  assert.equal(parseProductionOrigin('https://pos.acme.com').origin, 'https://pos.acme.com');
  assert.equal(parseProductionOrigin('https://pos.acme.com:8443/').port, '8443');
  assert.equal(parseProductionOrigin('https://8.8.8.8').hostname, '8.8.8.8');
  for (const value of [
    undefined, '', 'garbage', 'http://pos.acme.com', 'https://pos.example.com',
    'https://shop.example.org', 'https://shop.example.net', 'https://shop.test',
    'https://shop.invalid', 'https://shop.local', 'https://localhost', 'https://pos.localhost',
    'https://DB_HOST', 'https://YOUR-DOMAIN.com', 'https://127.0.0.1', 'https://127.1',
    'https://2130706433', 'https://0.0.0.0', 'https://[::]', 'https://[::1]',
    'https://[::ffff:127.0.0.1]', 'https://10.1.2.3', 'https://172.16.0.5',
    'https://192.168.1.1', 'https://100.64.0.1', 'https://169.254.169.254',
    'https://192.0.2.1', 'https://198.51.100.1', 'https://203.0.113.1', 'https://224.1.1.1',
    'https://[fd00::1]', 'https://[fe80::1]', 'https://[2001:db8::1]',
    'https://user:private-password@pos.acme.com', 'https://@pos.acme.com',
    'https://pos.acme.com/admin', 'https://pos.acme.com/admin/..', 'https://pos.acme.com/%2e%2e',
    'https://pos.acme.com\\', 'https://pos.acme.com/?q=1', 'https://pos.acme.com/?',
    'https://pos.acme.com/#top', 'https://pos.acme.com/#', 'https://pos.acme.com/\nadmin'
  ]) assert.throws(() => parseProductionOrigin(value), /Set APP_BASE_URL/);
  assert.throws(() => parseProductionOrigin('https://user:private-password@pos.acme.com'), error => !error.message.includes('private-password'));
});

test('messaging endpoint keeps paths/query and private HTTPS adapters but rejects unsafe samples', async () => {
  const template = await readFile(new URL('../.env.production.example', import.meta.url), 'utf8');
  const sample = /^CUSTOMER_MESSAGE_ENDPOINT=(.*)$/m.exec(template)?.[1].trim();
  assert.equal(isValidCustomerMessageEndpoint(sample), false);
  for (const value of ['https://messages.acme.com/v1/messages', 'https://messages.acme.com/send?channel=whatsapp', 'https://10.0.0.5:8443/send', 'https://192.168.1.5/send', 'https://[fd00::5]/messages']) assert.equal(isValidCustomerMessageEndpoint(value), true);
  for (const value of [
    undefined, '', 'not-a-url', 'http://messages.acme.com/v1/messages', 'https://YOUR-ADAPTER.acme.com/send',
    'https://adapter.example.org/send', 'https://adapter.test/send', 'https://localhost/messages',
    'https://127.0.0.1/send', 'https://0.0.0.0/send', 'https://[::1]/send', 'https://[::]/send',
    'https://169.254.169.254/send', 'https://203.0.113.5/send', 'https://[2001:db8::1]/send',
    'https://user:secret@messages.acme.com/send', 'https://messages.acme.com/send#fragment', 'https://messages.acme.com/send#'
  ]) assert.equal(isValidCustomerMessageEndpoint(value), false);
});

test('HSTS requires a valid unique max-age of at least one year', () => {
  for (const value of [
    'max-age=31536000', 'max-age=63072000; includeSubDomains; preload',
    '  MAX-AGE = "31536000" ; includeSubDomains', '; max-age=00031536000;',
    'other="semicolon;quoted"; max-age=31536000', 'max-age="3153\\6000"'
  ]) assert.equal(hasSafeHsts(value), true, value);
  for (const value of [
    undefined, '', 'max-age=0', 'max-age=1', 'max-age=31535999', 'x-max-age=31536000',
    'max-age=-31536000', 'max-age=31536000junk', 'max-age=3.1536e7', "max-age='31536000'",
    'max-age="31536000', 'max-age=31536000; max-age=0', 'max-age=31536000; MAX-AGE=63072000',
    'max-age=31536000; includeSubDomains; includesubdomains', 'max-age=31536000; includeSubDomains=false',
    'max-age=31536000, max-age=31536000', 'max-age=31536000\r\nx-header=value',
    'other="unterminated;max-age=31536000'
  ]) assert.equal(hasSafeHsts(value), false, String(value));
});

test('actual smoke CLI validates stubbed HTTPS responses and rejects unsafe origins before fetching', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const temporary = await mkdtemp(join(temporaryRoot, 'nexus-smoke-cli-'));
  try {
    const preload = join(temporary, 'stub-fetch.mjs');
    await writeFile(preload, [
      "import net from 'node:net';",
      "net.Socket.prototype.connect = function () { throw new Error('Real network is disabled in the smoke CLI regression.'); };",
      'let calls = 0;',
      "process.on('exit', () => console.error('STUB_FETCH_CALLS=' + calls));",
      'globalThis.fetch = async function (input) {',
      '  calls++;',
      '  const path = new URL(input).pathname;',
      '  const mode = process.env.SMOKE_STUB_CASE;',
      "  if (path === '/api/health') return new Response(JSON.stringify({ status: mode === 'unavailable' ? 'unavailable' : 'ok' }), { status: mode === 'health503' ? 503 : 200, headers: { 'content-type': 'application/json' } });",
      "  if (path !== '/') throw new Error('Unexpected stub request path.');",
      "  return new Response('<!doctype html><title>Smoke fixture</title>', { status: 200, headers: {",
      "    'strict-transport-security': mode === 'hsts0' ? 'max-age=0' : 'max-age=31536000; includeSubDomains',",
      "    'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': \"default-src 'self'\"",
      '  } });',
      '};'
    ].join('\n'));
    const allowedEnvironment = /^(?:path|systemroot|windir|comspec|pathext|temp|tmp|appdata|localappdata|programfiles|programfiles\(x86\)|programw6432|systemdrive|userprofile|home)$/i;
    const baseEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowedEnvironment.test(key)));
    const script = fileURLToPath(new URL('./smoke-production.mjs', import.meta.url));
    const run = (mode, origin = 'https://pos.acme.com') => {
      const result = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, script], {
        env: { ...baseEnvironment, NODE_ENV: 'production', APP_BASE_URL: origin, SMOKE_STUB_CASE: mode },
        encoding: 'utf8', timeout: 10000, windowsHide: true, maxBuffer: 1024 * 1024
      });
      assert.equal(result.error, undefined, 'smoke child must complete within its timeout');
      return { ...result, output: result.stdout + result.stderr };
    };
    const valid = run('valid');
    assert.equal(valid.status, 0, valid.output);
    assert.match(valid.output, /PASS  Public HTTPS health endpoint and database connection/);
    assert.match(valid.output, /PASS  Home page and production security headers over HTTPS/);
    assert.match(valid.output, /STUB_FETCH_CALLS=2/);

    const zeroHsts = run('hsts0');
    assert.notEqual(zeroHsts.status, 0);
    assert.match(zeroHsts.output, /Strict-Transport-Security.*31536000/);
    assert.match(zeroHsts.output, /STUB_FETCH_CALLS=2/);

    const unavailable = run('unavailable');
    assert.notEqual(unavailable.status, 0);
    assert.match(unavailable.output, /did not report an available database/);
    assert.match(unavailable.output, /STUB_FETCH_CALLS=1/);

    const unhealthyHttp = run('health503');
    assert.notEqual(unhealthyHttp.status, 0);
    assert.match(unhealthyHttp.output, /health endpoint returned HTTP 503/);
    assert.match(unhealthyHttp.output, /STUB_FETCH_CALLS=1/);

    for (const origin of ['http://pos.acme.com', 'https://pos.example.com']) {
      const unsafe = run('valid', origin);
      assert.notEqual(unsafe.status, 0);
      assert.match(unsafe.output, /Set APP_BASE_URL/);
      assert.match(unsafe.output, /STUB_FETCH_CALLS=0/);
    }
    const credential = 'smoke-regression-private-credential';
    const credentialed = run('valid', 'https://operator:' + credential + '@pos.acme.com');
    assert.notEqual(credentialed.status, 0);
    assert.match(credentialed.output, /Set APP_BASE_URL/);
    assert.match(credentialed.output, /STUB_FETCH_CALLS=0/);
    assert.equal(credentialed.output.includes(credential), false, 'rejected URL credentials must not appear in CLI output');
  } finally {
    const resolved = await realpath(temporary);
    if (dirname(resolved) !== temporaryRoot || !basename(resolved).startsWith('nexus-smoke-cli-')) throw new Error('Unsafe smoke test cleanup target.');
    await rm(resolved, { recursive: true, force: true });
  }
});
