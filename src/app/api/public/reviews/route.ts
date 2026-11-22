import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/server/http';
import { enforceApplicationLicense } from '@/lib/security/license';
import { query } from '@/lib/server/db';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const params=new URL(request.url).searchParams;
    for(const key of params.keys())if(key!=='branchId'||params.getAll(key).length!==1)throw new Error('VALIDATION:Invalid reviews query.');
    const branchId = optionalUuid(params.get('branchId'),'Branch');
    await enforceApplicationLicense();
    const result = await query(
      `SELECT r.rating,r.comment,r.created_at,b.name AS branch_name
       FROM customer_reviews r JOIN branches b ON b.id=r.branch_id
       WHERE r.status='APPROVED' AND b.active AND ($1::uuid IS NULL OR r.branch_id=$1)
       ORDER BY r.created_at DESC LIMIT 100`,
      [branchId]
    );
    return NextResponse.json({ reviews: result.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
