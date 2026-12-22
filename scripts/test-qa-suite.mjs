// Run against a clean test checkout with only a disposable local PG maintenance URL.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import assert from 'node:assert/strict';

loadEnvFile('.env.local');
const url = new URL(process.env.DATABASE_URL);
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname) && url.pathname === '/postgres',
  'Use a local disposable PostgreSQL cluster with the postgres maintenance database');
const integration = (...flags) => flags.map(flag => ['scripts/test-integration.mjs', ...(flag ? ['--'+flag+'-only'] : [])]);
const browser = (...names) => names.map(name => ['scripts/test-browser-'+name+'.mjs']);
const suites = {
  api: [
    ...integration(''), ['scripts/test-report-audit.mjs'], ['scripts/test-audit-security.mjs'],
    ...integration('operations','inventory','shifts','transfers','checkout','return-drafts','customer','products-account',
      'commerce','resources','support','license','online-optin-edit','report-summaries','api-regressions','reset-fixture'),
    ['--test','scripts/test-production-validation.mjs'], ['scripts/test-production-bootstrap.mjs','--preflight-audit'],
    ['scripts/test-production-bootstrap.mjs'], ['scripts/test-backup-restore.mjs']
  ],
  grants: integration('permission-bindings','device-api-boundaries','resource-permission-bindings',
    'operations-permission-bindings','posting-permission-bindings','resource-scope-bindings','google-auth-bindings','turbo-permission-bindings'),
  ui: [['--import','tsx','scripts/full-audit-inventory.ts'],...browser('audit','business','catalog-inventory','customer-positive',
    'restaurant','sales-portal','operations','resource-forms','support-settings','wallet-backup','legacy-password')],
  controls: browser('auth-controls','assistant-controls','backend-devices','license-controls','turbo-controls',
    'expense-guidance','posting-actions','posting-role-bridge','missing-api-bindings','navigation','online-permissions'),
  qa: integration('qa-integrity','qa-reconciliation','qa-lifecycle','qa-concurrency','qa-scale')
};
const selected = process.argv.slice(2);
await mkdir('review-results', {recursive:true});
for (const group of selected.length ? selected : Object.keys(suites)) {
  assert.ok(Object.hasOwn(suites, group), 'Unknown QA group');
  const results = [];
  for (const args of suites[group]) {
    const start = Date.now();
    console.log('Starting', ...args);
    const code = await new Promise((resolve,reject) => {
      const child = spawn(process.execPath,args,{stdio:'inherit',windowsHide:true});
      child.once('error',reject);
      child.once('exit',value => resolve(value ?? 1));
    });
    results.push({args, status:code === 0 ? 'PASSED' : 'FAILED',ms:Date.now()-start});
    console.log(results.at(-1).status,...args);
    await writeFile('review-results/suite-'+group+'.json', JSON.stringify(results,null,2)+'\n');
    if (code) process.exitCode = 1;
  }
}
