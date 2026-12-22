import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';
import { defaultReportDates } from '@/lib/report-dates';
import { optionalUuid } from '@/lib/domain/request-validation';

function validDate(value: string | null, fallback: string): string {
  const date = value || fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error('VALIDATION:Invalid statement date.');
  }
  return date;
}

function parseBound(value: string | null, fallback: number, min: number, max: number, label: string): number {
  if (value === null || value === '') return fallback;
  if (!/^\d{1,6}$/.test(value)) throw new Error(`VALIDATION:Invalid ${label}.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`VALIDATION:${label} is out of range.`);
  return parsed;
}

type AccountSummaryRow = {
  id: string;
  code: string;
  name: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  openingDebit: string;
  openingCredit: string;
  periodDebit: string;
  periodCredit: string;
  closingDebit: string;
  closingCredit: string;
};

type AgingRow = {
  bucket0_30: string;
  bucket31_60: string;
  bucket61_90: string;
  bucket90Plus: string;
  openCount: number;
  totalOutstanding: string;
};

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('accounting.view');
    const params = new URL(request.url).searchParams;
    const defaults = defaultReportDates();
    const from = validDate(params.get('from'), defaults.from);
    const to = validDate(params.get('to'), defaults.to);
    if (from > to) throw new Error('VALIDATION:Start date must be on or before end date.');

    const branchId = optionalUuid(params.get('branchId'), 'Branch') || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const accountId = optionalUuid(params.get('accountId'), 'Account');
    const limit = parseBound(params.get('limit'), 50, 1, 200, 'limit');
    const offset = parseBound(params.get('offset'), 0, 0, 100_000, 'offset');

    const [tbRes, arAgingRes, apAgingRes, journalRes] = await Promise.all([
      query<AccountSummaryRow>(
        `SELECT a.id, a.code, a.name, a.account_type AS "accountType",
          COALESCE(SUM(CASE WHEN j.entry_date < $1::date THEN l.debit ELSE 0 END), 0)::text AS "openingDebit",
          COALESCE(SUM(CASE WHEN j.entry_date < $1::date THEN l.credit ELSE 0 END), 0)::text AS "openingCredit",
          COALESCE(SUM(CASE WHEN j.entry_date BETWEEN $1::date AND $2::date THEN l.debit ELSE 0 END), 0)::text AS "periodDebit",
          COALESCE(SUM(CASE WHEN j.entry_date BETWEEN $1::date AND $2::date THEN l.credit ELSE 0 END), 0)::text AS "periodCredit",
          COALESCE(SUM(CASE WHEN j.entry_date <= $2::date THEN l.debit ELSE 0 END), 0)::text AS "closingDebit",
          COALESCE(SUM(CASE WHEN j.entry_date <= $2::date THEN l.credit ELSE 0 END), 0)::text AS "closingCredit"
        FROM accounts a
        LEFT JOIN journal_lines l ON l.account_id = a.id
        LEFT JOIN journal_entries j ON j.id = l.journal_entry_id
          AND j.status = 'POSTED'
          AND ($3::uuid IS NULL OR j.branch_id = $3)
        GROUP BY a.id, a.code, a.name, a.account_type, a.active
        HAVING a.active OR COALESCE(SUM(CASE WHEN j.entry_date <= $2::date THEN l.debit + l.credit ELSE 0 END), 0) > 0
        ORDER BY a.code`,
        [from, to, branchId || null],
      ),
      query<AgingRow>(
        `WITH as_of AS (
          SELECT
            ci.invoice_date,
            ci.due_date,
            LEAST(
              ci.total,
              GREATEST(
                0,
                ci.total
                - GREATEST(0, ci.paid_total - COALESCE((
                    SELECT SUM(cp.amount) FROM customer_payments cp
                    WHERE cp.customer_invoice_id = ci.id
                      AND (cp.paid_at AT TIME ZONE 'Africa/Cairo')::date > $2::date
                  ), 0))
                - GREATEST(0, ci.credit_total - COALESCE((
                    SELECT SUM(r.credit_total) FROM returns r
                    WHERE ci.sale_id IS NOT NULL
                      AND r.sale_id = ci.sale_id
                      AND r.status = 'COMPLETED'
                      AND (r.created_at AT TIME ZONE 'Africa/Cairo')::date > $2::date
                  ), 0))
              )
            ) AS outstanding
          FROM customer_invoices ci
          WHERE ci.status <> 'VOID'
            AND ci.invoice_date <= $2::date
            AND ($1::uuid IS NULL OR ci.branch_id = $1)
        )
        SELECT
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) <= 30), 0)::text AS "bucket0_30",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) BETWEEN 31 AND 60), 0)::text AS "bucket31_60",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) BETWEEN 61 AND 90), 0)::text AS "bucket61_90",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) > 90), 0)::text AS "bucket90Plus",
          COUNT(*)::int AS "openCount",
          COALESCE(SUM(outstanding), 0)::text AS "totalOutstanding"
        FROM as_of
        WHERE outstanding > 0`,
        [branchId || null, to],
      ),
      query<AgingRow>(
        `WITH as_of AS (
          SELECT
            si.invoice_date,
            si.due_date,
            LEAST(
              si.total,
              GREATEST(
                0,
                si.total
                - GREATEST(0, si.paid_total - COALESCE((
                    SELECT SUM(sp.amount) FROM supplier_payments sp
                    WHERE sp.supplier_invoice_id = si.id
                      AND (sp.paid_at AT TIME ZONE 'Africa/Cairo')::date > $2::date
                  ), 0))
                - GREATEST(0, si.credit_total - COALESCE((
                    SELECT SUM(scn.applied_amount) FROM supplier_credit_notes scn
                    WHERE scn.invoice_id = si.id
                      AND (scn.created_at AT TIME ZONE 'Africa/Cairo')::date > $2::date
                  ), 0))
              )
            ) AS outstanding
          FROM supplier_invoices si
          WHERE si.status <> 'VOID'
            AND si.invoice_date <= $2::date
            AND ($1::uuid IS NULL OR si.branch_id = $1)
        )
        SELECT
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) <= 30), 0)::text AS "bucket0_30",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) BETWEEN 31 AND 60), 0)::text AS "bucket31_60",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) BETWEEN 61 AND 90), 0)::text AS "bucket61_90",
          COALESCE(SUM(outstanding) FILTER (WHERE ($2::date - COALESCE(due_date, invoice_date)) > 90), 0)::text AS "bucket90Plus",
          COUNT(*)::int AS "openCount",
          COALESCE(SUM(outstanding), 0)::text AS "totalOutstanding"
        FROM as_of
        WHERE outstanding > 0`,
        [branchId || null, to],
      ),
      (accountId || params.get('includeLines') === 'true')
        ? query<{
            id: string;
            entryId: string;
            entryNumber: string;
            entryDate: string;
            referenceType: string;
            source: string;
            memo: string | null;
            entryMemo: string | null;
            lineMemo: string | null;
            accountCode: string;
            accountName: string;
            debit: string;
            credit: string;
          }>(
            `SELECT jl.id, je.id AS "entryId", je.entry_number AS "entryNumber", je.entry_date::text AS "entryDate",
              je.reference_type AS "referenceType", je.reference_type AS source,
              COALESCE(NULLIF(BTRIM(jl.memo), ''), NULLIF(BTRIM(je.memo), '')) AS memo,
              je.memo AS "entryMemo", jl.memo AS "lineMemo",
              a.code AS "accountCode", a.name AS "accountName",
              jl.debit::text AS debit, jl.credit::text AS credit
            FROM journal_lines jl
            JOIN journal_entries je ON je.id = jl.journal_entry_id
            JOIN accounts a ON a.id = jl.account_id
            WHERE je.status = 'POSTED'
              AND je.entry_date BETWEEN $1::date AND $2::date
              AND ($3::uuid IS NULL OR je.branch_id = $3)
              AND ($4::uuid IS NULL OR jl.account_id = $4)
            ORDER BY je.entry_date DESC, je.created_at DESC, jl.id
            LIMIT $5 OFFSET $6`,
            [from, to, branchId || null, accountId || null, limit + 1, offset],
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const trialBalance = tbRes.rows.map(row => {
      const openingDebit = Number(row.openingDebit);
      const openingCredit = Number(row.openingCredit);
      const periodDebit = Number(row.periodDebit);
      const periodCredit = Number(row.periodCredit);
      const closingDebit = Number(row.closingDebit);
      const closingCredit = Number(row.closingCredit);
      const normalDebit = row.accountType === 'ASSET' || row.accountType === 'EXPENSE';
      const periodBalance = Number((normalDebit ? periodDebit - periodCredit : periodCredit - periodDebit).toFixed(4));
      const closingBalance = Number((normalDebit ? closingDebit - closingCredit : closingCredit - closingDebit).toFixed(4));
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        accountType: row.accountType,
        openingDebit,
        openingCredit,
        periodDebit,
        periodCredit,
        closingDebit,
        closingCredit,
        periodBalance,
        closingBalance,
      };
    });

    const tbTotals = trialBalance.reduce(
      (acc, r) => ({
        periodDebit: acc.periodDebit + r.periodDebit,
        periodCredit: acc.periodCredit + r.periodCredit,
        closingDebit: acc.closingDebit + r.closingDebit,
        closingCredit: acc.closingCredit + r.closingCredit,
      }),
      { periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0 },
    );

    const revenueAccounts = trialBalance.filter(r => r.accountType === 'REVENUE');
    const expenseAccounts = trialBalance.filter(r => r.accountType === 'EXPENSE');
    const totalRevenue = revenueAccounts.reduce((s, r) => s + r.periodBalance, 0);
    const totalExpenses = expenseAccounts.reduce((s, r) => s + r.periodBalance, 0);
    const netIncome = Number((totalRevenue - totalExpenses).toFixed(4));

    const assets = trialBalance.filter(r => r.accountType === 'ASSET');
    const liabilities = trialBalance.filter(r => r.accountType === 'LIABILITY');
    const equity = trialBalance.filter(r => r.accountType === 'EQUITY');
    const cumulativeEarnings =
      revenueAccounts.reduce((s, r) => s + r.closingBalance, 0) -
      expenseAccounts.reduce((s, r) => s + r.closingBalance, 0);
    const totalAssets = Number(assets.reduce((s, r) => s + r.closingBalance, 0).toFixed(4));
    const totalLiabilities = Number(liabilities.reduce((s, r) => s + r.closingBalance, 0).toFixed(4));
    const totalEquity = Number((equity.reduce((s, r) => s + r.closingBalance, 0) + cumulativeEarnings).toFixed(4));

    const arAging = arAgingRes.rows[0] || { bucket0_30: '0', bucket31_60: '0', bucket61_90: '0', bucket90Plus: '0', openCount: 0, totalOutstanding: '0' };
    const apAging = apAgingRes.rows[0] || { bucket0_30: '0', bucket31_60: '0', bucket61_90: '0', bucket90Plus: '0', openCount: 0, totalOutstanding: '0' };

    return NextResponse.json({
      from,
      to,
      branchId: branchId || null,
      trialBalance: {
        accounts: trialBalance,
        totals: {
          periodDebit: Number(tbTotals.periodDebit.toFixed(4)),
          periodCredit: Number(tbTotals.periodCredit.toFixed(4)),
          closingDebit: Number(tbTotals.closingDebit.toFixed(4)),
          closingCredit: Number(tbTotals.closingCredit.toFixed(4)),
          balanced: Number(tbTotals.closingDebit.toFixed(4)) === Number(tbTotals.closingCredit.toFixed(4)),
        },
      },
      profitAndLoss: {
        revenue: revenueAccounts,
        expenses: expenseAccounts,
        totalRevenue: Number(totalRevenue.toFixed(4)),
        totalExpenses: Number(totalExpenses.toFixed(4)),
        netIncome,
      },
      balanceSheet: {
        assets,
        liabilities,
        equity,
        cumulativeEarnings: Number(cumulativeEarnings.toFixed(4)),
        totalAssets,
        totalLiabilities,
        totalEquity,
        liabilitiesAndEquityTotal: Number((totalLiabilities + totalEquity).toFixed(4)),
        balanced: totalAssets === Number((totalLiabilities + totalEquity).toFixed(4)),
      },
      aging: {
        receivables: {
          openCount: Number(arAging.openCount),
          bucket0_30: Number(arAging.bucket0_30),
          bucket31_60: Number(arAging.bucket31_60),
          bucket61_90: Number(arAging.bucket61_90),
          bucket90Plus: Number(arAging.bucket90Plus),
          totalOutstanding: Number(arAging.totalOutstanding),
        },
        payables: {
          openCount: Number(apAging.openCount),
          bucket0_30: Number(apAging.bucket0_30),
          bucket31_60: Number(apAging.bucket31_60),
          bucket61_90: Number(apAging.bucket61_90),
          bucket90Plus: Number(apAging.bucket90Plus),
          totalOutstanding: Number(apAging.totalOutstanding),
        },
      },
      journalLines: {
        rows: journalRes.rows.slice(0, limit).map(row => ({
          ...row,
          debit: Number(row.debit),
          credit: Number(row.credit),
        })),
        limit,
        offset,
        hasMore: journalRes.rows.length > limit,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return jsonError(error);
  }
}
