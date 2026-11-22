import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin,jsonError,readJsonObject } from '@/lib/server/http';
import { operationsData,operationMutation } from '@/lib/domain/operations';
export async function GET(request:Request){try{return NextResponse.json(await operationsData(await requireActor(),new URL(request.url).searchParams));}catch(error){return jsonError(error);}}
export async function POST(request:Request){try{
 const actor=await requireActor();assertSameOrigin(request);
 const quota=await consumeRequestQuota('operations.write',actor.id,60,60_000);
 if(!quota.allowed)return NextResponse.json({error:'Too many operation requests.'},{status:429,headers:{'Retry-After':'60'}});
 const body=await readJsonObject(request,12*1024*1024);
 return NextResponse.json(await operationMutation(actor,body));
}catch(error){return jsonError(error);}}
