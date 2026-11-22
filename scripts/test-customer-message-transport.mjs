// Provider-only sandbox. No real recipient, credential or remote service.
import { appendFile } from 'node:fs/promises';
const database = new URL(process.env.DATABASE_URL || 'postgres://invalid/invalid').pathname.slice(1);
if (process.env.TEST_CUSTOMER_MESSAGE_TRANSPORT !== '1' || !/^nexus_browser_\d{13}_[a-f0-9]{12}$/.test(database)) throw new Error('Customer transport requires an owned browser fixture.');
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url, url = new URL(raw);
  if (raw === 'https://customer-message.invalid/test') {
    const data = JSON.parse(init?.body || '{}');
    if (init?.method !== 'POST' || data.to !== '+15558674321' || data.channel !== 'sms' || !/\b\d{6}\b/.test(data.message || '')) throw new Error('Unexpected synthetic customer delivery.');
    if (process.env.CUSTOMER_TEST_TRANSPORT_LOG) await appendFile(process.env.CUSTOMER_TEST_TRANSPORT_LOG, JSON.stringify({ kind: 'synthetic-customer-otp', method: 'POST', idempotencyKey: init.headers?.['Idempotency-Key'], containsOtp: true, codeLogged: false }) + '\n');
    return Response.json({ accepted: true });
  }
  if (['localhost','127.0.0.1','[::1]'].includes(url.hostname)) return original(input, init);
  throw new Error('Customer fixture blocks external fetches.');
};
