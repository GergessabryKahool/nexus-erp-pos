import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { middleware } from '../src/middleware';
import { contentSecurityPolicy, createCspNonce } from '../src/lib/security/content-security-policy';

test('production scripts require a fresh nonce and prohibit inline event handlers and eval', () => {
  const first = createCspNonce(), second = createCspNonce();
  assert.notEqual(first, second);
  const policy = contentSecurityPolicy(first);
  const scripts = policy.split('; ').find(part => part.startsWith('script-src '))!;
  assert.ok(scripts.includes(`'nonce-${first}'`) && scripts.includes("'strict-dynamic'"));
  assert.ok(!scripts.includes('unsafe-inline') && !scripts.includes('unsafe-eval'));
  assert.ok(policy.includes("script-src-attr 'none'") && policy.includes("base-uri 'none'"));
  assert.throws(() => contentSecurityPolicy("attacker'; script-src *"));
});

test('middleware overwrites forged nonce/policy and never caches document HTML', async () => {
  const request = new NextRequest('https://example.test/backend', { headers: { 'x-nonce': 'forged', 'Content-Security-Policy': 'script-src *' } });
  const response = await middleware(request);
  const nonce = response.headers.get('x-middleware-request-x-nonce');
  assert.ok(nonce && nonce !== 'forged');
  assert.equal(response.headers.get('x-middleware-request-content-security-policy'), response.headers.get('Content-Security-Policy'));
  assert.match(response.headers.get('Cache-Control')!, /private, no-store/);
});
