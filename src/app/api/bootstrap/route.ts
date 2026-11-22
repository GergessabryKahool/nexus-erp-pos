import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { getBootstrapData } from '@/lib/server/bootstrap-service';
import { jsonError } from '@/lib/server/http';

export async function GET(request: Request) {
  try {
    const actor=await requireActor();
    return NextResponse.json(await getBootstrapData(actor,new URL(request.url).searchParams));
  }catch(error){return jsonError(error);}
}
