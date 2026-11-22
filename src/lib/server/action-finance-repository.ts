import type { PoolClient } from 'pg';
import type { ActionInput, ActionResult } from '@/lib/domain/action-input';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { amount, postJournal, paymentAccount, moveDrawer } from '@/lib/domain/ledger';
export async function runFinanceAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<ActionResult> {
    let id: string;
    if (['journal', 'expense', 'income'].includes(action)) {
        assertActorBranch(actor, body.string('branchId'));
        if (body.string('debitAccountId') === body.string('creditAccountId'))
            throw new Error('VALIDATION:Debit and credit accounts must differ.');
        const accounts = (await client.query('SELECT id,account_type,code FROM accounts WHERE id=ANY($1::uuid[]) AND active', [[body.string('debitAccountId'), body.string('creditAccountId')]])).rows;
        if (accounts.length !== 2)
            throw new Error('VALIDATION:Choose two active accounts.');
        const debit = accounts.find(value => value.id === body.string('debitAccountId'));
        const credit = accounts.find(value => value.id === body.string('creditAccountId'));
        if (action === 'expense' && (debit?.account_type !== 'EXPENSE' || credit?.account_type !== 'ASSET'))
            throw new Error('VALIDATION:Expense requires an EXPENSE debit and ASSET credit.');
        if (action === 'income' && (debit?.account_type !== 'ASSET' || credit?.account_type !== 'REVENUE'))
            throw new Error('VALIDATION:Income requires an ASSET debit and REVENUE credit.');
        const sourceId = crypto.randomUUID();
        if (debit?.code === 'SYS-CASH' || credit?.code === 'SYS-CASH')
            await moveDrawer(client, body.string('branchId'), actor.id, debit?.code === 'SYS-CASH' ? body.number('amount') : -body.number('amount'), 'manual_journal', sourceId);
        id = (await postJournal(client, { branchId: body.string('branchId'), actorId: actor.id, date: body.string('date'), source: 'manual_journal', sourceId, memo: body.string('memo'), lines: [{ accountId: body.string('debitAccountId'), debit: body.number('amount') }, { accountId: body.string('creditAccountId'), credit: body.number('amount') }] }))!;
    }
    else if (action === 'supplier-invoice') {
        assertActorBranch(actor, body.string('branchId'));
        if (!(await client.query('SELECT 1 FROM suppliers WHERE id=$1 AND active', [body.string('supplierId')])).rowCount)
            throw new Error('VALIDATION:Choose an active supplier.');
        const invoiceAmount = amount(body.number('amount'));
        const taxAmount = amount(body.optionalNumber('taxAmount'));
        if (taxAmount > invoiceAmount)
            throw new Error('VALIDATION:Input VAT cannot exceed supplier invoice total.');
        id = (await client.query('INSERT INTO supplier_invoices (invoice_number,supplier_id,branch_id,invoice_date,total,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [body.string('number'), body.string('supplierId'), body.string('branchId'), body.string('date'), invoiceAmount, actor.id])).rows[0].id;
        if (body.optionalString('receiptId')) {
            const receipt = (await client.query('SELECT r.id FROM goods_receipts r JOIN warehouses w ON w.id=r.warehouse_id WHERE r.id=$1 AND r.supplier_id=$2 AND w.branch_id=$3 AND r.status=\'POSTED\' FOR UPDATE OF r', [body.optionalString('receiptId'), body.string('supplierId'), body.string('branchId')])).rows[0];
            if (!receipt || (await client.query("SELECT 1 FROM supplier_invoices WHERE goods_receipt_id=$1 AND status<>'VOID'", [body.optionalString('receiptId')])).rowCount)
                throw new Error('VALIDATION:Receipt is invalid or has already been invoiced.');
            await client.query('UPDATE supplier_invoices SET goods_receipt_id=$2 WHERE id=$1', [id, body.optionalString('receiptId')]);
            const value = amount(Number((await client.query('SELECT COALESCE(SUM(quantity*unit_cost),0) AS value FROM goods_receipt_items WHERE goods_receipt_id=$1', [body.optionalString('receiptId')])).rows[0].value));
            const difference = amount(invoiceAmount - value - taxAmount);
            await postJournal(client, { branchId: body.string('branchId'), actorId: actor.id, date: body.string('date'), source: 'supplier_invoice', sourceId: id, memo: body.string('number'), lines: [{ code: 'SYS-GRNI', debit: value }, { code: 'SYS-VAT', debit: taxAmount }, { code: 'SYS-PURCHASE-VAR', debit: Math.max(difference, 0), credit: Math.max(-difference, 0) }, { code: 'SYS-AP', credit: invoiceAmount }] });
        }
        else {
            const netExpense = amount(invoiceAmount - taxAmount);
            await postJournal(client, { branchId: body.string('branchId'), actorId: actor.id, date: body.string('date'), source: 'supplier_invoice', sourceId: id, memo: body.string('number'), lines: [{ code: 'SYS-VAT', debit: taxAmount }, { code: 'SYS-PURCHASE-VAR', debit: netExpense }, { code: 'SYS-AP', credit: invoiceAmount }] });
        }
    }
    else if (action === 'customer-payment' || action === 'supplier-payment') {
        const customer = action === 'customer-payment';
        const table = customer ? 'customer_invoices' : 'supplier_invoices';
        const partyColumn = customer ? 'customer_id' : 'supplier_id';
        const invoice = (await client.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`, [body.string('id')])).rows[0];
        if (!invoice || !['UNPAID', 'PARTIAL'].includes(invoice.status))
            throw new Error('VALIDATION:Open invoice was not found.');
        assertActorBranch(actor, invoice.branch_id);
        const paymentAmount = amount(body.number('amount'));
        const paid = amount(Number(invoice.paid_total) + paymentAmount);
        const remaining = amount(Number(invoice.total) - Number(invoice.credit_total) - paid);
        if (remaining < 0)
            throw new Error('VALIDATION:Payment exceeds the outstanding invoice balance.');
        if (body.string('method') === 'CASH') {
            const shift = (await client.query("SELECT s.id,s.cash_register_id,s.expected_cash FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE s.user_id=$1 AND s.status='OPEN' AND r.branch_id=$2 ORDER BY s.opened_at DESC LIMIT 1 FOR UPDATE OF s", [actor.id, invoice.branch_id])).rows[0];
            if (!shift)
                throw new Error('VALIDATION:Open your shift in this branch for cash payments.');
            const signed = customer ? paymentAmount : -paymentAmount;
            if (Number(shift.expected_cash) + signed < 0)
                throw new Error('VALIDATION:Insufficient cash in the drawer.');
            await client.query('UPDATE shifts SET expected_cash=expected_cash+$2 WHERE id=$1', [shift.id, signed]);
            await client.query('INSERT INTO cash_movements (cash_register_id,shift_id,movement_type,amount,reference_type,reference_id,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [shift.cash_register_id, shift.id, customer ? 'DEPOSIT' : 'WITHDRAWAL', signed, table, invoice.id, actor.id]);
        }
        const payments = customer ? 'customer_payments' : 'supplier_payments';
        const invoiceColumn = customer ? 'customer_invoice_id' : 'supplier_invoice_id';
        id = (await client.query(`INSERT INTO ${payments} (${partyColumn},${invoiceColumn},amount,method,reference,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [invoice[partyColumn], invoice.id, paymentAmount, body.string('method'), body.optionalString('reference'), actor.id])).rows[0].id;
        await client.query(`UPDATE ${table} SET paid_total=$2,status=$3,updated_at=now() WHERE id=$1`, [invoice.id, paid, remaining === 0 ? 'PAID' : 'PARTIAL']);
        await postJournal(client, { branchId: invoice.branch_id, actorId: actor.id, source: customer ? 'customer_payment' : 'supplier_payment', sourceId: id, memo: invoice.invoice_number, lines: customer ? [{ code: paymentAccount(body.string('method')), debit: paymentAmount }, { code: 'SYS-AR', credit: paymentAmount }] : [{ code: 'SYS-AP', debit: paymentAmount }, { code: paymentAccount(body.string('method')), credit: paymentAmount }] });
    }
    else {
        throw new Error('Unknown server action operation.');
    }
    return { id };
}
