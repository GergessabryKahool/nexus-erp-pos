import { query } from '@/lib/server/db';
import { type Actor, AuthenticationError, AuthorizationError } from '@/lib/server/auth';
import { canViewSales, canViewInventory, canViewShifts } from './assistant-permissions';
import type { SystemStats } from './assistant-types';
import { canViewAllSupportTickets, hasPermission, supportPermissions } from './support';
import { defaultReportDates } from '@/lib/report-dates';

function salesDateRanges(now: Date) {
  const today = defaultReportDates(now).to;
  // Calendar arithmetic in UTC preserves the Cairo date across 23/25-hour
  // daylight-saving days; PostgreSQL converts each boundary in Africa/Cairo.
  const calendar = new Date(`${today}T12:00:00Z`);
  calendar.setUTCDate(calendar.getUTCDate() + 1);
  const tomorrow = calendar.toISOString().slice(0, 10);
  calendar.setUTCDate(calendar.getUTCDate() - 7);
  const weekStart = calendar.toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 8)}01`;
  const nextMonth = new Date(`${monthStart}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  return { today, tomorrow, weekStart, monthStart, nextMonth: nextMonth.toISOString().slice(0, 10) };
}

/**
 * Fetch live system stats from PostgreSQL database safely - RBAC Aware
 */
