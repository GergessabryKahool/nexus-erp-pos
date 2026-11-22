import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/server/auth';
import { assertSameOrigin,jsonError,requiredUuid } from '@/lib/server/http';
import { settleRestaurantOrder } from '@/lib/domain/restaurant';
export async function POST(request:Request,context:{params:Promise<{id:string}>}){try{const actor=await requirePermission('sales.create');await requirePermission('restaurant.orders');assertSameOrigin(request);const{id}=await context.params;return NextResponse.json(await settleRestaurantOrder(requiredUuid(id,'Order'),await readJsonObject(request),actor),{status:201});}catch(error){return jsonError(error);}}
