import { NextResponse } from 'next/server';
import { requireAnyPermission } from '@/lib/server/auth';
import { jsonError } from '@/lib/server/http';
import { restaurantStages } from '@/lib/domain/restaurant';
export async function GET(){try{await requireAnyPermission('restaurant.orders','restaurant.kitchen');return NextResponse.json({stages:restaurantStages()});}catch(error){return jsonError(error);}}
