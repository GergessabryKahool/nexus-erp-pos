import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin,jsonError,readJsonObject } from '@/lib/server/http';
import { createPortalOrder,portalData } from '@/lib/domain/sales-portal';
export async function GET(request:Request){try{return NextResponse.json(await portalData(await requireActor(),new URL(request.url).searchParams));}catch(error){return jsonError(error);}}
export async function POST(request:Request){try{const actor=await requireActor();assertSameOrigin(request);return NextResponse.json(await createPortalOrder(actor,await readJsonObject(request)),{status:201});}catch(error){return jsonError(error);}}
