// Provider-only sandbox; forwards the generated OTP to an authenticated loopback receiver.
// The receiver holds it in memory and never persists the code, email body or credentials.
const database = new URL(process.env.DATABASE_URL || 'postgres://invalid/invalid').pathname.slice(1);
if (process.env.TEST_AUTH_BROWSER_TRANSPORT !== '1' || !/^nexus_browser_\d{13}_[a-f0-9]{12}$/.test(database)) throw new Error('Auth transport requires an owned browser fixture.');
const receiver = new URL(process.env.TEST_AUTH_BROWSER_RECEIVER || 'http://invalid/');
if (receiver.protocol !== 'http:' || receiver.hostname !== '127.0.0.1' || !/^[a-f0-9]{64}$/.test(process.env.TEST_AUTH_BROWSER_RECEIVER_TOKEN || '')) throw new Error('Invalid auth browser receiver.');
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url, url = new URL(raw);
  if (raw === 'https://api.resend.com/emails') {
    const body = JSON.parse(init?.body || '{}');
    if (init?.method !== 'POST' || !Array.isArray(body.to) || body.to.some(email => email !== 'browser-auth@example.test')) throw new Error('Unexpected synthetic recovery recipient.');
    const code = String(body.text || '').match(/\b\d{6}\b/)?.[0];
    if (!code) throw new Error('Synthetic recovery email had no generated code.');
    const received = await original(receiver, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TEST_AUTH_BROWSER_RECEIVER_TOKEN}` }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(5000) });
    if (!received.ok) throw new Error('Private recovery receiver unavailable.');
    return Response.json({ id: 'synthetic-browser-recovery-delivery' });
  }
  if (['localhost','127.0.0.1','[::1]'].includes(url.hostname)) return original(input, init);
  throw new Error('Auth browser fixture blocks external fetches.');
};
