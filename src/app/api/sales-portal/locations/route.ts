import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { jsonError } from '@/lib/server/http';
import { salesPortalAccess } from '@/lib/domain/sales-portal';
import { turboLocations } from '@/lib/server/turbo';
export async function GET(request:Request){try{salesPortalAccess(await requireActor());const government=new URL(request.url).searchParams.get('government');return NextResponse.json({locations:await turboLocations(government===null?undefined:Number(government))});}catch(error){return jsonError(error);}}
