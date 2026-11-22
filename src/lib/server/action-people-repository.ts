import type { PoolClient } from 'pg';
import type { ActionInput, ActionResult } from '@/lib/domain/action-input';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { postJournal } from '@/lib/domain/ledger';
export async function runPeopleAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<ActionResult> {
    let id: string;
    if (['hr-checkin', 'hr-checkout', 'leave-request', 'payroll-run'].includes(action)) {
        const employee = (await client.query('SELECT branch_id,salary FROM employees WHERE id=$1 AND active FOR UPDATE', [body.string('employeeId')])).rows[0];
        if (!employee)
            throw new Error('VALIDATION:Active employee was not found.');
        if (actor.branchId && !employee.branch_id)
            throw new Error('VALIDATION:Employee has no accessible branch.');
        if (employee.branch_id)
            assertActorBranch(actor, employee.branch_id);
        if (action === 'hr-checkin') {
            if ((await client.query('SELECT 1 FROM attendance WHERE employee_id=$1 AND clock_out_at IS NULL', [body.string('employeeId')])).rowCount)
                throw new Error('VALIDATION:This employee is already clocked in.');
            id = (await client.query('INSERT INTO attendance (employee_id,clock_in_at) VALUES ($1,now()) RETURNING id', [body.string('employeeId')])).rows[0].id;
        }
        else if (action === 'hr-checkout') {
            const updated = await client.query('UPDATE attendance SET clock_out_at=now() WHERE employee_id=$1 AND clock_out_at IS NULL RETURNING id', [body.string('employeeId')]);
            if (updated.rowCount !== 1)
                throw new Error('VALIDATION:Exactly one open attendance record is required.');
            id = updated.rows[0].id;
        }
        else if (action === 'leave-request') {
            if ((await client.query("SELECT 1 FROM leave_requests WHERE employee_id=$1 AND status IN ('PENDING','APPROVED') AND starts_on<=$3::date AND ends_on>=$2::date", [body.string('employeeId'), body.string('from'), body.string('to')])).rowCount)
                throw new Error('VALIDATION:An overlapping leave request already exists.');
            id = (await client.query('INSERT INTO leave_requests (employee_id,leave_type,starts_on,ends_on) VALUES ($1,$2,$3,$4) RETURNING id', [body.string('employeeId'), body.string('leaveType'), body.string('from'), body.string('to')])).rows[0].id;
        }
        else {
            const gross = Number(employee.salary);
            const deductions = body.number('deductions');
            if (deductions > gross)
                throw new Error('VALIDATION:Deductions exceed gross pay.');
            if ((await client.query('SELECT 1 FROM payroll WHERE employee_id=$1 AND period_start<=$3::date AND period_end>=$2::date', [body.string('employeeId'), body.string('from'), body.string('to')])).rowCount)
                throw new Error('VALIDATION:Payroll already exists for an overlapping period.');
            id = (await client.query('INSERT INTO payroll (employee_id,period_start,period_end,gross_pay,deductions,net_pay) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [body.string('employeeId'), body.string('from'), body.string('to'), gross, deductions, gross - deductions])).rows[0].id;
        }
    }
    else if (action === 'leave-decision' || action === 'payroll-approve') {
        const table = action === 'leave-decision' ? 'leave_requests' : 'payroll';
        const record = (await client.query(`SELECT r.*,e.branch_id FROM ${table} r JOIN employees e ON e.id=r.employee_id WHERE r.id=$1 FOR UPDATE OF r`, [body.string('id')])).rows[0];
        if (!record)
            throw new Error('VALIDATION:Record was not found.');
        if (actor.branchId && !record.branch_id)
            throw new Error('VALIDATION:Employee has no accessible branch.');
        if (record.branch_id)
            assertActorBranch(actor, record.branch_id);
        if (record.status !== (action === 'leave-decision' ? 'PENDING' : 'DRAFT'))
            throw new Error('VALIDATION:This record has already been processed.');
        if (action === 'leave-decision')
            await client.query('UPDATE leave_requests SET status=$2,approved_by=$3 WHERE id=$1', [body.string('id'), body.string('status'), actor.id]);
        else {
            if (!record.branch_id)
                throw new Error('VALIDATION:Assign the employee to a branch before approving payroll.');
            await postJournal(client, { branchId: record.branch_id, actorId: actor.id, source: 'payroll_accrual', sourceId: body.string('id'), memo: 'اعتماد استحقاق راتب', lines: [{ code: 'SYS-PAYROLL', debit: Number(record.gross_pay) }, { code: 'SYS-PAYROLL-PAYABLE', credit: Number(record.net_pay) }, { code: 'SYS-PAYROLL-DEDUCTIONS', credit: Number(record.deductions) }] });
            await client.query("UPDATE payroll SET status='APPROVED' WHERE id=$1", [body.string('id')]);
        }
        id = body.string('id');
    }
    else {
        throw new Error('Unknown server action operation.');
    }
    return { id };
}
