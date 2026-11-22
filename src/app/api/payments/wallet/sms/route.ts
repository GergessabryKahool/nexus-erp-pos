import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { recordIncomingSmsAlert, walletVerifyPermissions } from '@/lib/domain/wallet-payments';
import { parseIncomingWalletSms } from '@/lib/domain/wallet-validation';

export async function POST(request: Request) {
  try {
    const actor = await requireAnyPermission(...walletVerifyPermissions);
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('wallet.manual-sms', actor.id, 30, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many SMS verification requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    const sms = parseIncomingWalletSms(await readJsonObject(request));
    return NextResponse.json({ ok: true, ...await recordIncomingSmsAlert(sms, actor) });
  } catch (error) { return jsonError(error); }
}
