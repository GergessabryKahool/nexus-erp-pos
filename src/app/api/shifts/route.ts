import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { assertActorBranch, requirePermission } from '@/lib/server/auth';
import { jsonError, positiveNumber, requiredString, requiredUuid, assertSameOrigin } from '@/lib/server/http';
import { query, transaction } from '@/lib/server/db';
import { postJournal } from '@/lib/domain/ledger';
import { idempotentOperation } from '@/lib/domain/requests';
import { nonNegativeNumber } from '@/lib/domain/validation';
import { amount as roundAmount } from '@/lib/domain/ledger';
import { saveShiftClosureReport } from '@/lib/server/shift-reports';
import { broadcastRealtimeEvent } from '@/lib/server/realtime-events';

export async function GET() {
  try {
    const actor = await requirePermission('cash.view');
    const [registers, shifts] = await Promise.all([
      query(`SELECT id, branch_id AS "branchId", code, name
        FROM cash_registers
        WHERE active = true AND ($1::uuid IS NULL OR branch_id = $1)
        ORDER BY name`, [actor.branchId]),
      query(`SELECT s.id, s.cash_register_id AS "cashRegisterId", cr.name AS "registerName",
          cr.branch_id AS "branchId", b.name AS "branchName", s.user_id AS "userId",
          u.display_name AS "cashierName", s.status,
          s.opening_cash AS "openingCash", s.expected_cash AS "expectedCash",
          s.actual_cash AS "actualCash", s.variance,
          s.opened_at AS "openedAt", s.closed_at AS "closedAt",
          s.closed_by AS "closedBy", EXISTS(SELECT 1 FROM shift_closure_reports report WHERE report.shift_id=s.id) AS "hasReport"
        FROM shifts s
        JOIN cash_registers cr ON cr.id = s.cash_register_id
        JOIN branches b ON b.id = cr.branch_id
        JOIN users u ON u.id = s.user_id
        WHERE ($1::uuid IS NULL OR cr.branch_id = $1)
        ORDER BY (s.status='OPEN') DESC,s.opened_at DESC
        LIMIT 100`, [actor.branchId])
    ]);
    return NextResponse.json({
      registers: registers.rows,
      shifts: shifts.rows,
      openShift: shifts.rows.find(shift => shift.status === 'OPEN' && shift.userId === actor.id) ?? null
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body: unknown = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('VALIDATION:Invalid shift request.');
    }
    const input = body as Record<string, unknown>;
    const action = requiredString(input.action, 'Action');

    if (action === 'open') {
      const actor = await requirePermission('shifts.open');
      const branchId = requiredUuid(input.branchId, 'Branch');
      const registerId = requiredUuid(input.cashRegisterId, 'Cash register');
      const openingCash = roundAmount(nonNegativeNumber(input.openingCash, 'Opening cash', 0));
      if (!Number.isFinite(openingCash) || openingCash < 0) {
        throw new Error('VALIDATION:Opening cash must be zero or greater.');
      }
      assertActorBranch(actor, branchId);
      const opened = await transaction(client => idempotentOperation(client,actor.id,input.requestKey,'shift:'+action,input,async()=>{
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`shift-user:${actor.id}`]);
        if ((await client.query("SELECT 1 FROM shifts WHERE user_id=$1 AND status='OPEN'", [actor.id])).rowCount) {
          throw new Error('VALIDATION:أغلق ورديتك الحالية قبل فتح وردية جديدة.');
        }
        const register = await client.query<{ id: string; branch_id: string }>(
          `SELECT id, branch_id FROM cash_registers
           WHERE id = $1 AND active = true FOR UPDATE`,
          [registerId],
        );
        if (!register.rows[0] || register.rows[0].branch_id !== branchId) {
          throw new Error('VALIDATION:Cash register was not found for this branch.');
        }
        const current = await client.query(
          `SELECT id FROM shifts WHERE cash_register_id = $1 AND status = 'OPEN' LIMIT 1`,
          [registerId],
        );
        if (current.rowCount) throw new Error('VALIDATION:This cash register already has an open shift.');
        const result = await client.query<{ id: string; status: string }>(
          `INSERT INTO shifts (cash_register_id, user_id, opening_cash, expected_cash)
           VALUES ($1, $2, $3, $3) RETURNING id, status`,
          [registerId, actor.id, openingCash],
        );
        const shift = result.rows[0];
        if (openingCash > 0) {
          await client.query(
            `INSERT INTO cash_movements
               (cash_register_id, shift_id, movement_type, amount, reference_type, notes, created_by)
             VALUES ($1, $2, 'OPENING', $3, 'shift', 'Opening cash', $4)`,
            [registerId, shift.id, openingCash, actor.id],
          );
        }
        await client.query(
          `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
           VALUES ($1, 'SHIFT_OPENED', 'shift', $2, $3)`,
          [actor.id, shift.id, JSON.stringify({ openingCash, registerId })],
        );
        await postJournal(client,{branchId,actorId:actor.id,source:'shift_open',sourceId:shift.id,memo:'نقل نقدية افتتاح الوردية من الخزينة',lines:[{code:'SYS-CASH',debit:openingCash},{code:'SYS-VAULT',credit:openingCash}]});
        return shift;
      }));
      broadcastRealtimeEvent('shift:open', { branchId, shiftId: opened.id });
      return NextResponse.json(opened, { status: 201 });
    }

    if (action === 'cash') {
      const actor = await requirePermission('cash.move');
      const shiftId = requiredUuid(input.shiftId, 'Shift');
      const movementType = requiredString(input.movementType, 'Movement type');
      if (movementType !== 'DEPOSIT' && movementType !== 'WITHDRAWAL') {
        throw new Error('VALIDATION:Movement type must be DEPOSIT or WITHDRAWAL.');
      }
      const amount = roundAmount(positiveNumber(nonNegativeNumber(input.amount, 'Amount'), 'Amount'));
      if (amount <= 0) throw new Error('VALIDATION:Amount is too small.');
      const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
      const movement = await transaction(client => idempotentOperation(client,actor.id,input.requestKey,'shift:'+action,input,async()=>{
        const result = await client.query<{
          id: string; cash_register_id: string; branch_id: string; expected_cash: string;
        }>(`SELECT s.id, s.cash_register_id, cr.branch_id, s.expected_cash
            FROM shifts s JOIN cash_registers cr ON cr.id = s.cash_register_id
            WHERE s.id = $1 AND s.status = 'OPEN' FOR UPDATE OF s`,
          [shiftId],
        );
        const shift = result.rows[0];
        if (!shift) throw new Error('VALIDATION:Open shift was not found.');
        assertActorBranch(actor, shift.branch_id);
        const signedAmount = movementType === 'DEPOSIT' ? amount : -amount;
        if (Number(shift.expected_cash) + signedAmount < 0) {
          throw new Error('VALIDATION:Withdrawal cannot exceed the expected cash balance.');
        }
        await client.query('UPDATE shifts SET expected_cash = expected_cash + $2 WHERE id = $1', [shift.id, signedAmount]);
        const cashMovement = await client.query<{ id: string }>(
          `INSERT INTO cash_movements
             (cash_register_id, shift_id, movement_type, amount, reference_type, notes, created_by)
           VALUES ($1, $2, $3, $4, 'shift', $5, $6) RETURNING id`,
          [shift.cash_register_id, shift.id, movementType, signedAmount, notes || null, actor.id],
        );
        await client.query(
          `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_data)
           VALUES ($1, $2, 'shift', $3, $4)`,
          [actor.id, `SHIFT_${movementType}`, shift.id, JSON.stringify({ amount, notes })],
        );
        await postJournal(client,{branchId:shift.branch_id,actorId:actor.id,source:'shift_cash',sourceId:cashMovement.rows[0].id,memo:notes||movementType,lines:movementType==='DEPOSIT'?[{code:'SYS-CASH',debit:amount},{code:'SYS-VAULT',credit:amount}]:[{code:'SYS-VAULT',debit:amount},{code:'SYS-CASH',credit:amount}]});
        return { id: cashMovement.rows[0].id, branchId: shift.branch_id };
      }));
      broadcastRealtimeEvent('shift:cash', { branchId: movement.branchId, shiftId });
      return NextResponse.json({ id: movement.id }, { status: 201 });
    }

    if (action === 'close') {
      const actor = await requirePermission('shifts.close');
      const shiftId = requiredUuid(input.shiftId, 'Shift');
      const actualCash = roundAmount(nonNegativeNumber(input.actualCash, 'Actual cash'));
      const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
      if (!Number.isFinite(actualCash) || actualCash < 0) {
        throw new Error('VALIDATION:Actual cash must be zero or greater.');
      }
      const closed = await transaction(client => idempotentOperation(client,actor.id,input.requestKey,'shift:'+action,input,async()=>{
        const result = await client.query<{
          id: string; cash_register_id: string; branch_id: string; expected_cash: string;
        }>(`SELECT s.id, s.cash_register_id, cr.branch_id, s.expected_cash
            FROM shifts s JOIN cash_registers cr ON cr.id = s.cash_register_id
            WHERE s.id = $1 AND s.status = 'OPEN' FOR UPDATE OF s`,
          [shiftId],
        );
        const shift = result.rows[0];
        if (!shift) throw new Error('VALIDATION:Open shift was not found.');
        assertActorBranch(actor, shift.branch_id);
        if (input.expectedCash !== undefined && roundAmount(nonNegativeNumber(input.expectedCash, 'Expected cash')) !== Number(shift.expected_cash)) {
          throw new Error('VALIDATION:رصيد الوردية اتغير. حدّث الصفحة وراجع النقدية قبل الإقفال.');
        }
        const variance = roundAmount(actualCash - Number(shift.expected_cash));
        const updateResult = await client.query(
          `UPDATE shifts
           SET status = 'CLOSED', actual_cash = $2, variance = $3, closed_at = now(), closed_by = $4
           WHERE id = $1 AND status = 'OPEN'`,
          [shift.id, actualCash, variance, actor.id],
        );
        if (updateResult.rowCount !== 1) throw new Error('VALIDATION:Shift was already closed.');
        if (actualCash > 0) {
          await client.query(
            `INSERT INTO cash_movements
               (cash_register_id, shift_id, movement_type, amount, reference_type, notes, created_by)
             VALUES ($1, $2, 'CLOSING', $3, 'shift', 'Closing cash count', $4)`,
            [shift.cash_register_id, shift.id, actualCash, actor.id],
          );
        }
        await client.query(
          `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
           VALUES ($1, 'SHIFT_CLOSED', 'shift', $2, $3, $4)`,
          [actor.id, shift.id, JSON.stringify({ status: 'OPEN' }), JSON.stringify({ actualCash, expectedCash: Number(shift.expected_cash), variance })],
        );
        await postJournal(client,{branchId:shift.branch_id,actorId:actor.id,source:'shift_close',sourceId:shift.id,memo:'إغلاق الوردية ونقل النقدية إلى الخزينة',lines:[{code:'SYS-VAULT',debit:actualCash},{code:'SYS-CASH',credit:Number(shift.expected_cash)},{code:'SYS-CASH-VAR',debit:Math.max(-variance,0),credit:Math.max(variance,0)}]});
        await saveShiftClosureReport(client, shift.id, notes);
        return { id: shift.id, branchId: shift.branch_id, status: 'CLOSED', expectedCash: Number(shift.expected_cash), actualCash, variance, reportId: shift.id };
      }));
      broadcastRealtimeEvent('shift:close', { branchId: closed.branchId, shiftId: closed.id });
      return NextResponse.json(closed);
    }

    throw new Error('VALIDATION:Unknown shift action.');
  } catch (error) {
    return jsonError(error);
  }
}
