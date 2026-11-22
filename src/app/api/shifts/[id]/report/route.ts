import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError, requiredUuid } from '@/lib/server/http';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission('cash.view');
    const id = requiredUuid((await context.params).id, 'Shift');
    const shift = (await query(`SELECT r.branch_id FROM shifts s
      JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.id=$1`, [id])).rows[0];
    if (!shift) return NextResponse.json({ error: 'Shift was not found.' }, { status: 404 });
    assertActorBranch(actor, shift.branch_id);
    const saved = (await query('SELECT report FROM shift_closure_reports WHERE shift_id=$1', [id])).rows[0];
    if (!saved) return NextResponse.json({ error: 'لا يوجد تقرير إقفال محفوظ لهذه الوردية.' }, { status: 404 });
    return NextResponse.json(saved.report, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
