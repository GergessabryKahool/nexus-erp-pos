import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';
import { defaultReportDates } from '@/lib/report-dates';

const supportedReports = new Set([
  'report-daily', 'report-branch-sales', 'report-products', 'report-margin', 'report-payment-methods',
  'report-shifts', 'shift-history', 'shift-history2', 'open-shifts', 'shift-match',
  'report-cash', 'report-cashier-drawer', 'report-cash-difference',
  'report-returns', 'pos-returns', 'sales-return-new', 'sales-return-review',
  'report-online-orders', 'report-online-sales', 'report-online-returns',
  'report-online-profit', 'report-delivery'
]);

function validDate(value: string | null, fallback: string): string {
  const date = value ?? fallback;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('VALIDATION:Dates must use YYYY-MM-DD format.');
  }
  return date;
}

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('reports.view');
    const params = new URL(request.url).searchParams;
    const reportId = params.get('reportId') ?? '';
    if (!supportedReports.has(reportId)) throw new Error('VALIDATION:This report is not available.');
    const defaults = defaultReportDates();
    const from = validDate(params.get('from'), defaults.from);
    const to = validDate(params.get('to'), defaults.to);
    if (from > to) throw new Error('VALIDATION:The start date must be before the end date.');
    const requestedBranch = params.get('branchId');
    if (requestedBranch && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedBranch)) {
      throw new Error('VALIDATION:Invalid branch.');
    }
    if (requestedBranch) assertActorBranch(actor, requestedBranch);
    const branchId = actor.branchId ?? requestedBranch;
    const rawChannel = (params.get('channel') ?? 'POS').trim().toUpperCase();
    if (!['ALL', 'POS', 'ONLINE'].includes(rawChannel)) {
      throw new Error('VALIDATION:Channel must be ALL, POS, or ONLINE.');
    }
    const rawOffset = Number(params.get('offset') ?? '0');
    if (!Number.isInteger(rawOffset) || rawOffset < 0 || rawOffset > 100000) {
      throw new Error('VALIDATION:Offset must be a non-negative integer.');
    }
    const offset = rawOffset;
    const limit = reportId === 'report-payment-methods' ? 100
      : reportId === 'report-online-profit' || reportId === 'report-online-orders' ? 200
      : reportId === 'report-cash' ? 300 : 500;
    const fetchLimit = limit + 1;
    let rows;

    if (reportId === 'report-daily') {
      rows = (await query(`SELECT date_trunc('day', s.completed_at AT TIME ZONE 'Africa/Cairo')::date::text AS name,
          COUNT(*)::int AS count, SUM(s.total)::numeric AS total,
          SUM(s.discount_total)::numeric AS discounts, SUM(s.tax_total)::numeric AS tax
        FROM sales s
        WHERE s.status IN ('COMPLETED','RETURNED')
          AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR s.branch_id = $3)
          AND ($4::text = 'ALL' OR s.channel = $4)
        GROUP BY 1
        ORDER BY 1 DESC LIMIT $5 OFFSET $6`, [from, to, branchId, rawChannel, fetchLimit, offset])).rows;
    } else if (reportId === 'report-branch-sales') {
      rows = (await query(`SELECT b.id, b.name, COUNT(*)::int AS count, SUM(s.total)::numeric AS total
        FROM sales s JOIN branches b ON b.id = s.branch_id
        WHERE s.status IN ('COMPLETED','RETURNED')
          AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR s.branch_id = $3)
          AND ($4::text = 'ALL' OR s.channel = $4)
        GROUP BY b.id, b.name
        ORDER BY total DESC LIMIT $5 OFFSET $6`, [from, to, branchId, rawChannel, fetchLimit, offset])).rows;
    } else if (reportId === 'report-products' || reportId === 'report-margin') {
      rows = (await query(`SELECT p.name, p.sku AS code, u.name AS unit, SUM(si.quantity)::numeric AS quantity,
          SUM(si.line_total)::numeric AS total,
          SUM((si.unit_price - si.unit_cost) * si.quantity - si.discount_total)::numeric AS gross_profit
        FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
        JOIN units u ON u.id = si.unit_id
        WHERE s.status IN ('COMPLETED','RETURNED') AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo') AND ($3::uuid IS NULL OR s.branch_id = $3)
          AND ($4::text = 'ALL' OR s.channel = $4)
        GROUP BY p.id, p.name, p.sku, u.id, u.name ORDER BY ${reportId === 'report-margin' ? 'gross_profit' : 'total'} DESC LIMIT $5 OFFSET $6`, [from, to, branchId, rawChannel, fetchLimit, offset])).rows;
    } else if (reportId === 'report-payment-methods') {
      rows = (await query(`SELECT sp.method AS name, COUNT(*)::int AS count, SUM(sp.amount)::numeric AS total
        FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id
        WHERE s.status IN ('COMPLETED','RETURNED') AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
          AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo') AND ($3::uuid IS NULL OR s.branch_id = $3)
          AND ($4::text = 'ALL' OR s.channel = $4)
        GROUP BY sp.method ORDER BY total DESC LIMIT $5 OFFSET $6`, [from, to, branchId, rawChannel, fetchLimit, offset])).rows;
    } else if (reportId.startsWith('report-online') || reportId === 'report-delivery') {
      if (reportId === 'report-online-returns') {
        rows = (await query(`SELECT r.return_number AS code, s.external_platform AS platform,
            s.external_order_reference AS order_reference, r.refund_method AS method,
            r.total::numeric AS total, r.status, r.created_at AS "createdAt"
          FROM returns r JOIN sales s ON s.id = r.sale_id
          WHERE s.channel = 'ONLINE' AND r.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')
            AND r.created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo') AND ($3::uuid IS NULL OR r.branch_id = $3)
          ORDER BY r.created_at DESC LIMIT $4 OFFSET $5`, [from, to, branchId, fetchLimit, offset])).rows;
      } else if (reportId === 'report-online-profit') {
        rows = (await query(`WITH sold AS (
            SELECT s.external_platform AS platform, COUNT(DISTINCT s.id)::int AS count,
              SUM(si.line_total)::numeric AS sales,
              SUM((si.unit_price - si.unit_cost) * si.quantity - si.discount_total)::numeric AS gross_profit
            FROM sales s JOIN sale_items si ON si.sale_id = s.id
            WHERE s.channel = 'ONLINE' AND s.status IN ('COMPLETED','RETURNED')
              AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
              AND ($3::uuid IS NULL OR s.branch_id = $3)
            GROUP BY s.external_platform
          ), returned AS (
            SELECT s.external_platform AS platform,
              SUM((si.unit_price - CASE WHEN ri.condition = 'DAMAGED' THEN 0 ELSE si.unit_cost END) * ri.quantity
                - si.discount_total * ri.quantity / NULLIF(si.quantity, 0))::numeric AS returned_profit
            FROM returns r JOIN sales s ON s.id = r.sale_id
            JOIN return_items ri ON ri.return_id = r.id
            JOIN sale_items si ON si.id = ri.sale_item_id
            WHERE s.channel = 'ONLINE' AND r.status = 'COMPLETED'
              AND r.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND r.created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
              AND ($3::uuid IS NULL OR r.branch_id = $3)
            GROUP BY s.external_platform
          )
          SELECT COALESCE(sold.platform, returned.platform) AS name,
            COALESCE(sold.count, 0)::int AS count,
            COALESCE(sold.sales, 0)::numeric AS sales,
            COALESCE(sold.gross_profit, 0)::numeric AS gross_profit,
            COALESCE(returned.returned_profit, 0)::numeric AS "returnedProfit",
            (COALESCE(sold.gross_profit, 0) - COALESCE(returned.returned_profit, 0))::numeric AS "netProfit"
          FROM sold FULL JOIN returned ON COALESCE(returned.platform, '') = COALESCE(sold.platform, '')
            AND (returned.platform IS NULL) = (sold.platform IS NULL)
          ORDER BY "netProfit" DESC LIMIT $4 OFFSET $5`, [from, to, branchId, fetchLimit, offset])).rows;
      } else if (reportId === 'report-online-orders') {
        rows = (await query(`SELECT s.external_platform AS platform, s.status,
            COUNT(*)::int AS count, SUM(s.total)::numeric AS total,
            SUM(s.tip_total)::numeric AS tips
          FROM sales s
          WHERE s.channel = 'ONLINE' AND s.status IN ('COMPLETED','RETURNED')
            AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
            AND ($3::uuid IS NULL OR s.branch_id = $3)
          GROUP BY s.external_platform, s.status ORDER BY total DESC LIMIT $4 OFFSET $5`,
        [from, to, branchId, fetchLimit, offset])).rows;
      } else {
        rows = (await query(`SELECT s.sale_number AS code, s.external_platform AS platform,
            s.external_order_reference AS order_reference, b.name AS branch,
            s.status, s.total::numeric AS total, s.completed_at AS "completedAt"
          FROM sales s JOIN branches b ON b.id = s.branch_id
          WHERE s.channel = 'ONLINE' AND s.status IN ('COMPLETED','RETURNED')
            AND s.completed_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND s.completed_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
            AND ($3::uuid IS NULL OR s.branch_id = $3)
          ORDER BY s.completed_at DESC LIMIT $4 OFFSET $5`, [from, to, branchId, fetchLimit, offset])).rows;
      }
    } else if (reportId === 'report-returns' || reportId.startsWith('sales-return') || reportId === 'pos-returns') {
      rows = (await query(`SELECT r.return_number AS code, s.sale_number AS sale,
          r.refund_method AS method, r.total::numeric AS total, r.status, r.notes,
          r.created_at AS "createdAt", u.display_name AS cashier
        FROM returns r JOIN sales s ON s.id = r.sale_id
        LEFT JOIN users u ON u.id = r.created_by
        WHERE r.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND r.created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR r.branch_id = $3)
        ORDER BY r.created_at DESC LIMIT $4 OFFSET $5`, [from, to, branchId, fetchLimit, offset])).rows;
    } else if (reportId === 'report-shifts' || reportId.includes('shift-history') || reportId === 'open-shifts' || reportId === 'shift-match' || reportId === 'report-cash-difference') {
      rows = (await query(`SELECT s.id, cr.name AS register, b.name AS branch, u.display_name AS cashier,
          s.status, s.opening_cash::numeric AS "openingCash", s.expected_cash::numeric AS "expectedCash",
          s.actual_cash::numeric AS "actualCash", s.variance::numeric,
          s.opened_at AS "openedAt", s.closed_at AS "closedAt"
        FROM shifts s JOIN cash_registers cr ON cr.id = s.cash_register_id
        JOIN branches b ON b.id = cr.branch_id JOIN users u ON u.id = s.user_id
        WHERE s.opened_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND s.opened_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR cr.branch_id = $3)
          AND ($4::text <> 'open-shifts' OR s.status = 'OPEN')
          AND ($4::text <> 'report-cash-difference' OR s.status = 'CLOSED')
        ORDER BY s.opened_at DESC LIMIT $5 OFFSET $6`, [from, to, branchId, reportId, fetchLimit, offset])).rows;
    } else if (reportId === 'report-cash') {
      rows = (await query(`SELECT cm.movement_type AS type, cr.name AS register,
          COUNT(*)::int AS count, SUM(cm.amount)::numeric AS amount
        FROM cash_movements cm JOIN cash_registers cr ON cr.id = cm.cash_register_id
        WHERE cm.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND cm.created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR cr.branch_id = $3)
        GROUP BY cm.movement_type, cr.id, cr.name ORDER BY amount DESC LIMIT $4 OFFSET $5`,
      [from, to, branchId, fetchLimit, offset])).rows;
    } else {
      rows = (await query(`SELECT cm.movement_type AS type, cr.name AS register, b.name AS branch,
          cm.amount::numeric, cm.notes, cm.reference_type AS reference,
          cm.created_at AS "createdAt", u.display_name AS cashier
        FROM cash_movements cm JOIN cash_registers cr ON cr.id = cm.cash_register_id
        JOIN branches b ON b.id = cr.branch_id LEFT JOIN users u ON u.id = cm.created_by
        WHERE cm.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AND cm.created_at < (($2::date + interval '1 day') AT TIME ZONE 'Africa/Cairo')
          AND ($3::uuid IS NULL OR cr.branch_id = $3)
        ORDER BY cm.created_at DESC LIMIT $4 OFFSET $5`, [from, to, branchId, fetchLimit, offset])).rows;
    }

    const hasMore = rows.length > limit;
    return NextResponse.json({
      reportId,
      from,
      to,
      channel: rawChannel,
      rows: rows.slice(0, limit),
      limit,
      offset,
      hasMore,
      truncated: hasMore,
    });
  } catch (error) {
    return jsonError(error);
  }
}
