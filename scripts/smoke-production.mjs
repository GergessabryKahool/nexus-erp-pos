import { hasSafeHsts, parseProductionOrigin } from './production-validation.mjs';

const origin = parseProductionOrigin(process.env.APP_BASE_URL);

async function get(path) {
  return fetch(new URL(path, origin), { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15000) });
}

const health = await get('/api/health');
if (health.status !== 200) throw new Error(`Production health endpoint returned HTTP ${health.status}.`);
const healthBody = await health.json().catch(() => null);
if (healthBody?.status !== 'ok') throw new Error('Production health endpoint did not report an available database.');
console.log('PASS  Public HTTPS health endpoint and database connection.');

const page = await get('/');
if (page.status < 200 || page.status >= 300) throw new Error(`The production home page returned HTTP ${page.status}.`);
if (!hasSafeHsts(page.headers.get('strict-transport-security'))) {
  throw new Error('The production response must provide a valid Strict-Transport-Security header with max-age of at least 31536000 seconds.');
}
for (const [name, expected] of [
  ['x-content-type-options', /^nosniff$/i],
  ['x-frame-options', /^deny$/i],
  ['content-security-policy', /default-src 'self'/i]
]) {
  const value = page.headers.get(name);
  if (!value || !expected.test(value)) throw new Error(`The production response is missing the expected ${name} security header.`);
}
if (page.headers.has('x-powered-by')) throw new Error('The production response exposes an X-Powered-By header.');
console.log('PASS  Home page and production security headers over HTTPS.');
