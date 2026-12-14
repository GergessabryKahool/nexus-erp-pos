import { NextResponse } from 'next/server';
import { readUnsubscribeToken } from '@/lib/security/unsubscribe';
import { enforceApplicationLicense } from '@/lib/security/license';
import { jsonError } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';

export async function GET(request:Request){try{const token=new URL(request.url).searchParams.get('token')||'';if(!readUnsubscribeToken(token))return new NextResponse('Invalid link.',{status:400,headers:{'Cache-Control':'no-store'}});await enforceApplicationLicense();return new NextResponse('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>إلغاء الاشتراك</title><body><h1>إلغاء الرسائل التسويقية</h1><form method="post"><button>تأكيد إلغاء الاشتراك</button></form></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'}});}catch(error){return jsonError(error);}}
export async function POST(request:Request){try{const ip=trustedClientAddress(request.headers.get('x-forwarded-for'),process.env.TRUSTED_PROXY_HOPS);const quota=await consumeRequestQuota('marketing.unsubscribe',ip||'public-unresolved',ip?30:90,60_000);if(!quota.allowed)return NextResponse.json({error:'Too many requests.'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':'60'}});const id=readUnsubscribeToken(new URL(request.url).searchParams.get('token')||'');if(!id)return NextResponse.json({error:'Invalid link.'},{status:400,headers:{'Cache-Control':'no-store'}});await enforceApplicationLicense();await query('UPDATE customers SET marketing_opt_in=false WHERE id=$1',[id]);return new NextResponse('تم إلغاء الاشتراك. Unsubscribed.',{headers:{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store'}});}catch(error){return jsonError(error);}}
