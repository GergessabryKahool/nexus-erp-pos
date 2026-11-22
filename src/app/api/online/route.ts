import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { onlineData, saveOnlineOrder } from '@/lib/domain/online';
import { flushCustomerMessages } from '@/lib/server/customer-messages';

export async function GET(request: Request) {
  try { return NextResponse.json(await onlineData(await requireActor(),new URL(request.url).searchParams)); }
  catch(error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try { const actor=await requireActor();assertSameOrigin(request);const result=await saveOnlineOrder(await readJsonObject(request),actor);await flushCustomerMessages(20);return NextResponse.json(result,{status:201}); }
  catch(error) { return jsonError(error); }
}
