import { cp, copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const execFile = promisify(execFileCallback);
const root = process.cwd();
const outputDirectory = resolve(root, process.env.RELEASE_DIRECTORY || 'release-packages');
const sourcePackage = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const stamp = new Date().toISOString().replaceAll(/[-:]/g, '').replaceAll('.', '').replace('T', '-').replace('Z', 'Z');
const temporaryRoot = resolve(tmpdir());
const releaseName = process.env.RELEASE_NAME || `nexus-pos-production-${sourcePackage.version}-${stamp}`;
if (!/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(releaseName)) throw new Error('Use a plain release filename without a path.');
const archive = join(outputDirectory, `${releaseName}.zip`);
const stage = await mkdtemp(join(temporaryRoot, 'nexus-erp-pos-release-'));

try {
  await mkdir(outputDirectory, { recursive: true });
  try { await stat(archive); throw new Error('A release with this name already exists; choose another RELEASE_NAME.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const productionPackage = {
    ...sourcePackage,
    scripts: {
      dev: 'node scripts/dev.mjs',
      build: 'next build',
      start: 'next start',
      'db:migrate': 'node scripts/migrate.mjs',
      'db:bootstrap': 'node --import tsx scripts/bootstrap-production.mjs',
      'db:preflight': 'node scripts/preflight-production.mjs',
      'db:smoke': 'node scripts/smoke-production.mjs',
      'db:backup': 'node scripts/backup-local.mjs',
      'security:history': 'node --import tsx scripts/reconcile-security-history.ts',
      'shipping:sync': 'node --import tsx scripts/carrier-sync.ts',
      'db:migrate:production': 'node scripts/migrate.mjs',
      'db:bootstrap:production': 'node --import tsx scripts/bootstrap-production.mjs',
      'preflight:production': 'node scripts/preflight-production.mjs',
      'smoke:production': 'node scripts/smoke-production.mjs',
      'shipping:sync:production': 'node --import tsx scripts/carrier-sync.ts',
      'license:keygen': 'node scripts/license-keygen.mjs',
      'license:issue': 'node scripts/issue-license.mjs',
      'license:instance-secret': 'node scripts/license-instance-secret.mjs',
      'package:production': 'node scripts/package-production.mjs'
    }
  };
  await writeFile(join(stage, 'package.json'), `${JSON.stringify(productionPackage, null, 2)}\n`, 'utf8');

  for (const file of ['package-lock.json', 'next.config.mjs', 'next-env.d.ts', '.gitignore', '.env.example', '.env.production.example', '.env.migrations.example', '.env.database.example', 'DEPLOYMENT-READY.ar.md', 'LICENSE-ACTIVATION.ar.md', 'DEVICE-OPERATIONS.md', 'CONTINUATION-STATUS.ar.md', 'START-HERE.ar.md', 'SECURITY-AUDIT.ar.md', 'SECURITY-HISTORY.ar.md', 'SECURITY.md', 'ARCHITECTURE.md', 'SALES-SHIPPING.md', 'PAGE-REVIEW.md', 'README.md', 'docker-compose.yml']) {
    await copyFile(join(root, file), join(stage, file));
  }
  const tsconfig = JSON.parse(await readFile(join(root, 'tsconfig.json'), 'utf8'));
  tsconfig.include = ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'];
  await writeFile(join(stage, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2) + '\n');
  for (const directory of ['src', 'db/migrations']) await cp(join(root, directory), join(stage, directory), { recursive: true });
  try { await cp(join(root, 'db/docker-init'), join(stage, 'db/docker-init'), { recursive: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const productionScripts = ['dev.mjs', 'migrate.mjs', 'bootstrap-production.mjs', 'preflight-production.mjs', 'production-validation.mjs', 'smoke-production.mjs', 'backup-local.mjs', 'reconcile-security-history.ts', 'carrier-sync.ts', 'license-keygen.mjs', 'issue-license.mjs', 'license-instance-secret.mjs', 'package-production.mjs'];
  await mkdir(join(stage, 'scripts'), { recursive: true });
  for (const file of productionScripts) await copyFile(join(root, 'scripts', file), join(stage, 'scripts', file));
  try { await cp(join(root, 'public'), join(stage, 'public'), { recursive: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(join(stage, 'docs/audit'), { recursive: true });
  for (const file of ['validation-summary.json', 'comprehensive-review-20261022.ar.md', 'ui-motion-performance-20261022.md', 'runtime-review-20261022.json', 'performance-comparison-20261022.json', 'backup-restore-review-20261022.json', 'design-reference-20261021.ar.md', 'continuation-20261021.ar.md']) {
    try { await copyFile(join(root, 'docs/audit', file), join(stage, 'docs/audit', file)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  // A UI/UX release must ship its current review evidence, not silently omit it.
  for (const file of ['uiux-review-20261022.ar.md', 'uiux-summary-20261022.json', 'uiux-business-20261022.md', 'uiux-admin-20261022.md', 'uiux-public-20261022.md', 'uiux-menu-coverage-20261022.json', 'uiux-menu-coverage-20261022.md', 'uiux-runtime-20261022.json', 'uiux-browser-20261022.json', 'uiux-source-changes-20261022.json', 'uiux-public-source-check-20261022.json']) {
    await copyFile(join(root, 'docs/audit', file), join(stage, 'docs/audit', file));
  }
  for (const file of ['uiux-continuation-20261024.ar.md', 'uiux-continuation-browser-20261024.json', 'uiux-continuation-source-20261024.json']) {
    await copyFile(join(root, 'docs/audit', file), join(stage, 'docs/audit', file));
  }
  await copyFile(join(root, 'AUDIT_REPORT.md'), join(stage, 'AUDIT_REPORT.md'));
  await copyFile(join(root, 'PHASE_STATUS.ar.md'), join(stage, 'PHASE_STATUS.ar.md'));
  // Ship the guides linked by the entry-point documents, including the retained
  // historical R2 delivery proof linked from the phase-status record.
  for (const file of ['BRANCH-REVIEW.ar.md', 'ONLINE-GUIDE.ar.md', 'QA-REPORT.md', 'CHANGELOG.md', 'REVIEW-REPORT.ar.md']) {
    await copyFile(join(root, file), join(stage, file));
  }
  await copyFile(join(root, 'docs/audit/continuation-20261020.ar.md'), join(stage, 'docs/audit/continuation-20261020.ar.md'));
  await mkdir(join(stage, 'docs/audit/full-20261024'), { recursive: true });
  for (const file of ['CHECKLIST.md', 'inventory.json', 'permissions.md', 'api-permissions.md', 'api-permissions.json', 'permission-metadata.json', 'role-resource-action-matrix.json', 'business-entities.json', 'workflows.md', 'resource-crud-coverage.json', 'report-api-results.json', 'assistant-report-validation.json', 'browser-playwright-results.json', 'browser-playwright-journeys.json', 'final-verification-summary.json', 'source-changes.json', 'test-results-final.json', 'frontend-contracts.md', 'frontend-contracts.json', 'npm-audit-final.json']) {
    await copyFile(join(root, 'docs/audit/full-20261024', file), join(stage, 'docs/audit/full-20261024', file));
  }
  // Include the exact, credential-free results linked by the delivered report.
  for (const file of ['unit-final.log', 'return-drafts-final.json', 'resources-final.json', 'integration-full-final.json', 'integration-license-final.json', 'integration-commerce-final.json', 'integration-api-regressions-final.json', 'integration-operations-final.json', 'integration-inventory-final.json', 'integration-support-final.json', 'integration-security-final.json', 'security-history-final.json', 'backup-restore-final.json', 'production-bootstrap-final.log', 'build-final.log', 'production-preflight.log']) {
    await copyFile(join(root, 'docs/audit/full-20261024', file), join(stage, 'docs/audit/full-20261024', file));
  }
  await mkdir(join(stage, 'docs/audit/local-20261025'), { recursive: true });
  for (const file of ['LOCAL_VERIFICATION.ar.md', 'summary.json', 'preflight-regressions-before.json', 'preflight-regressions-after.json', 'production-validation.log', 'browser-playwright-journeys.json', 'source-integrity.json', 'local-health.json', 'production-preflight-current.log']) {
    await copyFile(join(root, 'docs/audit/local-20261025', file), join(stage, 'docs/audit/local-20261025', file));
  }
  await mkdir(join(stage, 'docs/audit/business-20261025'), { recursive: true });
  for (const file of ['BUSINESS_VERIFICATION.ar.md', 'summary.json', 'source-changes.json', 'legacy-password-before.json', 'api-regressions-after.json', 'integration-full-after.json', 'online-optin-edit-before.json', 'online-optin-edit-after.json', 'public-order-tracking-browser.json', 'browser-business-after.json', 'browser-legacy-password.json', 'unit.log', 'build.log', 'online-optin-edit.md', 'final-health-and-cleanup.json']) {
    await copyFile(join(root, 'docs/audit/business-20261025', file), join(stage, 'docs/audit/business-20261025', file));
  }
  await copyFile(join(root, 'docs/audit/business-20261025/DELIVERY_VERIFICATION.json'), join(stage, 'docs/audit/business-20261025/DELIVERY_VERIFICATION.json'));
  // This directory contains only disclosed synthetic audit results and paper
  // samples. Runtime fixtures, environment files and regression runners live
  // outside it. The existing secret scan and archive path inspection still
  // apply to every copied byte.
  await cp(join(root, 'docs/audit/phase-closure-20261025'), join(stage, 'docs/audit/phase-closure-20261025'), {
    recursive: true,
    filter: source => !/^(?:local-(?:server|preview|final)[.-]|DELIVERY_VERIFICATION\.|package\.log$|release-clean-build.*\.log$|release-links-preview\.json$)/.test(basename(source))
  });

  const walk = async directory => {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.map(entry => entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]));
    return nested.flat();
  };
  const localSecrets = [];
  try {
    const localEnvironment = await readFile(join(root, '.env.local'), 'utf8');
    for (const line of localEnvironment.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|DATABASE_URL)[A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      const value = match?.[2]?.replace(/^(['"])(.*)\1$/, '$2');
      if (value && value.length >= 8) localSecrets.push(value);
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const manifestFiles = [];
  for (const file of (await walk(stage)).sort()) {
    const bytes = await readFile(file);
    if (localSecrets.some(secret => bytes.includes(Buffer.from(secret)))) throw new Error(`Local credentials found in release file: ${relative(stage, file)}.`);
    manifestFiles.push({ path: relative(stage, file).replaceAll('\\', '/'), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  await writeFile(join(stage, 'RELEASE-MANIFEST.json'), JSON.stringify({ product: 'Nexus ERP POS', version: sourcePackage.version, createdAt: new Date().toISOString(), containsBusinessData: false, requiresNodeAndPostgreSQL: true, files: manifestFiles }, null, 2) + '\n');

  const tarCommand = process.platform === 'win32' ? 'tar.exe' : 'tar';
  await execFile(tarCommand, ['-a', '-c', '-f', archive, '-C', stage, '.'], { windowsHide: true, timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
  const listing = (await execFile(tarCommand, ['-tf', archive], { windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024 })).stdout;
  const files = listing.split(/\r?\n/).filter(Boolean).map(file => file.replace(/^\.\//, ''));
  const forbidden = [
    file => /^\.env(?:\.|$)/.test(basename(file)) && !['.env.example', '.env.production.example', '.env.migrations.example', '.env.database.example'].includes(basename(file)),
    file => file.startsWith('.local-test-accounts/') || file.startsWith('.local-backups/'),
    file => file.split('/').includes('node_modules') || file.split('/').includes('review-results') || file.split('/').some(part => part === '.next' || part.startsWith('.next-')),
    file => /\.(?:zip|dump|pem|key|p12|pfx)$/i.test(file) || file.endsWith('seed.mjs') || file.endsWith('reset-phone-shop.ts')
  ];
  const found = files.filter(file => forbidden.some(isForbidden => isForbidden(file)));
  if (found.length) throw new Error(`Release archive contains excluded material: ${found.join(', ')}.`);
  const latestMigration = (await readdir(join(root, 'db/migrations'))).filter(file => /^\d+_.+\.sql$/.test(file)).sort().at(-1);
  if (!files.some(file => file.endsWith('package-lock.json')) || !latestMigration || !files.some(file => file.endsWith(`db/migrations/${latestMigration}`))) {
    throw new Error('Release archive is missing its locked dependencies or latest database migration.');
  }
  console.log(`Production release package created and inspected: ${archive}`);
  console.log('The archive excludes local secrets, demo seed/reset scripts, test accounts, backups, build caches, dependency folders and old ZIP packages.');
} finally {
  if (dirname(resolve(stage)) !== temporaryRoot || !basename(stage).startsWith('nexus-erp-pos-release-')) throw new Error('Unsafe staging cleanup target.');
  await rm(stage, { recursive: true, force: true });
}
