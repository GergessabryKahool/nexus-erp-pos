// A process-bounded browser regression against one owned, disposable fixture.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { spawn, execFile as execFileCallback } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import pg from 'pg';

const execFile = promisify(execFileCallback);
const base = 'http://127.0.0.1:4340';
const fixtureRun = 'business-legacy-20261025';
const out = 'docs/audit/business-20261025';
const legacy = 'Legacy7', next = 'Updated-local-fixture-2026!';
const redact = value => String(value).replaceAll(legacy, '[fixture password]').replaceAll(next, '[fixture password]').slice(0, 1000);
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function bounded(label, promise, milliseconds) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out.`)), milliseconds); })]); }
  finally { clearTimeout(timer); }
}

async function browserWorker() {
  const report = { checks: [], jsErrors: [], screenshot: false, browserClosed: false };
  let browser;
  const check = async (name, operation) => { await bounded(name, operation(), 15000); report.checks.push({ name, status: 'pass' }); console.log('PASS ' + name); };
  try {
    browser = await bounded('launch browser', chromium.launch({ channel: 'chrome', headless: true }), 12000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', reducedMotion: 'reduce' });
    context.setDefaultTimeout(10000); context.setDefaultNavigationTimeout(15000);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === base || ['data:', 'blob:', 'about:'].includes(url.protocol) ? route.continue() : route.abort();
    });
    const login = password => context.request.post(base + '/api/auth/login', { headers: { Origin: base }, data: { username: 'admin', password }, timeout: 10000 });
    await check('legacy seven-character password authenticates through real HTTP', async () => {
      assert.equal((await login(legacy)).status(), 200);
      assert.equal((await context.request.get(base + '/api/me', { timeout: 10000 })).status(), 200);
    });
    const oldCookie = (await context.cookies(base)).filter(cookie => cookie.httpOnly).map(cookie => cookie.name + '=' + cookie.value).join('; ');
    assert.ok(oldCookie);
    const page = await context.newPage();
    page.on('pageerror', error => report.jsErrors.push(redact(error.message)));
    console.log('STAGE backend navigation');
    await bounded('backend navigation', page.goto(base + '/backend', { waitUntil: 'commit', timeout: 15000 }), 16000);
    const form = page.locator('.backend-account-password form');
    await check('backend account form loads in a fresh browser context', async () => { await form.waitFor({ state: 'visible', timeout: 12000 }); });
    console.log('STAGE current field');
    const current = form.getByLabel('كلمة المرور الحالية', { exact: true });
    const fresh = form.getByLabel('كلمة المرور الجديدة', { exact: true });
    const confirm = form.getByLabel('تأكيد كلمة المرور الجديدة', { exact: true });
    await check('current password permits legacy length while new passwords keep the minimum', async () => {
      await current.fill(legacy, { timeout: 10000 });
      assert.equal(await current.evaluate(element => element.validity.valid), true);
      assert.ok(Number(await fresh.getAttribute('minlength')) >= 8);
      assert.ok(Number(await confirm.getAttribute('minlength')) >= 8);
      assert.equal(await current.getAttribute('required'), '');
      assert.equal(await current.getAttribute('maxlength'), '256');
    });
    console.log('STAGE new fields');
    await bounded('fill new password', fresh.fill(next, { timeout: 10000 }), 12000);
    await bounded('fill confirmation', confirm.fill(next, { timeout: 10000 }), 12000);
    await check('real browser submission upgrades the password and keeps the current session usable', async () => {
      assert.equal(await form.evaluate(element => element.checkValidity()), true);
      const [response] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/account-password' && response.request().method() === 'POST', { timeout: 12000 }),
        form.getByRole('button', { name: 'تغيير كلمة المرور', exact: true }).click({ timeout: 10000 })
      ]);
      assert.equal(response.status(), 200);
      assert.equal((await context.request.get(base + '/api/me', { timeout: 10000 })).status(), 200);
    });
    await check('previous session and old password are denied; the new password signs in', async () => {
      const old = await context.request.get(base + '/api/me', { headers: { Cookie: oldCookie }, timeout: 10000 });
      assert.equal(old.status(), 401);
      assert.equal((await login(legacy)).status(), 401);
      assert.equal((await login(next)).status(), 200);
      assert.equal((await context.request.get(base + '/api/me', { timeout: 10000 })).status(), 200);
    });
    await check('legacy password browser journey has no uncaught JavaScript errors', async () => { assert.deepEqual(report.jsErrors, []); });
    try { await bounded('proof screenshot', form.screenshot({ path: out + '/screenshots/browser-legacy-password.png', timeout: 2000, animations: 'disabled' }), 2500); report.screenshot = true; }
    catch { report.screenshotUnavailable = true; }
  } catch (error) {
    report.checks.push({ name: 'legacy browser journey', status: 'fail', error: redact(error.message) });
    console.error('FAIL ' + redact(error.message));
  } finally {
    await writeFile(out + '/browser-legacy-worker.json', JSON.stringify(report, null, 2) + '\n');
    if (browser) {
      try { await bounded('browser cleanup', browser.close(), 4000); report.browserClosed = true; await writeFile(out + '/browser-legacy-worker.json', JSON.stringify(report, null, 2) + '\n'); }
      catch { console.error('WORKER_NEEDS_FORCE_CLEANUP'); await delay(120000); }
    }
    if (report.checks.some(row => row.status === 'fail')) process.exitCode = 1;
  }
}

async function forceOwnedTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') await execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 10000 }).catch(() => {});
  else child.kill('SIGKILL');
}

async function supervisor() {
  await mkdir(out + '/screenshots', { recursive: true });
  const report = { at: new Date().toISOString(), realApiAndDatabase: true, applicationApisMocked: false, syntheticDataOnly: true, providerCalls: false, workerDeadlineMs: 60000, checks: [], jsErrors: [] };
  let fixture, worker, db, maintenance, metadata, completed = false;
  let forceCleanup = false;
  const watchdog = setTimeout(() => { console.error('Outer deadline reached.'); void forceOwnedTree(worker); fixture?.stdin?.write('stop\n'); }, 90000);
  try {
    fixture = spawn(process.execPath, ['scripts/review-browser-fixture.mjs', '--full-audit'], { env: { ...process.env, BROWSER_AUDIT_PORT: '4340', AUDIT_RUN_ID: fixtureRun }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    fixture.stdout.on('data', value => { output = (output + value).slice(-8192); });
    fixture.stderr.on('data', value => { output = (output + value).slice(-8192); });
    await bounded('fixture startup', (async () => { while (!output.includes('READY ' + base)) { if (fixture.exitCode !== null) throw new Error('Owned fixture failed to start.'); await delay(100); } })(), 25000);
    metadata = JSON.parse(await readFile(`docs/audit/${fixtureRun}/browser-fixture.json`, 'utf8'));
    assert.match(metadata.database, /^nexus_browser_\d{13}_[a-f0-9]{12}$/); assert.equal(metadata.base, base);
    process.loadEnvFile('.env.local'); const source = new URL(process.env.DATABASE_URL);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)); assert.notEqual(source.pathname, '/' + metadata.database);
    const fixtureUrl = new URL(source); fixtureUrl.pathname = '/' + metadata.database;
    db = new pg.Pool({ connectionString: fixtureUrl.toString(), connectionTimeoutMillis: 5000, statement_timeout: 5000, query_timeout: 6000 });
    assert.equal((await db.query('SELECT current_database() AS n')).rows[0].n, metadata.database);
    const salt = randomBytes(16).toString('base64url');
    await db.query("UPDATE users SET password_hash=$1 WHERE username='admin'", ['scrypt$' + salt + '$' + scryptSync(legacy, salt, 64).toString('base64url')]);
    // Browser worker receives no application env-file or database credentials.
    const allowed = /^(?:path|systemroot|windir|comspec|pathext|temp|tmp|appdata|localappdata|programfiles|programfiles\(x86\)|programw6432|systemdrive|userprofile|home)$/i;
    const workerEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
    worker = spawn(process.execPath, [fileURLToPath(import.meta.url), '--browser-worker'], { env: workerEnvironment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    worker.stdout.on('data', value => process.stdout.write(value));
    worker.stderr.on('data', value => { const text = value.toString(); process.stderr.write(text); if (text.includes('WORKER_NEEDS_FORCE_CLEANUP')) { forceCleanup = true; void forceOwnedTree(worker); } });
    try { await bounded('browser worker', once(worker, 'exit'), 60000); }
    catch { forceCleanup = true; await forceOwnedTree(worker); throw new Error('Isolated browser worker exceeded its 60-second deadline.'); }
    const result = JSON.parse(await readFile(out + '/browser-legacy-worker.json', 'utf8'));
    report.checks = result.checks; report.jsErrors = result.jsErrors; report.screenshot = result.screenshot; report.browserClosed = result.browserClosed;
    assert.equal(worker.exitCode, 0, 'Browser worker did not finish successfully.');
    assert.ok(report.checks.every(row => row.status === 'pass'));
    completed = true;
  } catch (error) {
    report.checks.push({ name: 'isolated legacy browser run', status: 'fail', error: redact(error.message) });
    console.error('FAIL ' + redact(error.message));
  } finally {
    await forceOwnedTree(worker);
    await db?.end();
    if (fixture && fixture.exitCode === null) {
      const ended = once(fixture, 'exit'); fixture.stdin.write('stop\n');
      try { await bounded('fixture cleanup', ended, 15000); } catch { await forceOwnedTree(fixture); }
    }
    if (metadata) {
      const source = new URL(process.env.DATABASE_URL); source.pathname = '/postgres';
      maintenance = new pg.Pool({ connectionString: source.toString(), connectionTimeoutMillis: 5000, statement_timeout: 5000 });
      let exists = Number((await maintenance.query('SELECT count(*)::int AS n FROM pg_database WHERE datname=$1', [metadata.database])).rows[0].n);
      if (exists) { await maintenance.query(`DROP DATABASE "${metadata.database}" WITH (FORCE)`); exists = Number((await maintenance.query('SELECT count(*)::int AS n FROM pg_database WHERE datname=$1', [metadata.database])).rows[0].n); report.fallbackOwnedDatabaseCleanup = true; }
      report.ownedFixtureRemoved = exists === 0; await maintenance.end();
    } else report.ownedFixtureRemoved = fixture?.exitCode === 0;
    clearTimeout(watchdog); report.workerForceCleanup = forceCleanup;
    report.workerRemoved = !worker || worker.exitCode !== null || worker.signalCode !== null;
    report.generatedDatabaseRemoved = report.ownedFixtureRemoved;
    report.status = completed && report.generatedDatabaseRemoved && report.workerRemoved && report.checks.every(row => row.status === 'pass') ? 'pass' : 'fail';
    await writeFile(out + '/browser-legacy-password.json', JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ passed: report.checks.filter(row => row.status === 'pass').length, failed: report.checks.filter(row => row.status === 'fail').length, ownedFixtureRemoved: report.ownedFixtureRemoved }));
    if (!completed || !report.ownedFixtureRemoved) process.exitCode = 1;
  }
}

if (process.argv.includes('--browser-worker')) await browserWorker();
else await supervisor();
