import { NextResponse } from 'next/server';
import { requireActor,assertWarehouseAccess } from '@/lib/server/auth';
import { salesPortalAccess } from '@/lib/domain/sales-portal';
import { shippingQuote } from '@/lib/domain/operations-rules';
import { transaction } from '@/lib/server/db';
import { requiredUuid,jsonError } from '@/lib/server/http';
export async function GET(request:Request){try{const actor=await requireActor();salesPortalAccess(actor);const p=new URL(request.url).searchParams;const id=requiredUuid(p.get('warehouseId'),'المخزن');await assertWarehouseAccess(actor,id);return NextResponse.json(await transaction(async client=>{const w=(await client.query('SELECT branch_id FROM warehouses WHERE id=$1',[id])).rows[0];const rate=await shippingQuote(client,w.branch_id,p.get('governmentId'),p.get('areaId'));return {amount:rate?Number(rate.amount):null};}));}catch(error){return jsonError(error);}}
