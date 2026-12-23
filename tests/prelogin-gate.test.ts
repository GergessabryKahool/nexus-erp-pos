import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPreLoginAccess } from '../src/lib/client/prelogin-gate';

const localIdent = () => ({
  fingerprint: 'DEV-1111-2222-3333-4444',
  browser: 'Google Chrome',
  os: 'Windows',
  deviceName: 'Google Chrome (Windows)',
});

test('pre-login gate blocks on required inactive server license before device check', async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    calls.push(String(input));
    return Response.json({
      enforcement: 'required',
      status: 'not_activated',
      fingerprint: 'a'.repeat(64),
      publicKeyConfigured: true,
      instanceSecretConfigured: true,
      expiresAt: null,
    });
  };

  const result = await checkPreLoginAccess(fetcher, localIdent);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.blockedBy, 'license');
    assert.equal(result.device, null);
  }
  assert.deepEqual(calls, ['/api/license']);
});

test('pre-login gate blocks unapproved device and preserves local device name fallback', async () => {
  let deviceBody = '';
  let deviceCredentials: RequestCredentials | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === '/api/license') {
      return Response.json({
        enforcement: 'required',
        status: 'active',
        fingerprint: null,
        publicKeyConfigured: true,
        instanceSecretConfigured: true,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });
    }
    deviceBody = String(init?.body || '');
    deviceCredentials = init?.credentials;
    return Response.json({
      authorized: false,
      status: 'pending',
      enforcement: 'required',
      device: {
        deviceFingerprint: 'DEV-1111-2222-3333-4444',
        deviceName: '',
        expiresAt: null,
      },
    });
  };

  const result = await checkPreLoginAccess(fetcher, localIdent);
  assert.equal(deviceCredentials, 'include');
  assert.equal(JSON.parse(deviceBody).deviceName, 'Google Chrome (Windows)');
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.blockedBy, 'device');
    assert.equal(result.device?.device.deviceName, 'Google Chrome (Windows)');
  }
});

test('pre-login gate fails closed when device status check returns an error or network failure', async () => {
  const errorFetcher: typeof fetch = async (input) => {
    if (String(input) === '/api/license') {
      return Response.json({
        enforcement: 'off',
        status: 'not_activated',
        fingerprint: 'a'.repeat(64),
        publicKeyConfigured: true,
        instanceSecretConfigured: true,
        expiresAt: null,
      });
    }
    return Response.json({ error: 'تكرار طلبات الفحص سريع جدًا.' }, { status: 429 });
  };

  const failed = await checkPreLoginAccess(errorFetcher, localIdent);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.match(failed.error, /سريع/);

  const networkFetcher: typeof fetch = async (input) => {
    if (String(input) === '/api/license') {
      return Response.json({
        enforcement: 'off',
        status: 'not_activated',
        fingerprint: 'a'.repeat(64),
        publicKeyConfigured: true,
        instanceSecretConfigured: true,
        expiresAt: null,
      });
    }
    throw new Error('Network down');
  };

  const errored = await checkPreLoginAccess(networkFetcher, localIdent);
  assert.equal(errored.ok, false);
  if (!errored.ok) assert.equal(errored.error, 'Network down');
});

test('pre-login gate allows login only when both license and device pass', async () => {
  const fetcher: typeof fetch = async (input) => {
    if (String(input) === '/api/license') {
      return Response.json({
        enforcement: 'required',
        status: 'active',
        fingerprint: null,
        publicKeyConfigured: true,
        instanceSecretConfigured: true,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });
    }
    return Response.json({
      authorized: true,
      status: 'active',
      enforcement: 'required',
      device: {
        deviceFingerprint: 'DEV-1111-2222-3333-4444',
        deviceName: '',
        expiresAt: null,
      },
    });
  };

  const result = await checkPreLoginAccess(fetcher, localIdent);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.blockedBy, null);
    assert.equal(result.device?.authorized, true);
  }
});
