import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin,jsonError } from '@/lib/server/http';
import { courierMoney } from '@/lib/domain/online';
export async function POST(request:Request){try{const actor=await requireActor();assertSameOrigin(request);return NextResponse.json(await courierMoney(await readJsonObject(request),actor));}catch(error){return jsonError(error);}}
