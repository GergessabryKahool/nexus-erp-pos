import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/server/auth';
import { jsonError, requiredUuid } from '@/lib/server/http';
import { query } from '@/lib/server/db';
export async function GET(request:Request){try{await requirePermission('restaurant.orders');const productId=requiredUuid(new URL(request.url).searchParams.get('productId'),'Product');return NextResponse.json({modifiers:(await query('SELECT id,name,price_delta AS "priceDelta" FROM restaurant_modifiers WHERE product_id=$1 AND active ORDER BY name',[productId])).rows});}catch(error){return jsonError(error);}}
