import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { requirePermission, assertActorBranch } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('customers.manage');
    const params = new URL(request.url).searchParams;
    const status = params.get('status') || 'PENDING';
    if (!['PENDING', 'APPROVED', 'REJECTED', 'ALL'].includes(status)) throw new Error('VALIDATION:حالة التقييم غير صحيحة.');
    const branchId = params.get('branchId');
    if (branchId) assertActorBranch(actor, requiredUuid(branchId, 'الفرع'));
    const rows = await query(
      `SELECT r.id,r.rating,r.comment,r.status,r.created_at,r.reviewed_at,s.sale_number,
              c.name AS customer_name,b.name AS branch_name
       FROM customer_reviews r JOIN sales s ON s.id=r.sale_id JOIN customers c ON c.id=r.customer_id
       JOIN branches b ON b.id=r.branch_id
       WHERE ($1='ALL' OR r.status=$1) AND ($2::uuid IS NULL OR r.branch_id=$2)
       ORDER BY r.created_at DESC LIMIT 200`,
      [status, branchId || actor.branchId]
    );
    return NextResponse.json({ rows: rows.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission('customers.manage');
    assertSameOrigin(request);
    const body = await readJsonObject(request) as Record<string, unknown>;
    const id = requiredUuid(body.id, 'التقييم');
    if (!['APPROVED', 'REJECTED'].includes(String(body.status))) throw new Error('VALIDATION:اختر قبول التقييم أو رفضه.');
    const result = await transaction(async client => {
      const review = (await client.query('SELECT id,branch_id,status FROM customer_reviews WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!review) throw new Error('VALIDATION:التقييم غير موجود.');
      assertActorBranch(actor, review.branch_id);
      if (review.status !== 'PENDING') throw new Error('VALIDATION:تمت مراجعة هذا التقييم بالفعل.');
      await client.query('UPDATE customer_reviews SET status=$2,reviewed_at=now(),reviewed_by=$3 WHERE id=$1', [id, body.status, actor.id]);
      await client.query(
        'INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,$2,$3,$4,$5)',
        [actor.id, `CUSTOMER_REVIEW_${body.status}`, 'customer_review', id, JSON.stringify({ status: body.status })]
      );
      return { id, status: body.status };
    });
    return NextResponse.json(result);
  } catch (error) { return jsonError(error); }
}
