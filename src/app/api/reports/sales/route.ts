import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { jsonError } from '@/lib/server/http';
import { defaultReportDates } from '@/lib/report-dates';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('reports.view');
    const params = new URL(request.url).searchParams;
    const defaults = defaultReportDates();
    const from = params.get('from') || defaults.from;
    const to = params.get('to') || defaults.to;
    const branchId = optionalUuid(params.get('branchId'), 'Branch') || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    for (const date of [from, to]) if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('VALIDATION:Invalid report date.');
    if (from > to) throw new Error('VALIDATION:Start date must be before end date.');
    const report = await query(`WITH sold AS (
        SELECT (completed_at AT TIME ZONE 'Africa/Cairo')::date::text AS day,
          COUNT(*)::int AS "saleCount",
          COALESCE(SUM(total),0) AS gross_total,
          COALESCE(SUM(discount_total),0) AS "discountTotal",
          COALESCE(SUM(tax_total),0) AS "taxTotal"
        FROM sales
        WHERE status IN ('COMPLETED','RETURNED')
          AND completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR branch_id = $3)
        GROUP BY 1
      ), ret AS (
        SELECT (created_at AT TIME ZONE 'Africa/Cairo')::date::text AS day,
          COALESCE(SUM(total),0) AS returns_total
        FROM returns
        WHERE status = 'COMPLETED'
          AND created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR branch_id = $3)
        GROUP BY 1
      )
      SELECT COALESCE(sold.day, ret.day) AS day,
        COALESCE(sold."saleCount", 0)::int AS "saleCount",
        COALESCE(sold.gross_total, 0) AS "grossTotal",
        COALESCE(ret.returns_total, 0) AS "returnsTotal",
        (COALESCE(sold.gross_total, 0) - COALESCE(ret.returns_total, 0)) AS "netTotal",
        COALESCE(sold.gross_total, 0) AS total,
        COALESCE(sold."discountTotal", 0) AS "discountTotal",
        COALESCE(sold."taxTotal", 0) AS "taxTotal"
      FROM sold FULL JOIN ret ON ret.day = sold.day
      ORDER BY 1 DESC`, [from, to, branchId || null]);
    return NextResponse.json({ from, to, rows: report.rows });
  } catch (error) { return jsonError(error); }
}
