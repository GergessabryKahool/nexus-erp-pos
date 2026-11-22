import { query } from '@/lib/server/db';
import { extendedLookups } from '@/lib/server/extended-actions';
import type { Actor } from '@/lib/server/auth';
import type { PoolClient } from 'pg';
import type { ActionResult, ActionValues } from '@/lib/domain/action-input';
import { storeIdempotencyResult } from '@/lib/security/idempotency-result';

const lookupSql: Record<string, string> = {
  ...extendedLookups,
  receipts:"SELECT r.id,r.receipt_number AS name FROM goods_receipts r JOIN warehouses w ON w.id=r.warehouse_id WHERE r.status='POSTED' AND ($1::uuid IS NULL OR w.branch_id=$1) ORDER BY r.created_at DESC",
  warehouses:'SELECT id,name FROM warehouses WHERE active AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY name',
  products:'SELECT id,name FROM products WHERE archived_at IS NULL AND track_inventory AND ($1::uuid IS NULL OR true) ORDER BY name',
  'stock-reservations':"SELECT r.id,p.name||' — '||r.reference||' ('||r.quantity::text||')' AS name FROM inventory_reservations r JOIN products p ON p.id=r.product_id JOIN warehouses w ON w.id=r.warehouse_id WHERE r.status='ACTIVE' AND ($1::uuid IS NULL OR w.branch_id=$1) ORDER BY r.created_at DESC",
  tables: "SELECT id,name FROM restaurant_tables WHERE status<>'OUT_OF_SERVICE' AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY name",
  'open-reservations': "SELECT r.id,r.guest_name||' — '||r.reserved_at::text AS name FROM reservations r WHERE r.status IN ('PENDING','CONFIRMED') AND ($1::uuid IS NULL OR r.branch_id=$1) ORDER BY r.reserved_at DESC",
  employees: 'SELECT id,name FROM employees WHERE active AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY name',
  branches: 'SELECT id,name FROM branches WHERE active AND ($1::uuid IS NULL OR id=$1) ORDER BY name',
  accounts: 'SELECT id,code||\' — \'||name AS name FROM accounts WHERE active AND ($1::uuid IS NULL OR true) ORDER BY code',
  suppliers: 'SELECT id,name FROM suppliers WHERE active AND ($1::uuid IS NULL OR true) ORDER BY name',
  'pending-leave': "SELECT l.id,e.name||' — '||l.starts_on::text||' / '||l.ends_on::text AS name FROM leave_requests l JOIN employees e ON e.id=l.employee_id WHERE l.status='PENDING' AND ($1::uuid IS NULL OR e.branch_id=$1) ORDER BY l.starts_on DESC",
  'draft-payroll': "SELECT p.id,e.name||' — '||p.period_start::text||' / '||p.period_end::text AS name FROM payroll p JOIN employees e ON e.id=p.employee_id WHERE p.status='DRAFT' AND ($1::uuid IS NULL OR e.branch_id=$1) ORDER BY p.period_start DESC",
  'open-customer-invoices': "SELECT id,invoice_number||' — '||(total-paid_total-credit_total)::text AS name FROM customer_invoices WHERE status IN ('UNPAID','PARTIAL') AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY invoice_date DESC",
  'open-supplier-invoices': "SELECT id,invoice_number||' — '||(total-paid_total-credit_total)::text AS name FROM supplier_invoices WHERE status IN ('UNPAID','PARTIAL') AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY invoice_date DESC",
};

export async function actionLookups(references: readonly string[], actor: Actor): Promise<Record<string, unknown[]>> {
  const entries = await Promise.all([...new Set(references)].map(async reference => {
    const sql = Object.hasOwn(lookupSql, reference) ? lookupSql[reference] : undefined;
    if (!sql) throw new Error('Unknown server action lookup.');
    const result = await query(sql + ' LIMIT 1000', [actor.branchId]);
    return [reference, result.rows] as const;
  }));
  return Object.fromEntries(entries);
}

export async function lockActionRequest(client: PoolClient, actorId: string, requestKey: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`action:${actorId}:${requestKey}`]);
}

export async function priorActionRequest(client: PoolClient, actorId: string, requestKey: string) {
  const result = await client.query<{ operation: string; request_hash: string; result: unknown }>(
    'SELECT operation,request_hash,result FROM operation_requests WHERE user_id=$1 AND request_key=$2', [actorId, requestKey]);
  return result.rows[0] ?? null;
}

export async function saveActionRequest(client: PoolClient, actorId: string, requestKey: string, operation: string, hash: string, result: ActionResult): Promise<void> {
  await client.query('INSERT INTO operation_requests(user_id,request_key,operation,request_hash,result) VALUES($1,$2,$3,$4,$5)',
    [actorId, requestKey, operation, hash, JSON.stringify(storeIdempotencyResult(result, { actorId, requestKey, operation }))]);
}

export async function actionAudit(client: PoolClient, actorId: string, action: string, history: string, id: string, values: ActionValues): Promise<void> {
  await client.query('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_data) VALUES($1,$2,$3,$4,$5)',
    [actorId, action.toUpperCase().replaceAll('-', '_'), history, id, JSON.stringify(values)]);
}