export async function getLiveSystemStats(actor?: Actor | null, now = new Date()): Promise<SystemStats> {
  if (!actor) {
    return {
      salesToday: { count: 0, total: 0 },
      salesMonth: { count: 0, total: 0 },
      openShiftsCount: 0,
      lowStockCount: 0,
      openTicketsCount: 0,
      totalProductsCount: 0,
      branches: [],
    };
  }

  const branchId = actor.permissions.includes('system.admin') ? null : (actor.branchId || null);
  const allowSales = canViewSales(actor);
  const allowInventory = canViewInventory(actor);
  const allowShifts = canViewShifts(actor);
  const allowSupport = supportPermissions.some(permission => hasPermission(actor, permission));
  const dates = salesDateRanges(now);

  const [salesTodayRes, salesMonthRes, shiftsRes, lowStockRes, ticketsRes, productsRes, branchesRes] = await Promise.all([
    allowSales
      ? query<{ count: string; total: string }>(
          `SELECT count(*)::text AS count, COALESCE(sum(total), 0)::text AS total
           FROM sales s
           WHERE s.status IN ('COMPLETED','RETURNED')
             AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
             AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
             AND ($1::uuid IS NULL OR s.branch_id = $1)`,
          [branchId, dates.today, dates.tomorrow]
        )
      : Promise.resolve({ rows: [{ count: '0', total: '0' }] }),
    allowSales
      ? query<{ count: string; total: string }>(
          `SELECT count(*)::text AS count, COALESCE(sum(total), 0)::text AS total
           FROM sales s
           WHERE s.status IN ('COMPLETED','RETURNED')
             AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
             AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
             AND ($1::uuid IS NULL OR s.branch_id = $1)`,
          [branchId, dates.monthStart, dates.nextMonth]
        )
      : Promise.resolve({ rows: [{ count: '0', total: '0' }] }),
    allowShifts
      ? query<{ count: string }>(
          `SELECT count(*)::text AS count
           FROM shifts s
           JOIN cash_registers cr ON cr.id = s.cash_register_id
           WHERE s.status = 'OPEN' AND ($1::uuid IS NULL OR cr.branch_id = $1)`,
          [branchId]
        )
      : Promise.resolve({ rows: [{ count: '0' }] }),
    allowInventory
      ? query<{ count: string }>(
          `SELECT count(*)::text AS count
           FROM products p
           LEFT JOIN LATERAL (
             SELECT SUM(b.quantity-b.reserved_quantity) AS available
             FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id
             WHERE b.product_id=p.id AND ($1::uuid IS NULL OR w.branch_id=$1)
           ) stock ON true
           WHERE p.archived_at IS NULL AND p.track_inventory AND p.min_stock>0
             AND COALESCE(stock.available,0)<=p.min_stock`,
          [branchId]
        )
      : Promise.resolve({ rows: [{ count: '0' }] }),
    allowSupport ? query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM support_tickets
       WHERE status NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
         AND ($1::uuid IS NULL OR branch_id = $1)
         AND ($2::boolean OR created_by=$3)`,
      [branchId, canViewAllSupportTickets(actor), actor.id]
    ) : Promise.resolve({ rows: [{ count: '0' }] }),
    allowInventory
      ? query<{ count: string }>(`SELECT count(*)::text AS count FROM products WHERE archived_at IS NULL`)
      : Promise.resolve({ rows: [{ count: '0' }] }),
    query<{ id: string; name: string; code: string }>(
      `SELECT id, name, code FROM branches WHERE active = true AND ($1::uuid IS NULL OR id=$1) ORDER BY name`, [branchId],
    ),
  ]);

  return {
    salesToday: {
      count: Number(salesTodayRes.rows[0]?.count ?? 0),
      total: Number(salesTodayRes.rows[0]?.total ?? 0),
    },
    salesMonth: {
      count: Number(salesMonthRes.rows[0]?.count ?? 0),
      total: Number(salesMonthRes.rows[0]?.total ?? 0),
    },
    openShiftsCount: Number(shiftsRes.rows[0]?.count ?? 0),
    lowStockCount: Number(lowStockRes.rows[0]?.count ?? 0),
    openTicketsCount: Number(ticketsRes.rows[0]?.count ?? 0),
    totalProductsCount: Number(productsRes.rows[0]?.count ?? 0),
    branches: branchesRes.rows,
  };
}

/**
 * Detailed sales report for AI response - RBAC Protected
 */
export async function getSalesReport(actor?: Actor | null, now = new Date()) {
  if (!actor) {
    throw new AuthenticationError('يرجى تسجيل الدخول أولاً للاطلاع على تقارير المبيعات.');
  }
  if (!canViewSales(actor)) {
    throw new AuthorizationError('لا تملك صلاحية استعراض تقارير المبيعات والأرباح المالية.');
  }

  const branchId = actor.permissions.includes('system.admin') ? null : (actor.branchId || null);
  const dates = salesDateRanges(now);

  const [today, month, topProducts, paymentMethods] = await Promise.all([
    query<{ count: string; total: string; subtotal: string; tax: string; discount: string }>(
      `SELECT count(*)::text AS count,
              COALESCE(sum(total), 0)::text AS total,
              COALESCE(sum(subtotal), 0)::text AS subtotal,
              COALESCE(sum(tax_total), 0)::text AS tax,
              COALESCE(sum(discount_total), 0)::text AS discount
       FROM sales s
       WHERE s.status IN ('COMPLETED','RETURNED')
         AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND ($1::uuid IS NULL OR s.branch_id = $1)`,
      [branchId, dates.today, dates.tomorrow]
    ),
    query<{ count: string; total: string }>(
      `SELECT count(*)::text AS count, COALESCE(sum(total), 0)::text AS total
       FROM sales s
       WHERE s.status IN ('COMPLETED','RETURNED')
         AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND ($1::uuid IS NULL OR s.branch_id = $1)`,
      [branchId, dates.monthStart, dates.nextMonth]
    ),
    query<{ name: string; code: string; unit: string; qty: string; revenue: string }>(
      `SELECT p.name, p.sku AS code, u.name AS unit,
         sum(si.quantity)::text AS qty, sum(si.line_total)::text AS revenue
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       JOIN units u ON u.id = si.unit_id
       JOIN sales s ON s.id = si.sale_id
       WHERE s.status IN ('COMPLETED','RETURNED')
         AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND ($1::uuid IS NULL OR s.branch_id = $1)
       GROUP BY p.id, p.name, p.sku, u.id, u.name ORDER BY sum(si.quantity) DESC LIMIT 5`,
      [branchId, dates.weekStart, dates.tomorrow]
    ),
    query<{ method: string; total: string }>(
      `SELECT p.method, COALESCE(sum(p.amount), 0)::text AS total
       FROM sale_payments p
       JOIN sales s ON s.id = p.sale_id
       WHERE s.status IN ('COMPLETED','RETURNED')
         AND s.completed_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND s.completed_at < ($3::date::timestamp AT TIME ZONE 'Africa/Cairo')
         AND ($1::uuid IS NULL OR s.branch_id = $1)
       GROUP BY p.method ORDER BY sum(p.amount) DESC`,
      [branchId, dates.today, dates.tomorrow]
    ),
  ]);

  return {
    today: {
      count: Number(today.rows[0]?.count ?? 0),
      total: Number(today.rows[0]?.total ?? 0),
      subtotal: Number(today.rows[0]?.subtotal ?? 0),
      tax: Number(today.rows[0]?.tax ?? 0),
      discount: Number(today.rows[0]?.discount ?? 0),
    },
    month: {
      count: Number(month.rows[0]?.count ?? 0),
      total: Number(month.rows[0]?.total ?? 0),
    },
    topProducts: topProducts.rows.map(r => ({ name: r.name, code: r.code, unit: r.unit, qty: Number(r.qty), revenue: Number(r.revenue) })),
    paymentMethods: paymentMethods.rows.map(r => ({ method: r.method, total: Number(r.total) })),
  };
}

/**
 * Detailed inventory report for AI response - RBAC Protected
 */
export async function getInventoryReport(actor?: Actor | null) {
  if (!actor) {
    throw new AuthenticationError('يرجى تسجيل الدخول أولاً للاطلاع على تقارير المخزون.');
  }
  if (!canViewInventory(actor)) {
    throw new AuthorizationError('لا تملك صلاحية استعراض تقارير المخزون والأصناف.');
  }

  const branchId = actor.permissions.includes('system.admin') ? null : (actor.branchId || null);

  const [lowStock, totalStats] = await Promise.all([
    query<{ name: string; sku: string; quantity: string; min_stock: string; warehouse_name: string }>(
      `SELECT p.name, p.sku, COALESCE(stock.available,0)::text AS quantity,
         p.min_stock::text AS min_stock, COALESCE(stock.warehouses,'—') AS warehouse_name
       FROM products p
       LEFT JOIN LATERAL (
         SELECT SUM(b.quantity-b.reserved_quantity) AS available,
           string_agg(DISTINCT w.name, ', ' ORDER BY w.name) AS warehouses
         FROM inventory_balances b JOIN warehouses w ON w.id=b.warehouse_id
         WHERE b.product_id=p.id AND ($1::uuid IS NULL OR w.branch_id=$1)
       ) stock ON true
       WHERE p.archived_at IS NULL AND p.track_inventory AND p.min_stock>0
         AND COALESCE(stock.available,0)<=p.min_stock
       ORDER BY COALESCE(stock.available,0),p.name,p.id LIMIT 10`,
      [branchId]
    ),
    query<{ total_items: string; total_warehouses: string }>(
      `SELECT (SELECT count(*)::text FROM products WHERE archived_at IS NULL) AS total_items,
              (SELECT count(*)::text FROM warehouses WHERE active = true AND ($1::uuid IS NULL OR branch_id = $1)) AS total_warehouses`,
      [branchId]
    ),
  ]);

  return {
    lowStock: lowStock.rows.map(r => ({
      name: r.name,
      sku: r.sku,
      quantity: Number(r.quantity),
      minStock: Number(r.min_stock),
      warehouse: r.warehouse_name,
    })),
    totalProducts: Number(totalStats.rows[0]?.total_items ?? 0),
    totalWarehouses: Number(totalStats.rows[0]?.total_warehouses ?? 0),
  };
}

/**
 * Detailed shifts report for AI response - RBAC Protected
 */
export async function getShiftsReport(actor?: Actor | null) {
  if (!actor) {
    throw new AuthenticationError('يرجى تسجيل الدخول أولاً للاطلاع على تقارير الورديات.');
  }
  if (!canViewShifts(actor)) {
    throw new AuthorizationError('لا تملك صلاحية استعراض تقارير الورديات والخزائن النقدية.');
  }

  const branchId = actor.permissions.includes('system.admin') ? null : (actor.branchId || null);

  const shifts = await query<{
    id: string;
    opened_at: string;
    opening_cash: string;
    cashier_name: string;
    branch_name: string;
    total_count: string;
  }>(
    `SELECT s.id, s.opened_at, s.opening_cash::text, u.display_name AS cashier_name, b.name AS branch_name,
       COUNT(*) OVER()::text AS total_count
     FROM shifts s
     JOIN cash_registers cr ON cr.id = s.cash_register_id
     JOIN branches b ON b.id = cr.branch_id
     JOIN users u ON u.id = s.user_id
     WHERE s.status = 'OPEN' AND ($1::uuid IS NULL OR cr.branch_id = $1)
     ORDER BY s.opened_at DESC LIMIT 10`,
    [branchId]
  );

  return shifts.rows.map(s => ({
    id: s.id,
    openedAt: s.opened_at,
    openingCash: Number(s.opening_cash),
    cashier: s.cashier_name,
    branch: s.branch_name,
    totalCount: Number(s.total_count),
  }));
}

