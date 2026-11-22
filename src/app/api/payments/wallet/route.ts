import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { createPendingWalletTransfer, listWalletTransfers, manualVerifyWalletTransfer,
  walletCreatePermissions, walletReadPermissions, walletVerifyPermissions } from '@/lib/domain/wallet-payments';

export async function GET(request: Request) {
  try {
    const actor = await requireAnyPermission(...walletReadPermissions);
    return NextResponse.json(await listWalletTransfers(actor, new URL(request.url).searchParams));
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAnyPermission(...walletCreatePermissions);
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('wallet.create', actor.id, 120, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many payment requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    return NextResponse.json(await createPendingWalletTransfer(await readJsonObject(request), actor), { status: 201 });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAnyPermission(...walletVerifyPermissions);
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('wallet.verify', actor.id, 60, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many payment requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    return NextResponse.json(await manualVerifyWalletTransfer(await readJsonObject(request), actor));
  } catch (error) { return jsonError(error); }
}
