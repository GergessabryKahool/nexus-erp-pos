import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('dashboard.view');
    const branchId = optionalUuid(new URL(request.url).searchParams.get('branchId'), 'Branch') || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const canViewInventory = actor.permissions.includes('system.admin') || actor.permissions.includes('inventory.view');
    const [sales, returnsAgg, inventory, daily, branches] = await Promise.all([
      query(`SELECT COALESCE(SUM(total),0) AS total, COALESCE(SUM(total) FILTER (
        WHERE completed_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
          AND completed_at < ((date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') + interval '1 day') AT TIME ZONE 'Africa/Cairo')
      ),0) AS today FROM sales WHERE status IN ('COMPLETED','RETURNED') AND ($1::uuid IS NULL OR branch_id=$1)`, [branchId]),
      query(`SELECT COALESCE(SUM(total),0) AS total, COALESCE(SUM(total) FILTER (
        WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
          AND created_at < ((date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') + interval '1 day') AT TIME ZONE 'Africa/Cairo')
      ),0) AS today FROM returns WHERE status='COMPLETED' AND ($1::uuid IS NULL OR branch_id=$1)`, [branchId]),
      canViewInventory ? query(`SELECT COALESCE(SUM(b.quantity*b.average_cost),0) AS value FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id WHERE ($1::uuid IS NULL OR w.branch_id=$1)`, [branchId]) : Promise.resolve({ rows: [{ value: null }] }),
      query(`WITH days AS (
        SELECT generate_series(
          (now() AT TIME ZONE 'Africa/Cairo')::date - 6,
          (now() AT TIME ZONE 'Africa/Cairo')::date,
          interval '1 day'
        )::date AS day
      )
      SELECT days.day::text AS day,
        COALESCE((SELECT SUM(s.total) FROM sales s WHERE s.completed_at >= (days.day::timestamp AT TIME ZONE 'Africa/Cairo') AND s.completed_at < ((days.day + 1)::timestamp AT TIME ZONE 'Africa/Cairo') AND s.status IN ('COMPLETED','RETURNED') AND ($1::uuid IS NULL OR s.branch_id=$1)), 0) AS total
      FROM days
      ORDER BY days.day`, [branchId]),
      query(`SELECT b.id, b.name,
        COALESCE(SUM(s.total) FILTER (WHERE s.completed_at >= now()-interval '30 days'),0) AS total,
        COUNT(s.id) FILTER (WHERE s.completed_at >= now()-interval '30 days') AS invoices,
        COALESCE(SUM(s.total) FILTER (
          WHERE s.completed_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo')
            AND s.completed_at < ((date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') + interval '1 day') AT TIME ZONE 'Africa/Cairo')
        ),0) AS today
        FROM branches b
        LEFT JOIN sales s ON s.branch_id=b.id AND s.status IN ('COMPLETED','RETURNED')
          AND s.completed_at >= now()-interval '30 days' AND s.completed_at <= now()
        WHERE ($1::uuid IS NULL OR b.id=$1) GROUP BY b.id ORDER BY total DESC,b.name`, [branchId]),
    ]);
    const lowStock = canViewInventory ? await query(`SELECT p.id,p.sku,p.name,p.min_stock AS "minStock",
      COUNT(*) OVER() AS "totalCount",
      COALESCE(stock.available,0) AS available
      FROM products p
      LEFT JOIN LATERAL (
        SELECT SUM(b.quantity-b.reserved_quantity) AS available
        FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id
        WHERE b.product_id=p.id AND ($1::uuid IS NULL OR w.branch_id=$1)
      ) stock ON true
      WHERE p.archived_at IS NULL AND p.track_inventory AND p.min_stock>0
        AND COALESCE(stock.available,0)<=p.min_stock
      ORDER BY (COALESCE(stock.available,0)=0) DESC,
        p.min_stock-COALESCE(stock.available,0) DESC,p.name LIMIT 10`, [branchId]) : { rows: [] };
    const grossSales = sales.rows[0] || { total: 0, today: 0 };
    const ret = returnsAgg.rows[0] || { total: 0, today: 0 };
    return NextResponse.json({
      sales: {
        total: Number(grossSales.total),
        today: Number(grossSales.today),
        grossTotal: Number(grossSales.total),
        netTotal: Number((Number(grossSales.total) - Number(ret.total)).toFixed(4)),
        netToday: Number((Number(grossSales.today) - Number(ret.today)).toFixed(4)),
        returnsTotal: Number(ret.total),
        returnsToday: Number(ret.today),
      },
      inventory: inventory.rows[0],
      daily: daily.rows,
      branches: branches.rows,
      lowStock: lowStock.rows,
      lowStockCount: Number(lowStock.rows[0]?.totalCount || 0),
      canViewInventory,
    });
  } catch (error) { return jsonError(error); }
}
