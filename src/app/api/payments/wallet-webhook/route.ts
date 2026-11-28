import { NextResponse } from 'next/server';
import { jsonError, parseJsonObjectText, readJsonBodyText } from '@/lib/server/http';
import { recordIncomingSmsAlert } from '@/lib/domain/wallet-payments';
import { parseIncomingWalletSms } from '@/lib/domain/wallet-validation';
import { authorizeWalletWebhook, hasConfiguredWalletWebhookSecret } from '@/lib/security/wallet-webhook';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';

export async function POST(request: Request) {
  try {
    if (!hasConfiguredWalletWebhookSecret(process.env.WALLET_WEBHOOK_SECRET)) {
      return NextResponse.json({ error: 'Wallet webhook is unavailable.' }, { status: 503 });
    }
    const address = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS) ?? 'global';
    const quota = await consumeRequestQuota('wallet.webhook', address, 30, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many webhook requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    const rawBody = await readJsonBodyText(request, 64 * 1024, 15_000);
    const authorization = authorizeWalletWebhook(request.headers, process.env.WALLET_WEBHOOK_SECRET, rawBody);
    if (authorization === 'unavailable') return NextResponse.json({ error: 'Wallet webhook is unavailable.' }, { status: 503 });
    if (authorization !== 'authorized') return NextResponse.json({ error: 'Unauthorized webhook call.' }, { status: 401 });
    const sms = parseIncomingWalletSms(parseJsonObjectText(rawBody), true);
    return NextResponse.json({ ok: true, ...await recordIncomingSmsAlert(sms) });
  } catch (error) { return jsonError(error); }
}
