import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertActorBranch, assertWarehouseAccess, requirePermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredString, requiredUuid } from '@/lib/server/http';
import { completeSale } from '@/lib/domain/sales';
import { parseSaleRequest } from '@/lib/domain/sale-request';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';
import { ValidationError } from '@/lib/server/errors';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('sales.view');
    const todayOnly = new URL(request.url).searchParams.get('today') === '1';
    const sales = await query(`SELECT s.id, s.sale_number AS "saleNumber", s.total, s.status, s.completed_at AS "completedAt", b.name AS "branchName", c.name AS "customerName"
      FROM sales s JOIN branches b ON b.id = s.branch_id LEFT JOIN customers c ON c.id = s.customer_id
      WHERE ($1::uuid IS NULL OR s.branch_id = $1)
        AND (NOT $2::boolean OR (s.completed_at AT TIME ZONE 'Africa/Cairo' >= date_trunc('day', now() AT TIME ZONE 'Africa/Cairo')
          AND s.completed_at AT TIME ZONE 'Africa/Cairo' < date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') + interval '1 day'))
      ORDER BY s.created_at DESC LIMIT 200`, [actor.branchId, todayOnly]);
    return NextResponse.json({ sales: sales.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission('sales.create');
    assertSameOrigin(request);
    const quota = await consumeRequestQuota('sales.create', actor.id, 120, 60_000);
    if (!quota.allowed) return NextResponse.json({ error: 'Too many sales requests.' }, { status: 429, headers: { 'Retry-After': '60' } });
    const input = parseSaleRequest(await readJsonObject(request));
    if (input.payments.some(payment => payment.method === 'WALLET')) {
      throw new ValidationError('Wallet sales must be submitted through /api/checkout with transfer details.');
    }
    assertActorBranch(actor, input.branchId);
    await assertWarehouseAccess(actor, input.warehouseId);
    if (input.items.some(item => (item.discount ?? 0) > 0)) await requirePermission('sales.discount');
    const result = await completeSale(input, actor.id);
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return jsonError(error); }
}
