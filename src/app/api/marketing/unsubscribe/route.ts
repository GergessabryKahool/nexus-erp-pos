import { NextResponse } from 'next/server';
import { readUnsubscribeToken } from '@/lib/security/unsubscribe';
import { enforceApplicationLicense } from '@/lib/security/license';
import { jsonError } from '@/lib/server/http';
import { query } from '@/lib/server/db';
export async function GET(request:Request){try{const token=new URL(request.url).searchParams.get('token')||'';if(!readUnsubscribeToken(token))return new NextResponse('Invalid link.',{status:400});await enforceApplicationLicense();return new NextResponse('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>إلغاء الاشتراك</title><body><h1>إلغاء الرسائل التسويقية</h1><form method="post"><button>تأكيد إلغاء الاشتراك</button></form></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});}catch(error){return jsonError(error);}}
export async function POST(request:Request){try{const id=readUnsubscribeToken(new URL(request.url).searchParams.get('token')||'');if(!id)return NextResponse.json({error:'Invalid link.'},{status:400});await enforceApplicationLicense();await query('UPDATE customers SET marketing_opt_in=false WHERE id=$1',[id]);return new NextResponse('تم إلغاء الاشتراك. Unsubscribed.',{headers:{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store'}});}catch(error){return jsonError(error);}}
