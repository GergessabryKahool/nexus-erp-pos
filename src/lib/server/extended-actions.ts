import type { Permission } from '@/lib/permissions';
import type { ResourceField } from '@/lib/server/resources';
type Definition = {
    ar: string;
    en: string;
    permission: Permission;
    history: string;
    fields: ResourceField[];
    noteAr?: string;
    noteEn?: string;
};
const text = (key: string, ar: string, en: string, required = true): ResourceField => ({ key, ar, en, required });
const ref = (key: string, ar: string, en: string, reference: string, required = true): ResourceField => ({ ...text(key, ar, en, required), reference, type: 'select' });
const number = (key: string, ar: string, en: string, min = 0): ResourceField => ({ ...text(key, ar, en), type: 'number', min });
const date = (key: string, ar: string, en: string, required = true): ResourceField => ({ ...text(key, ar, en, required), type: 'date' });
const branch = ref('branchId', 'الفرع', 'Branch', 'branches');
const method = { ...text('method', 'طريقة التحصيل / السداد', 'Payment method'), options: ['CASH', 'CARD', 'BANK', 'WALLET'] };
export const extendedActions: Record<string, Definition> = {
    'purchase-return': { ar: 'مرتجع إلى المورد', en: 'Return to supplier', permission: 'purchases.receive', history: 'purchase-returns', fields: [ref('receiptItemId', 'بند الاستلام الأصلي', 'Original receipt line', 'receipt-items'), number('quantity', 'الكمية المرتجعة بوحدة الاستلام', 'Returned quantity', 0.000001), number('creditAmount', 'قيمة إشعار المورد المعتمد', 'Supplier credit note amount'), ref('invoiceId', 'الفاتورة المراد تسويتها (اختياري)', 'Invoice to credit (optional)', 'open-supplier-invoices', false), text('notes', 'سبب المرتجع', 'Reason')], noteAr: 'يُخصم المخزون بالتكلفة الدفترية. أدخل قيمة إشعار المورد الفعلية؛ تُسوّى الفاتورة المختارة ويُحفظ الباقي كرصيد لدى المورد.', noteEn: 'Stock is issued at book cost. Enter the actual supplier credit note; the selected invoice is reduced and excess remains supplier credit.' },
    'supplier-credit-refund': { ar: 'تحصيل رصيد من المورد', en: 'Receive supplier credit refund', permission: 'purchases.pay', history: 'supplier-credits', fields: [ref('id', 'إشعار المورد', 'Credit note', 'supplier-credits'), number('amount', 'المبلغ المسترد', 'Refund amount', 0.0001), method] },
    'bank-reconcile': { ar: 'مطابقة كشف البنك', en: 'Reconcile bank statement', permission: 'accounting.reconcile', history: 'bank-reconciliations', fields: [branch, ref('bankId', 'الحساب البنكي', 'Bank account', 'banks'), date('date', 'تاريخ الكشف', 'Statement date'), { ...number('statementBalance', 'رصيد الكشف الفعلي', 'Statement balance', -1000000000000), default: 0 }], noteAr: 'تُعتمد المطابقة عند تساوي رصيد الكشف مع القيود المرحّلة حتى التاريخ المختار. لا تُنشأ قيود مصطنعة لإخفاء الفرق؛ أي قيد لاحق مؤثر يعيد المطابقة للمراجعة.', noteEn: 'Completes only when the statement matches posted ledger entries. Later backdated entries reopen the reconciliation.' },
    'reward-redeem': { ar: 'استبدال نقاط بمكافأة', en: 'Redeem loyalty reward', permission: 'customers.manage', history: 'reward-coupons', fields: [branch, ref('customerId', 'العميل', 'Customer', 'customers'), ref('rewardId', 'المكافأة', 'Reward', 'rewards')] },
    'reward-cancel': { ar: 'إلغاء مكافأة غير مستخدمة', en: 'Cancel unused reward', permission: 'customers.manage', history: 'reward-coupons', fields: [ref('id', 'المكافأة', 'Coupon', 'coupons')] },
    'gift-issue': { ar: 'إصدار بطاقة هدية مدفوعة', en: 'Issue funded gift card', permission: 'customers.manage', history: 'gift-cards', fields: [branch, number('value', 'قيمة البطاقة', 'Card value', 0.0001), method, date('expiresOn', 'تاريخ انتهاء اختياري', 'Optional expiry', false)], noteAr: 'تُسجّل القيمة كالتزام على المنشأة، ويؤثر التحصيل النقدي في ورديتك. يظهر الكود الكامل بعد الإصدار فقط؛ احتفظ به لتسليمه للعميل.', noteEn: 'Records a liability and updates your drawer for cash funding. The full bearer code is shown on issuance; retain it for the customer.' },
    'gift-toggle': { ar: 'تغيير حالة بطاقة هدية', en: 'Change gift-card status', permission: 'customers.manage', history: 'gift-cards', fields: [ref('id', 'البطاقة', 'Card', 'gift-cards'), { ...text('status', 'الحالة', 'Status'), options: ['ACTIVE', 'BLOCKED'] }] },
    'batch-enable': { ar: 'تفعيل تتبع التشغيلات', en: 'Enable batch tracking', permission: 'inventory.adjust', history: 'inventory-batches', fields: [ref('productId', 'المنتج', 'Product', 'products')], noteAr: 'الأرصدة السابقة تُسجّل كتَشغيلة OPENING دون تاريخ انتهاء. راجع صلاحيتها قبل البيع. بعد التفعيل يلزم كود تشغيلة لكل وارد.', noteEn: 'Existing stock becomes an OPENING lot without an expiry date. Review it before sales. Future receipts need a lot code.' },
    'batch-receive': { ar: 'استلام تشغيلة', en: 'Receive a batch', permission: 'inventory.receive', history: 'inventory-batches', fields: [ref('warehouseId', 'المخزن', 'Warehouse', 'warehouses'), ref('productId', 'المنتج', 'Product', 'products'), text('lotCode', 'كود التشغيلة', 'Lot code'), date('expiresOn', 'الصلاحية (اختياري)', 'Expiry (optional)', false), number('quantity', 'الكمية بوحدة المخزون', 'Quantity in inventory units', 0.000001), number('unitCost', 'تكلفة وحدة المخزون', 'Inventory unit cost')] },
    'batch-expiry': { ar: 'تحديد صلاحية تشغيلة', en: 'Set lot expiry', permission: 'inventory.adjust', history: 'inventory-batches', fields: [ref('id', 'التشغيلة', 'Lot', 'batches'), date('expiresOn', 'تاريخ الانتهاء', 'Expiry date')] },
    'campaign-queue': { ar: 'تجهيز حملة للمشتركين', en: 'Queue an opt-in campaign', permission: 'customers.manage', history: 'campaign-messages', fields: [ref('id', 'الحملة', 'Campaign', 'campaigns')], noteAr: 'يُختار العملاء الموافقون على التسويق فقط. التجهيز لا يرسل بريدًا؛ الإرسال يتم بزر مستقل بعد إعداد مزود البريد.', noteEn: 'Includes only opted-in customers. Queueing does not send messages; dispatch separately after configuring email delivery.' },
    'payroll-pay': { ar: 'تسجيل صرف راتب معتمد', en: 'Record payroll payout', permission: 'hr.manage', history: 'payroll', fields: [ref('id', 'كشف الراتب', 'Payroll', 'approved-payroll'), method], noteAr: 'سجّل الدفع بعد تنفيذه فعليًا؛ لا يُرسل تحويل بنكي آلي. النقدي يحتاج وردية مفتوحة.', noteEn: 'Record an actual payout. This does not initiate a bank transfer. Cash requires an open shift.' },
};
export const extendedLookups: Record<string, string> = {
    'receipt-items': "SELECT i.id,r.receipt_number||' — '||p.name||' ('||(i.quantity-COALESCE((SELECT SUM(quantity) FROM purchase_returns WHERE receipt_item_id=i.id),0))::text||')' AS name FROM goods_receipt_items i JOIN goods_receipts r ON r.id=i.goods_receipt_id JOIN warehouses w ON w.id=r.warehouse_id JOIN products p ON p.id=i.product_id WHERE r.status='POSTED' AND ($1::uuid IS NULL OR w.branch_id=$1) ORDER BY r.created_at DESC",
    'supplier-credits': "SELECT id,'Credit '||id::text||' — '||(amount-applied_amount-refunded_amount)::text AS name FROM supplier_credit_notes WHERE amount>applied_amount+refunded_amount AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY created_at DESC",
    customers: 'SELECT id,name FROM customers WHERE active AND ($1::uuid IS NULL OR true) ORDER BY name',
    banks: 'SELECT id,name FROM banks WHERE active AND account_id IS NOT NULL AND ($1::uuid IS NULL OR true) ORDER BY name',
    rewards: 'SELECT id,name FROM loyalty_rewards WHERE active AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY name',
    coupons: "SELECT c.id,r.name||' — '||u.name AS name FROM reward_coupons c JOIN loyalty_rewards r ON r.id=c.reward_id JOIN customers u ON u.id=c.customer_id WHERE c.status='AVAILABLE' AND ($1::uuid IS NULL OR c.branch_id=$1) ORDER BY c.created_at DESC",
    'gift-cards': 'SELECT id,masked_code AS name FROM gift_cards WHERE ($1::uuid IS NULL OR branch_id=$1) ORDER BY created_at DESC',
    batches: 'SELECT b.id,p.name||\' — \'||b.lot_code||\' / \'||w.name AS name FROM inventory_batches b JOIN products p ON p.id=b.product_id JOIN warehouses w ON w.id=b.warehouse_id WHERE ($1::uuid IS NULL OR w.branch_id=$1) ORDER BY p.name,b.lot_code',
    campaigns: "SELECT id,name FROM marketing_campaigns WHERE status IN ('DRAFT','PARTIAL') AND ($1::uuid IS NULL OR branch_id=$1) ORDER BY created_at DESC",
    'approved-payroll': "SELECT p.id,e.name||' — '||p.period_start::text AS name FROM payroll p JOIN employees e ON e.id=p.employee_id WHERE p.status='APPROVED' AND ($1::uuid IS NULL OR e.branch_id=$1) ORDER BY p.period_start DESC",
};
