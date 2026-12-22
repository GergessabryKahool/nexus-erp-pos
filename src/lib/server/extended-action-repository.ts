import type { PoolClient } from 'pg';
import { ActionInput } from '@/lib/domain/action-input';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
import { amount, moveDrawer, paymentAccount, postJournal } from '@/lib/domain/ledger';
import { issueGiftCard, redeemReward, loyaltyAccount } from '@/lib/domain/crm';
import { enableBatchTracking } from '@/lib/domain/batches';
import { postInventoryMovement } from '@/lib/domain/inventory';
import { assertQuantityForUnit } from '@/lib/domain/units';
export async function executeExtendedAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<{
    id: string;
    [key: string]: unknown;
}> {
    if (action === 'purchase-return') {
        const line = (await client.query("SELECT i.*,r.supplier_id,r.warehouse_id,w.branch_id,u.dimension,u.decimal_precision FROM goods_receipt_items i JOIN goods_receipts r ON r.id=i.goods_receipt_id JOIN warehouses w ON w.id=r.warehouse_id JOIN units u ON u.id=i.unit_id WHERE i.id=$1 AND r.status='POSTED' FOR UPDATE OF i", [body.string('receiptItemId')])).rows[0];
        if (!line)
            throw new Error('VALIDATION:Posted receipt line was not found.');
        assertActorBranch(actor, line.branch_id);
        assertQuantityForUnit(body.number('quantity'), { dimension: line.dimension, decimalPrecision: line.decimal_precision }, 'Supplier return quantity');
        const { exceeds } = (await client.query(
            'SELECT COALESCE(SUM(quantity),0) + $2::numeric > $3::numeric AS exceeds FROM purchase_returns WHERE receipt_item_id=$1',
            [line.id, body.number('quantity'), line.quantity]
        )).rows[0];
        if (exceeds)
            throw new Error('VALIDATION:Return exceeds the received quantity remaining.');
        const id = (await client.query("INSERT INTO purchase_returns(return_number,receipt_item_id,supplier_id,warehouse_id,branch_id,quantity,inventory_value,credit_amount,notes,created_by) VALUES('PR-'||gen_random_uuid(),$1,$2,$3,$4,$5,0,$6,$7,$8) RETURNING id", [line.id, line.supplier_id, line.warehouse_id, line.branch_id, body.number('quantity'), body.number('creditAmount'), body.string('notes'), actor.id])).rows[0].id;
        const movement = await postInventoryMovement(client, { warehouseId: line.warehouse_id, productId: line.product_id, variantId: line.variant_id, unitId: line.unit_id, quantity: body.number('quantity'), movementType: 'ISSUE', direction: 'OUT', actorId: actor.id, batchId: line.batch_id, referenceType: 'purchase_return', referenceId: id, ledgerOffset: 'SYS-SUPPLIER-CREDIT' });
        await client.query('UPDATE purchase_returns SET inventory_value=$2 WHERE id=$1', [id, movement.value]);
        let applied = 0;
        if (body.optionalString('invoiceId')) {
            const invoice = (await client.query('SELECT * FROM supplier_invoices WHERE id=$1 FOR UPDATE', [body.optionalString('invoiceId')])).rows[0];
            if (!invoice || invoice.supplier_id !== line.supplier_id || invoice.branch_id !== line.branch_id || !['UNPAID', 'PARTIAL'].includes(invoice.status))
                throw new Error('VALIDATION:Open invoice does not match this supplier and branch.');
            const openBalance = Math.max(0, amount(Number(invoice.total) - Number(invoice.paid_total) - Number(invoice.credit_total)));
            applied = Math.max(0, amount(Math.min(body.number('creditAmount'), openBalance)));
            await client.query("UPDATE supplier_invoices SET credit_total=credit_total+$2,status=CASE WHEN total-paid_total-credit_total-$2=0 THEN 'PAID' WHEN $2>0 THEN 'PARTIAL' ELSE status END,updated_at=now() WHERE id=$1", [invoice.id, applied]);
        }
        const credit = (await client.query('INSERT INTO supplier_credit_notes(supplier_id,branch_id,purchase_return_id,invoice_id,amount,applied_amount) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [line.supplier_id, line.branch_id, id, body.optionalString('invoiceId') || null, body.number('creditAmount'), applied])).rows[0];
        const delta = amount(body.number('creditAmount') - movement.value);
        await postJournal(client, { branchId: line.branch_id, actorId: actor.id, source: 'supplier_credit', sourceId: credit.id, memo: 'تسوية إشعار مورد', lines: [{ code: 'SYS-AP', debit: applied }, { code: 'SYS-SUPPLIER-CREDIT', credit: applied }, { code: 'SYS-SUPPLIER-CREDIT', debit: Math.max(delta, 0), credit: Math.max(-delta, 0) }, { code: 'SYS-PURCHASE-VAR', credit: Math.max(delta, 0), debit: Math.max(-delta, 0) }] });
        return { id, creditNoteId: credit.id, appliedCredit: applied, remainingCredit: amount(body.number('creditAmount') - applied) };
    }
    if (action === 'supplier-credit-refund') {
        const note = (await client.query('SELECT * FROM supplier_credit_notes WHERE id=$1 FOR UPDATE', [body.string('id')])).rows[0];
        if (!note)
            throw new Error('VALIDATION:Credit note not found.');
        assertActorBranch(actor, note.branch_id);
        const refundAmount = amount(body.number('amount'));
        const availableCredit = amount(Number(note.amount) - Number(note.applied_amount) - Number(note.refunded_amount));
        if (refundAmount > availableCredit)
            throw new Error('VALIDATION:Refund exceeds unused supplier credit.');
        const id = crypto.randomUUID();
        if (body.string('method') === 'CASH')
            await moveDrawer(client, note.branch_id, actor.id, refundAmount, 'supplier_credit_refund', id);
        await client.query('UPDATE supplier_credit_notes SET refunded_amount=refunded_amount+$2 WHERE id=$1', [note.id, refundAmount]);
        await postJournal(client, { branchId: note.branch_id, actorId: actor.id, source: 'supplier_credit_refund', sourceId: id, memo: 'تحصيل رصيد مورد', lines: [{ code: paymentAccount(body.string('method')), debit: refundAmount }, { code: 'SYS-SUPPLIER-CREDIT', credit: refundAmount }] });
        return { id };
    }
    if (action === 'bank-reconcile') {
        assertActorBranch(actor, body.string('branchId'));
        const bank = (await client.query('SELECT account_id FROM banks WHERE id=$1 AND active', [body.string('bankId')])).rows[0];
        if (!bank?.account_id)
            throw new Error('VALIDATION:Bank must have an active ledger account.');
        const activeAccount = (await client.query('SELECT id FROM accounts WHERE id=$1 AND active FOR UPDATE', [bank.account_id])).rows[0];
        if (!activeAccount)
            throw new Error('VALIDATION:Bank must have an active ledger account.');
        const balance = Number((await client.query("SELECT COALESCE(SUM(l.debit-l.credit),0) AS balance FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_entry_id WHERE l.account_id=$1 AND j.branch_id=$2 AND j.status='POSTED' AND j.entry_date<=$3::date", [bank.account_id, body.string('branchId'), body.string('date')])).rows[0].balance);
        const difference = amount(body.number('statementBalance') - balance);
        const status = Math.abs(difference) < 0.0001 ? 'COMPLETED' : 'DRAFT';
        const id = (await client.query("INSERT INTO bank_reconciliations(bank_id,branch_id,statement_date,statement_balance,ledger_balance,difference,status,created_by,reconciled_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,CASE WHEN $7='COMPLETED' THEN now() ELSE NULL END) RETURNING id", [body.string('bankId'), body.string('branchId'), body.string('date'), body.number('statementBalance'), balance, difference, status, actor.id])).rows[0].id;
        return { id, ledgerBalance: balance, difference, status };
    }
    if (action === 'reward-redeem') {
        assertActorBranch(actor, body.string('branchId'));
        return redeemReward(client, body.string('branchId'), body.string('customerId'), body.string('rewardId'));
    }
    if (action === 'reward-cancel') {
        const coupon = (await client.query("SELECT * FROM reward_coupons WHERE id=$1 AND status='AVAILABLE' FOR UPDATE", [body.string('id')])).rows[0];
        if (!coupon)
            throw new Error('VALIDATION:Unused coupon not found.');
        assertActorBranch(actor, coupon.branch_id);
        const account = await loyaltyAccount(client, coupon.branch_id, coupon.customer_id);
        await client.query("UPDATE reward_coupons SET status='CANCELLED' WHERE id=$1", [coupon.id]);
        await client.query('UPDATE loyalty_accounts SET balance=balance+$2 WHERE id=$1', [account.id, coupon.points_spent]);
        await client.query("INSERT INTO loyalty_movements(account_id,points,kind,reference_id) VALUES($1,$2,'CANCEL_REWARD',$3)", [account.id, coupon.points_spent, coupon.id]);
        return { id: coupon.id };
    }
    if (action === 'gift-issue') {
        assertActorBranch(actor, body.string('branchId'));
        return issueGiftCard(client, { branchId: body.string('branchId'), value: body.number('value'), method: body.string('method'), expiresOn: body.optionalString('expiresOn') }, actor.id);
    }
    if (action === 'gift-toggle') {
        const card = (await client.query('SELECT branch_id FROM gift_cards WHERE id=$1 FOR UPDATE', [body.string('id')])).rows[0];
        if (!card)
            throw new Error('VALIDATION:Card not found.');
        assertActorBranch(actor, card.branch_id);
        await client.query('UPDATE gift_cards SET active=$2 WHERE id=$1', [body.string('id'), body.string('status') === 'ACTIVE']);
        return { id: body.string('id') };
    }
    if (action === 'batch-enable') {
        if (actor.branchId && !actor.permissions.includes('system.admin'))
            throw new Error('VALIDATION:Global product batch configuration requires a global administrator.');
        await enableBatchTracking(client, body.string('productId'));
        return { id: body.string('productId') };
    }
    if (action === 'batch-receive') {
        const warehouse = (await client.query('SELECT branch_id FROM warehouses WHERE id=$1 AND active', [body.string('warehouseId')])).rows[0];
        if (!warehouse)
            throw new Error('VALIDATION:Warehouse not found.');
        assertActorBranch(actor, warehouse.branch_id);
        const product = (await client.query('SELECT p.inventory_unit_id,p.track_batches,u.dimension,u.decimal_precision FROM products p JOIN units u ON u.id=p.inventory_unit_id WHERE p.id=$1', [body.string('productId')])).rows[0];
        if (!product?.track_batches)
            throw new Error('VALIDATION:Enable batch tracking for this product first.');
        assertQuantityForUnit(body.number('quantity'), { dimension: product.dimension, decimalPrecision: Number(product.decimal_precision) }, 'Batch quantity');
        const result = await postInventoryMovement(client, { warehouseId: body.string('warehouseId'), productId: body.string('productId'), unitId: product.inventory_unit_id, quantity: body.number('quantity'), unitCost: body.number('unitCost'), lotCode: body.string('lotCode'), expiresOn: body.optionalString('expiresOn'), direction: 'IN', movementType: 'RECEIPT', ledgerOffset: 'SYS-STOCK-VAR', actorId: actor.id });
        return { id: result.movementId! };
    }
    if (action === 'batch-expiry') {
        const batch = (await client.query('SELECT w.branch_id FROM inventory_batches b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.id=$1 FOR UPDATE OF b', [body.string('id')])).rows[0];
        if (!batch)
            throw new Error('VALIDATION:Batch not found.');
        assertActorBranch(actor, batch.branch_id);
        await client.query('UPDATE inventory_batches SET expires_on=$2 WHERE id=$1', [body.string('id'), body.optionalString('expiresOn')]);
        return { id: body.string('id') };
    }
    if (action === 'campaign-queue') {
        const campaign = (await client.query('SELECT * FROM marketing_campaigns WHERE id=$1 FOR UPDATE', [body.string('id')])).rows[0];
        if (!campaign)
            throw new Error('VALIDATION:Campaign not found.');
        assertActorBranch(actor, campaign.branch_id);
        if (!['DRAFT', 'PARTIAL'].includes(campaign.status))
            throw new Error('VALIDATION:Only draft or partially sent campaigns can be queued.');
        await client.query("INSERT INTO campaign_messages(campaign_id,customer_id,email) SELECT $1,id,email FROM customers WHERE active AND marketing_opt_in AND email IS NOT NULL AND ($2::text IS NULL OR group_code=$2) ON CONFLICT(campaign_id,customer_id) DO NOTHING", [campaign.id, campaign.group_code || null]);
        const count = Number((await client.query('SELECT COUNT(*) AS count FROM campaign_messages WHERE campaign_id=$1', [campaign.id])).rows[0].count);
        if (!count)
            throw new Error('VALIDATION:No opted-in customers match this campaign.');
        await client.query("UPDATE marketing_campaigns SET status='QUEUED' WHERE id=$1", [campaign.id]);
        return { id: campaign.id, recipientCount: count };
    }
    if (action === 'payroll-pay') {
        const row = (await client.query('SELECT p.*,e.branch_id FROM payroll p JOIN employees e ON e.id=p.employee_id WHERE p.id=$1 FOR UPDATE OF p', [body.string('id')])).rows[0];
        if (!row || row.status !== 'APPROVED' || !row.branch_id)
            throw new Error('VALIDATION:Approved payroll with a branch is required.');
        assertActorBranch(actor, row.branch_id);
        const value = Number(row.net_pay);
        if (body.string('method') === 'CASH')
            await moveDrawer(client, row.branch_id, actor.id, -value, 'payroll_payment', row.id);
        await postJournal(client, { branchId: row.branch_id, actorId: actor.id, source: 'payroll_payment', sourceId: row.id, memo: 'صرف راتب', lines: [{ code: 'SYS-PAYROLL-PAYABLE', debit: value }, { code: paymentAccount(body.string('method')), credit: value }] });
        await client.query("UPDATE payroll SET status='PAID',paid_at=now() WHERE id=$1", [row.id]);
        return { id: row.id };
    }
    throw new Error('VALIDATION:Unknown extended action.');
}
