import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/server/auth';
import { assertSameOrigin,jsonError,requiredUuid } from '@/lib/server/http';
import { dispatchCampaign } from '@/lib/server/campaigns';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
export async function POST(request:Request,context:{params:Promise<{id:string}>}){try{const actor=await requirePermission('customers.manage');assertSameOrigin(request);const quota=await consumeRequestQuota('campaigns.dispatch',actor.id,10,60*60_000);if(!quota.allowed)return NextResponse.json({error:'تم تجاوز الحد الأقصى لإرسال الحملات البريدية. يرجى الانتظار.'},{status:429,headers:{'Retry-After':'3600'}});const{id}=await context.params;if(!process.env.RESEND_API_KEY||!process.env.APP_BASE_URL||!process.env.PASSWORD_RESET_FROM)return NextResponse.json({error:'إرسال البريد يحتاج إعداد Resend وعنوان الموقع والمرسل.'},{status:503});return NextResponse.json(await dispatchCampaign(requiredUuid(id,'Campaign'),actor));}catch(error){return jsonError(error);}}
