import { NextResponse } from 'next/server';
import { applyTurboWebhookPayload } from '@/lib/server/turbo';
import { jsonError, readJsonObject } from '@/lib/server/http';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { webhookAuthenticated } from '@/lib/security/webhook-secret';

export async function receiveCarrierWebhook(request: Request) {
  const secret=process.env.TURBO_WEBHOOK_SECRET;
  if(!secret||secret.length<32)return NextResponse.json({error:'Carrier callback is unavailable.'},{status:503});
  if(!webhookAuthenticated(request.headers,secret))return NextResponse.json({error:'Authentication required.'},{status:401});
  try {
    const quota=await consumeRequestQuota('turbo.webhook','authenticated-carrier',120,60_000);
    if(!quota.allowed)return NextResponse.json({error:'Too many requests.'},{status:429,headers:{'Retry-After':'60'}});
    await applyTurboWebhookPayload(await readJsonObject(request,16_384));
    return NextResponse.json({accepted:true});
  }catch(error){return jsonError(error);}
}
