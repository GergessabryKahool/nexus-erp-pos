import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';
import { optionalUuid } from '@/lib/domain/request-validation';

export async function GET(request: Request) {
  try {
    const actor = await requirePermission('accounting.view');
    const params = new URL(request.url).searchParams; const branchId = optionalUuid(params.get('branchId'), 'Branch') || actor.branchId;
    if (branchId) assertActorBranch(actor, branchId);
    const rows = await query(`SELECT a.id,a.code,a.name,a.account_type AS "accountType",COALESCE(t.debit,0) AS debit,COALESCE(t.credit,0) AS credit,
        CASE WHEN a.account_type IN ('ASSET','EXPENSE') THEN COALESCE(t.debit,0)-COALESCE(t.credit,0) ELSE COALESCE(t.credit,0)-COALESCE(t.debit,0) END AS balance
      FROM accounts a LEFT JOIN LATERAL (SELECT SUM(l.debit) AS debit,SUM(l.credit) AS credit FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_entry_id WHERE l.account_id=a.id AND j.status='POSTED' AND ($1::uuid IS NULL OR j.branch_id=$1)) t ON true
      WHERE ($2::boolean=false OR a.account_type IN ('REVENUE','EXPENSE')) ORDER BY a.code`, [branchId, params.get('pnl') === 'true']);
    return NextResponse.json({ balances: rows.rows });
  } catch (error) { return jsonError(error); }
}
