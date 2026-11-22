import { NextResponse } from 'next/server';
import { assertActorBranch, requireActor } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError, requiredUuid } from '@/lib/server/http';

export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    const requested = new URL(request.url).searchParams.get('branchId');
    const branchId = requested ? requiredUuid(requested, 'Branch') : actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const canSeeStaff = actor.permissions.some(p => ['system.admin', 'users.view', 'users.manage'].includes(p));
    const [shifts, myShift] = await Promise.all([
      query(
        `SELECT s.id, s.user_id AS "userId", u.display_name AS "cashierName",
           r.branch_id AS "branchId", b.name AS "branchName", r.name AS "registerName", s.opened_at AS "openedAt"
         FROM shifts s
         JOIN users u ON u.id = s.user_id
         JOIN cash_registers r ON r.id = s.cash_register_id
         JOIN branches b ON b.id = r.branch_id
         WHERE s.status = 'OPEN' AND ($1::uuid IS NULL OR r.branch_id = $1) AND ($2::boolean OR s.user_id = $3)
         ORDER BY s.opened_at`,
        [branchId, canSeeStaff, actor.id],
      ),
      query(
        `SELECT s.id, s.user_id AS "userId", u.display_name AS "cashierName",
           r.branch_id AS "branchId", b.name AS "branchName", r.name AS "registerName", s.opened_at AS "openedAt"
         FROM shifts s
         JOIN users u ON u.id = s.user_id
         JOIN cash_registers r ON r.id = s.cash_register_id
         JOIN branches b ON b.id = r.branch_id
         WHERE s.status = 'OPEN' AND s.user_id = $1
         ORDER BY s.opened_at DESC
         LIMIT 1`,
        [actor.id],
      ),
    ]);
    return NextResponse.json(
      { shifts: shifts.rows, myOpenShift: myShift.rows[0] ?? null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
