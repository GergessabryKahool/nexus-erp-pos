import { NextResponse } from 'next/server';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

/** Checked before reading or parsing an import body. The quota is shared across instances. */
export async function importQuotaResponse(actorId: string, kind: 'products'|'sales'|'online'): Promise<NextResponse | null> {
  const quota=await consumeRequestQuota(`import.${kind}`,actorId,10,15*60_000);
  return quota.allowed?null:NextResponse.json({error:'Too many imports. Try again later.'},{status:429,headers:{'Retry-After':'900','Cache-Control':'no-store'}});
}
