// BIZ-05 runtime regression: rendered guidance and native financial posting.
// Writes only to the disposable local DB created by review-browser-fixture.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { chromium, expect } from '@playwright/test';

const port = process.env.EXPENSE_AUDIT_PORT || '4481';
assert.match(port, /^\d{4,5}$/);
const base = `http://127.0.0.1:${port}`;
const out = process.env.EXPENSE_AUDIT_OUT || 'docs/audit/reaudit-20261026-b';
const runId = 'reaudit-20261026-b-expense-guidance';
const result = { startedAt: new Date().toISOString(), actualBrowserHttpAndSql: true,
  applicationApisMocked: false, externalProvidersInvoked: false, syntheticDataOnly: true,
  checks: [], evidence: {}, jsErrors: [] };
let fixture, browser, db, page, context, branch, expenseAccount, bankAccount, cashAccount, shift;
async function check(name, work) {
  try { await work(); result.checks.push({ name, status: 'pass' }); console.log('PASS ' + name); }
  catch (error) { result.checks.push({ name, status: 'fail', error: error.message.slice(0, 1800) }); throw error; }
}
async function api(path, data, expected = 201, method = 'POST') {
  const response = await context.request.fetch(base + path, { method, headers: { Origin: base }, data, timeout: 12000 });
  const body = await response.json(); assert.equal(response.status(), expected, body.error || path); return body;
}
async function expense(creditId, memo, expectedDrawer) {
  await page.goto(base + '/?tab=finance-expenses');
  await expect(page.getByRole('heading', { level: 1, name: 'تسجيل مصروف', exact: true })).toBeVisible();
  const form = page.locator('form.server-record-form');
  await form.getByLabel(/^الفرع/).selectOption(branch.id);
  await form.getByLabel(/^التاريخ/).fill('2026-10-26');
  await form.getByLabel(/^الحساب المدين/).selectOption(expenseAccount.id);
  await form.getByLabel(/^الحساب الدائن/).selectOption(creditId);
  await form.getByLabel(/^المبلغ/).fill('10');
  await form.getByLabel(/^البيان/).fill(memo);
  const pending = page.waitForResponse(r => new URL(r.url()).pathname === '/api/actions/expense' && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'تأكيد العملية', exact: true }).click();
  const response = await pending, data = await response.json(); assert.equal(response.status(), 201, data.error);
  await expect(page.locator('.workspace .server-success')).toContainText('تم حفظ العملية.');
  const entry = (await db.query('SELECT status,memo FROM journal_entries WHERE id=$1', [data.id])).rows[0];
  assert.equal(entry.status, 'POSTED'); assert.equal(entry.memo, memo);
  const lines = (await db.query('SELECT account_id,debit,credit FROM journal_lines WHERE journal_entry_id=$1', [data.id])).rows;
  assert.equal(lines.length, 2); assert.equal(Number(lines.find(l => l.account_id === expenseAccount.id).debit), 10);
  assert.equal(Number(lines.find(l => l.account_id === creditId).credit), 10);
  const drawer = Number((await db.query('SELECT expected_cash FROM shifts WHERE id=$1', [shift.id])).rows[0].expected_cash);
  assert.equal(drawer, expectedDrawer);
  await page.reload(); await expect(page.locator('.workspace .server-records tbody')).toContainText(memo);
  return { httpStatus: response.status(), journalId: data.id, posted: true, balancedDebitCredit: 10, expectedDrawer: drawer, reloadHistoryContainsMemo: true };
}
try {
  await mkdir(out + '/screenshots', { recursive: true });
  result.buildId = (await readFile('.next/BUILD_ID', 'utf8')).trim();
  result.runnerSha256 = createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex');
  fixture = spawn(process.execPath, ['scripts/review-browser-fixture.mjs', '--full-audit'], {
    env: { ...process.env, AUDIT_RUN_ID: runId, BROWSER_AUDIT_PORT: port }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = ''; const observe = c => output = (output + c).slice(-8192);
  fixture.stdout.on('data', observe); fixture.stderr.on('data', observe); const started = Date.now();
  while (!output.includes('READY ' + base)) {
    if (fixture.exitCode !== null || Date.now() - started > 45000) throw Error('Owned expense fixture failed to start');
    await new Promise(r => setTimeout(r, 100));
  }
  const metadata = JSON.parse(await readFile(`docs/audit/${runId}/browser-fixture.json`, 'utf8'));
  assert.match(metadata.database, /^nexus_browser_\d{13}_[a-f0-9]{12}$/); assert.equal(metadata.base, base);
  process.loadEnvFile('.env.local'); const url = new URL(process.env.DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)); assert.notEqual(url.pathname, '/' + metadata.database);
  url.pathname = '/' + metadata.database;
  db = new pg.Pool({ connectionString: url.toString(), connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, metadata.database);
  result.database = metadata.database;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', reducedMotion: 'reduce' });
  context.setDefaultTimeout(10000); context.setDefaultNavigationTimeout(15000);
  await context.route('**/*', route => { const u = new URL(route.request().url()); return u.origin === base || ['data:', 'blob:', 'about:'].includes(u.protocol) ? route.continue() : route.abort(); });
  page = await context.newPage(); page.on('pageerror', e => result.jsErrors.push(e.message));
  await page.goto(base + '/login'); await page.getByLabel('اسم المستخدم أو البريد', { exact: true }).fill('admin');
  await page.getByLabel('كلمة المرور', { exact: true }).fill('Browser-fixture-only-2026!');
  await page.getByRole('button', { name: 'دخول النظام', exact: true }).click(); await expect(page.locator('.workspace')).toBeVisible();
  branch = (await db.query("SELECT id FROM branches WHERE code='MAIN'")).rows[0];
  const register = (await db.query('SELECT id FROM cash_registers WHERE branch_id=$1 AND active ORDER BY code LIMIT 1', [branch.id])).rows[0];
  cashAccount = (await db.query("SELECT id FROM accounts WHERE code='SYS-CASH'")).rows[0];
  const suffix = randomUUID().slice(0, 8);
  expenseAccount = await api('/api/resources/accounts', { code: 'EXP-GUIDE-' + suffix, name: 'Expense guidance fixture', account_type: 'EXPENSE', active: true });
  bankAccount = await api('/api/resources/accounts', { code: 'BANK-GUIDE-' + suffix, name: 'Bank guidance fixture', account_type: 'ASSET', active: true });
  shift = await api('/api/shifts', { action: 'open', branchId: branch.id, cashRegisterId: register.id, openingCash: 100, requestKey: randomUUID() });
  await check('BIZ-05 native expense view renders Arabic and English guidance describing system cash drawer behavior', async () => {
    await page.goto(base + '/?tab=finance-expenses');
    const ar = 'الحساب المدين مصروف، والحساب الدائن أصل نقدي أو بنكي. يُسجّل القيد المحاسبي؛ استخدام حساب النقدية النظامي يحدّث درج ورديتك المفتوحة أيضًا.';
    await expect(page.getByText(ar, { exact: true })).toBeVisible(); result.evidence.arabicGuidance = await page.getByText(ar, { exact: true }).innerText();
    await page.screenshot({ path: out + '/screenshots/expense-guidance-ar.png', animations: 'disabled' });
    const enSaved = page.waitForResponse(r => new URL(r.url()).pathname === '/api/preferences' && r.request().method() === 'PATCH' && r.request().postDataJSON()?.language === 'en' && r.ok());
    await page.getByRole('button', { name: 'التبديل إلى الإنجليزية', exact: true }).click(); await enSaved;
    const en = 'Debit an expense account and credit an asset account. This posts the ledger; using the system cash account also updates your open-shift drawer.';
    await expect(page.getByText(en, { exact: true })).toBeVisible(); result.evidence.englishGuidance = await page.getByText(en, { exact: true }).innerText();
    await page.screenshot({ path: out + '/screenshots/expense-guidance-en.png', animations: 'disabled' });
    const arSaved = page.waitForResponse(r => new URL(r.url()).pathname === '/api/preferences' && r.request().method() === 'PATCH' && r.request().postDataJSON()?.language === 'ar' && r.ok());
    await page.getByRole('button', { name: 'Switch to Arabic', exact: true }).click(); await arSaved;
    await expect(page.getByText(ar, { exact: true })).toBeVisible();
  });
  await check('BIZ-05 native system-cash expense posts balanced ledger, withdraws10 from the open100 drawer and persists after reload', async () => {
    result.evidence.cash = await expense(cashAccount.id, 'BIZ-05 native cash expense', 90);
    const movements = (await db.query("SELECT movement_type,amount FROM cash_movements WHERE shift_id=$1 AND reference_type='manual_journal'", [shift.id])).rows;
    assert.equal(movements.length, 1); assert.equal(movements[0].movement_type, 'WITHDRAWAL'); assert.equal(Number(movements[0].amount), -10);
    result.evidence.cash.cashMovements = movements.map(m => ({ type: m.movement_type, amount: Number(m.amount) }));
  });
  await check('BIZ-05 native bank-credit expense posts balanced ledger without changing the open drawer or adding cash movements', async () => {
    result.evidence.bank = await expense(bankAccount.id, 'BIZ-05 native bank expense', 90);
    assert.equal(Number((await db.query("SELECT count(*) AS n FROM cash_movements WHERE shift_id=$1 AND reference_type='manual_journal'", [shift.id])).rows[0].n), 1);
    await page.screenshot({ path: out + '/screenshots/expense-guidance-posted.png', animations: 'disabled' });
  });
  await check('BIZ-05 tested native expense journeys emit no uncaught JavaScript errors', async () => assert.deepEqual(result.jsErrors, []));
} catch (error) {
  if (!result.checks.some(c => c.status === 'fail')) result.checks.push({ name: 'expense fixture setup', status: 'fail', error: error.message.slice(0, 1800) });
  console.error(error.message); process.exitCode = 1;
} finally {
  await browser?.close(); await db?.end();
  if (fixture && fixture.exitCode === null) { const ended = once(fixture, 'exit'); fixture.stdin.write('stop\n'); await ended; result.ownedFixtureRemoved = fixture.exitCode === 0; }
  result.finishedAt = new Date().toISOString(); result.summary = { passed: result.checks.filter(c => c.status === 'pass').length, failed: result.checks.filter(c => c.status === 'fail').length, ownedFixtureRemoved: result.ownedFixtureRemoved };
  await writeFile(out + '/expense-guidance.json', JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify(result.summary));
  if (result.summary.failed || !result.ownedFixtureRemoved) process.exitCode = 1;
}
