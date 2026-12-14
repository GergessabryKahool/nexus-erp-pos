import assert from 'node:assert/strict';
import test from 'node:test';
import { registerWithEmailPassword } from '../src/lib/server/oauth-auth';
import { AuthorizationError } from '../src/lib/server/auth';
import { resendSender } from '../src/lib/server/campaigns';

test('public registration fails closed in production unless ENABLE_PUBLIC_REGISTRATION=true', async () => {
  const env = process.env as Record<string, string | undefined>;
  const prevNodeEnv = env.NODE_ENV;
  const prevFlag = env.ENABLE_PUBLIC_REGISTRATION;
  try {
    env.NODE_ENV = 'production';
    delete env.ENABLE_PUBLIC_REGISTRATION;
    await assert.rejects(
      registerWithEmailPassword({
        name: 'Blocked User',
        email: 'blocked@example.test',
        password: 'Valid-Password-123!',
      }),
      AuthorizationError,
    );

    env.ENABLE_PUBLIC_REGISTRATION = 'false';
    await assert.rejects(
      registerWithEmailPassword({
        name: 'Disabled User',
        email: 'disabled@example.test',
        password: 'Valid-Password-123!',
      }),
      AuthorizationError,
    );
  } finally {
    if (prevNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = prevNodeEnv;
    if (prevFlag === undefined) delete env.ENABLE_PUBLIC_REGISTRATION;
    else env.ENABLE_PUBLIC_REGISTRATION = prevFlag;
  }
});

test('resendSender disables HTTP redirects and cancels unread error response bodies', async () => {
  const oldFetch = global.fetch;
  const oldKey = process.env.RESEND_API_KEY;
  let capturedRedirect: RequestInit['redirect'] | undefined;
  let cancelled = false;
  process.env.RESEND_API_KEY = 're_test_key';
  global.fetch = (async (_input, init) => {
    capturedRedirect = init?.redirect;
    return {
      ok: false,
      status: 502,
      body: {
        cancel: async () => {
          cancelled = true;
        },
      },
    } as unknown as Response;
  }) as typeof fetch;

  try {
    await assert.rejects(resendSender({ from: 'noreply@example.test' }, 'key-1'), /502/);
    assert.equal(capturedRedirect, 'error');
    assert.equal(cancelled, true);
  } finally {
    global.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = oldKey;
  }
});
