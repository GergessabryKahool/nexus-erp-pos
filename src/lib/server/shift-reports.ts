import type { PoolClient } from 'pg';
import type { ShiftClosureReport } from '@/lib/shift-report';

// Called inside the close transaction while the shift row is locked. Reprinting
// reads this saved snapshot, so later refunds or renamed users cannot change it.
export async function saveShiftClosureReport(client: PoolClient, shiftId: string, notes: string) {
  const shift = (await client.query(`
    SELECT s.*, b.name AS branch_name, r.name AS register_name,
      u.display_name AS cashier_name, closer.display_name AS closed_by_name
    FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id
    JOIN branches b ON b.id=r.branch_id JOIN users u ON u.id=s.user_id
    LEFT JOIN users closer ON closer.id=s.closed_by
    WHERE s.id=$1 AND s.status='CLOSED'`, [shiftId])).rows[0];
  if (!shift) throw new Error('VALIDATION:Closed shift was not found.');
  const sales = (await client.query(`
    SELECT count(*)::int AS count, COALESCE(sum(subtotal),0) AS subtotal,
      COALESCE(sum(discount_total),0) AS discount, COALESCE(sum(tax_total),0) AS tax,
      COALESCE(sum(tip_total),0) AS tips, COALESCE(sum(total),0) AS total
    FROM sales WHERE shift_id=$1 AND status IN ('COMPLETED','RETURNED')`, [shiftId])).rows[0];
  const payments = (await client.query(`
    SELECT p.method, count(DISTINCT p.sale_id)::int AS count, sum(p.amount) AS amount
    FROM sale_payments p JOIN sales s ON s.id=p.sale_id
    WHERE s.shift_id=$1 AND s.status IN ('COMPLETED','RETURNED')
    GROUP BY p.method ORDER BY p.method`, [shiftId])).rows;
  const movements = (await client.query(`
    SELECT movement_type AS type, COALESCE(reference_type,'') AS source,
      count(*)::int AS count, sum(amount) AS amount
    FROM cash_movements WHERE shift_id=$1 AND movement_type NOT IN ('OPENING','CLOSING')
    GROUP BY movement_type,reference_type ORDER BY movement_type,reference_type`, [shiftId])).rows;
  const settings = (await client.query("SELECT value FROM settings WHERE key='application' AND branch_id IS NULL")).rows[0]?.value;
  const report: ShiftClosureReport = {
    version: 1, id: shift.id, company: settings?.company || 'Nexus ERP POS',
    branchName: shift.branch_name, registerName: shift.register_name,
    cashierName: shift.cashier_name, closedByName: shift.closed_by_name || '',
    openedAt: new Date(shift.opened_at).toISOString(), closedAt: new Date(shift.closed_at).toISOString(),
    openingCash: Number(shift.opening_cash), expectedCash: Number(shift.expected_cash),
    actualCash: Number(shift.actual_cash), variance: Number(shift.variance), notes,
    sales: { count: sales.count, subtotal: Number(sales.subtotal), discount: Number(sales.discount),
      tax: Number(sales.tax), tips: Number(sales.tips), total: Number(sales.total) },
    payments: payments.map(row => ({ method: row.method, count: row.count, amount: Number(row.amount) })),
    movements: movements.map(row => ({ type: row.type, source: row.source, count: row.count, amount: Number(row.amount) }))
  };
  await client.query('INSERT INTO shift_closure_reports(shift_id,report) VALUES($1,$2)', [shiftId, JSON.stringify(report)]);
  return report;
}
