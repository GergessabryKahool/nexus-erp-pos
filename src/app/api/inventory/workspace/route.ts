import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { assertSameOrigin,jsonError } from '@/lib/server/http';
import { inventoryWorkspace,changeInventory } from '@/lib/domain/inventory-workspace';
export async function GET(request:Request){try{return NextResponse.json(await inventoryWorkspace(await requireActor(),new URL(request.url).searchParams));}catch(error){return jsonError(error);}}
export async function POST(request:Request){try{const actor=await requireActor();assertSameOrigin(request);return NextResponse.json(await changeInventory(await readJsonObject(request),actor),{status:201});}catch(error){return jsonError(error);}}
