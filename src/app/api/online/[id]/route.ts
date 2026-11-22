import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requireActor, assertActorBranch } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';
import { onlineAccess, onlineOrderAction, saveOnlineOrder } from '@/lib/domain/online';
import { flushCustomerMessages } from '@/lib/server/customer-messages';
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,context:Context){
  try {const actor=await requireActor();onlineAccess(actor);const {id}=await context.params;requiredUuid(id,'الطلب');const order=(await query('SELECT branch_id FROM online_orders WHERE id=$1',[id])).rows[0];if(!order)throw new Error('VALIDATION:الطلب غير موجود.');assertActorBranch(actor,order.branch_id);return NextResponse.json({events:(await query('SELECT e.action,e.from_status,e.to_status,e.notes,e.created_at,u.display_name AS actor_name FROM online_order_events e LEFT JOIN users u ON u.id=e.created_by WHERE e.order_id=$1 ORDER BY e.created_at DESC',[id])).rows});}
  catch(error){return jsonError(error);}
}
export async function PATCH(request:Request,context:Context){
  try{const actor=await requireActor();assertSameOrigin(request);const {id}=await context.params;const result=await saveOnlineOrder(await readJsonObject(request),actor,id);await flushCustomerMessages(20);return NextResponse.json(result);}catch(error){return jsonError(error);}
}
export async function POST(request:Request,context:Context){
  try{const actor=await requireActor();assertSameOrigin(request);const {id}=await context.params;const result=await onlineOrderAction(id,await readJsonObject(request),actor);await flushCustomerMessages(20);return NextResponse.json(result);}catch(error){return jsonError(error);}
}
