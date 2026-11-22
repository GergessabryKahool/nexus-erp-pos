-- Additive business modules. No historical sales are rewritten.
INSERT INTO accounts(code,name,account_type) VALUES
 ('SYS-CASH','نقدية الكاشير','ASSET'),('SYS-VAULT','نقدية الخزينة','ASSET'),('SYS-CARD','تحصيلات البطاقات','ASSET'),('SYS-BANK','حساب تسوية البنك','ASSET'),('SYS-WALLET','تحصيلات المحافظ','ASSET'),
 ('SYS-AR','مديونية العملاء','ASSET'),('SYS-AP','مديونية الموردين','LIABILITY'),('SYS-INVENTORY','المخزون','ASSET'),('SYS-GRNI','استلامات غير مفوترة','LIABILITY'),('SYS-CASH-VAR','فروق النقدية','EXPENSE'),
 ('SYS-SALES','إيراد المبيعات','REVENUE'),('SYS-COGS','تكلفة المبيعات','EXPENSE'),('SYS-VAT','ضريبة مبيعات مستحقة','LIABILITY'),('SYS-TIPS','إكراميات مستحقة','LIABILITY'),
 ('SYS-GIFT','التزام بطاقات الهدايا','LIABILITY'),('SYS-PURCHASE-VAR','فروق ومصروفات المشتريات','EXPENSE'),('SYS-SUPPLIER-CREDIT','أرصدة دائنة لدى الموردين','ASSET'),
 ('SYS-STOCK-VAR','فروق الجرد والهالك','EXPENSE'),('SYS-TRANSIT','تسوية مخزون بين المخازن والفروع','ASSET'),('SYS-OPENING','أرصدة افتتاحية','EQUITY'),('SYS-PAYROLL','مصروف الرواتب','EXPENSE'),('SYS-PAYROLL-PAYABLE','رواتب مستحقة','LIABILITY'),('SYS-PAYROLL-DEDUCTIONS','استقطاعات رواتب تحت التسوية','LIABILITY')
ON CONFLICT(code) DO NOTHING;
CREATE UNIQUE INDEX journal_source_once ON journal_entries(reference_type,reference_id) WHERE reference_type IS NOT NULL AND reference_id IS NOT NULL AND status='POSTED';
ALTER TABLE accounts ADD COLUMN system_managed boolean NOT NULL DEFAULT false;
UPDATE accounts SET system_managed=true WHERE code LIKE 'SYS-%';
ALTER TABLE customer_invoices ADD COLUMN credit_total numeric(18,4) NOT NULL DEFAULT 0 CHECK(credit_total>=0);
ALTER TABLE supplier_invoices ADD COLUMN credit_total numeric(18,4) NOT NULL DEFAULT 0 CHECK(credit_total>=0);
ALTER TABLE returns ADD COLUMN credit_total numeric(18,4) NOT NULL DEFAULT 0;
ALTER TABLE returns ADD COLUMN refund_total numeric(18,4) NOT NULL DEFAULT 0;
UPDATE returns SET refund_total=total;
ALTER TABLE pricing_rules ADD COLUMN rounding_step numeric(18,4) NOT NULL DEFAULT 0 CHECK(rounding_step>=0);
ALTER TABLE customers ADD COLUMN marketing_opt_in boolean NOT NULL DEFAULT false;

CREATE TABLE purchase_returns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), return_number text NOT NULL UNIQUE,
 receipt_item_id uuid NOT NULL REFERENCES goods_receipt_items(id), supplier_id uuid NOT NULL REFERENCES suppliers(id),
 warehouse_id uuid NOT NULL REFERENCES warehouses(id), branch_id uuid NOT NULL REFERENCES branches(id),
 quantity numeric(24,6) NOT NULL CHECK(quantity>0), inventory_value numeric(18,4) NOT NULL CHECK(inventory_value>=0),
 credit_amount numeric(18,4) NOT NULL CHECK(credit_amount>=0), notes text, created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE supplier_credit_notes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), supplier_id uuid NOT NULL REFERENCES suppliers(id), branch_id uuid NOT NULL REFERENCES branches(id),
 purchase_return_id uuid NOT NULL UNIQUE REFERENCES purchase_returns(id), invoice_id uuid REFERENCES supplier_invoices(id),
 amount numeric(18,4) NOT NULL, applied_amount numeric(18,4) NOT NULL DEFAULT 0, refunded_amount numeric(18,4) NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(amount>=0 AND applied_amount>=0 AND refunded_amount>=0 AND applied_amount+refunded_amount<=amount)
);
ALTER TABLE bank_reconciliations ADD COLUMN branch_id uuid REFERENCES branches(id);
ALTER TABLE bank_reconciliations ADD COLUMN ledger_balance numeric(18,4);
ALTER TABLE bank_reconciliations ADD COLUMN difference numeric(18,4);
ALTER TABLE bank_reconciliations ADD COLUMN reconciled_at timestamptz;
ALTER TABLE bank_reconciliations ADD COLUMN invalidated_at timestamptz;

CREATE TABLE loyalty_programs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL UNIQUE REFERENCES branches(id),name text NOT NULL,points_per_currency numeric(12,4) NOT NULL DEFAULT 0 CHECK(points_per_currency>=0 AND points_per_currency<=1000),active boolean NOT NULL DEFAULT false);
CREATE TABLE loyalty_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),customer_id uuid NOT NULL REFERENCES customers(id),balance integer NOT NULL DEFAULT 0,lifetime_earned integer NOT NULL DEFAULT 0,UNIQUE(branch_id,customer_id));
CREATE TABLE loyalty_movements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES loyalty_accounts(id),points integer NOT NULL CHECK(points<>0),kind text NOT NULL,reference_id uuid,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(account_id,kind,reference_id));
CREATE TABLE loyalty_rewards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),name text NOT NULL,points_cost integer NOT NULL CHECK(points_cost>0),discount_amount numeric(18,4) NOT NULL CHECK(discount_amount>0),active boolean NOT NULL DEFAULT true);
CREATE TABLE reward_coupons(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),customer_id uuid NOT NULL REFERENCES customers(id),reward_id uuid NOT NULL REFERENCES loyalty_rewards(id),amount numeric(18,4) NOT NULL,points_spent integer NOT NULL,status text NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE','USED','CANCELLED')),sale_id uuid UNIQUE REFERENCES sales(id),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE sales ADD COLUMN loyalty_points integer NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN points_reversed integer NOT NULL DEFAULT 0;
CREATE TABLE gift_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),code_hash text NOT NULL UNIQUE,masked_code text NOT NULL,initial_amount numeric(18,4) NOT NULL CHECK(initial_amount>0),balance numeric(18,4) NOT NULL CHECK(balance>=0),expires_on date,active boolean NOT NULL DEFAULT true,created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gift_card_movements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),gift_card_id uuid NOT NULL REFERENCES gift_cards(id),amount numeric(18,4) NOT NULL CHECK(amount<>0),kind text NOT NULL,reference_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(gift_card_id,kind,reference_id));
ALTER TABLE sale_payments DROP CONSTRAINT sale_payments_method_check;
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_method_check CHECK(method IN ('CASH','CARD','BANK','WALLET','CREDIT','GIFT'));
ALTER TABLE sale_payments ADD COLUMN gift_card_id uuid REFERENCES gift_cards(id);
ALTER TABLE returns DROP CONSTRAINT returns_refund_method_check;
ALTER TABLE returns ADD CONSTRAINT returns_refund_method_check CHECK(refund_method IN ('CASH','CARD','BANK','WALLET','GIFT'));

CREATE TABLE marketing_campaigns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),name text NOT NULL,subject text NOT NULL,body text NOT NULL,group_code text,status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','QUEUED','SENT','PARTIAL')),created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE campaign_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id uuid NOT NULL REFERENCES marketing_campaigns(id),customer_id uuid NOT NULL REFERENCES customers(id),email text NOT NULL,status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENT','FAILED','SKIPPED')),provider_id text,error text,attempts integer NOT NULL DEFAULT 0,sent_at timestamptz,UNIQUE(campaign_id,customer_id));

CREATE TABLE restaurant_modifiers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products(id),name text NOT NULL,price_delta numeric(18,4) NOT NULL DEFAULT 0 CHECK(price_delta>=0),ingredient_product_id uuid REFERENCES products(id),ingredient_unit_id uuid REFERENCES units(id),ingredient_quantity numeric(24,6) NOT NULL DEFAULT 0 CHECK(ingredient_quantity>=0),active boolean NOT NULL DEFAULT true);
ALTER TABLE restaurant_order_items ADD COLUMN tax_rate numeric(8,4) NOT NULL DEFAULT 0;
ALTER TABLE restaurant_order_items ADD COLUMN recipe_snapshot jsonb;
ALTER TABLE restaurant_order_items ADD COLUMN consumed_cost numeric(18,4) NOT NULL DEFAULT 0;
ALTER TABLE restaurant_order_items ADD COLUMN snapshot_version smallint NOT NULL DEFAULT 0;
UPDATE restaurant_order_items i SET tax_rate=CASE WHEN o.subtotal>0 THEN o.tax_total/o.subtotal*100 ELSE 0 END FROM restaurant_orders o WHERE o.id=i.restaurant_order_id;
ALTER TABLE restaurant_orders ADD COLUMN warehouse_id uuid REFERENCES warehouses(id);
ALTER TABLE sales ADD COLUMN restaurant_order_id uuid UNIQUE REFERENCES restaurant_orders(id);
ALTER TABLE sale_items ADD COLUMN recipe_snapshot jsonb;
ALTER TABLE sales ADD COLUMN receipt_settings jsonb NOT NULL DEFAULT '{}';
ALTER TABLE sale_items ADD COLUMN product_name text;
ALTER TABLE sale_items ADD COLUMN sku_snapshot text;
ALTER TABLE sale_items ADD COLUMN unit_name text;
UPDATE sale_items i SET product_name=p.name,sku_snapshot=p.sku,unit_name=u.name FROM products p,units u WHERE p.id=i.product_id AND u.id=i.unit_id;
ALTER TABLE campaign_messages ADD COLUMN first_attempt_at timestamptz;
ALTER TABLE campaign_messages ADD COLUMN payload jsonb;
ALTER TABLE campaign_messages DROP CONSTRAINT campaign_messages_status_check;
ALTER TABLE campaign_messages ADD CONSTRAINT campaign_messages_status_check CHECK(status IN ('PENDING','SENDING','SENT','FAILED','SKIPPED'));
ALTER TABLE campaign_messages ADD COLUMN lease_until timestamptz;
ALTER TABLE campaign_messages ADD COLUMN claim_token uuid;

ALTER TABLE products ADD COLUMN track_batches boolean NOT NULL DEFAULT false;
CREATE TABLE inventory_batches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),warehouse_id uuid NOT NULL REFERENCES warehouses(id),product_id uuid NOT NULL REFERENCES products(id),lot_code text NOT NULL,expires_on date,quantity numeric(24,6) NOT NULL DEFAULT 0 CHECK(quantity>=0),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(warehouse_id,product_id,lot_code));
CREATE TABLE inventory_batch_movements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),movement_id uuid NOT NULL REFERENCES inventory_movements(id),batch_id uuid NOT NULL REFERENCES inventory_batches(id),quantity numeric(24,6) NOT NULL CHECK(quantity<>0));
CREATE TABLE sale_item_batches(sale_item_id uuid NOT NULL REFERENCES sale_items(id),batch_id uuid NOT NULL REFERENCES inventory_batches(id),quantity numeric(24,6) NOT NULL CHECK(quantity>0),returned_quantity numeric(24,6) NOT NULL DEFAULT 0 CHECK(returned_quantity>=0 AND returned_quantity<=quantity),PRIMARY KEY(sale_item_id,batch_id));
ALTER TABLE goods_receipt_items ADD COLUMN batch_id uuid REFERENCES inventory_batches(id);
CREATE TABLE user_preferences(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,value jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now());

-- Opening positions from existing balances; earlier revenue is not invented or replayed.
DO $$ DECLARE b record; j uuid; opening numeric; item record; BEGIN
 FOR b IN SELECT id FROM branches LOOP
  j:=gen_random_uuid();opening:=0;
  INSERT INTO journal_entries(id,entry_number,branch_id,entry_date,status,reference_type,reference_id,memo,posted_at)
   VALUES(j,'OPEN-'||j,b.id,current_date,'POSTED','opening',b.id,'افتتاح أرصدة عند تفعيل دفتر الأستاذ',now());
  FOR item IN
   SELECT 'SYS-INVENTORY' AS code,COALESCE(SUM(ib.quantity*ib.average_cost),0)::numeric(18,4) AS amount FROM inventory_balances ib JOIN warehouses w ON w.id=ib.warehouse_id WHERE w.branch_id=b.id
   UNION ALL SELECT 'SYS-CASH',COALESCE(SUM(s.expected_cash),0) FROM shifts s JOIN cash_registers r ON r.id=s.cash_register_id WHERE r.branch_id=b.id AND s.status='OPEN'
   UNION ALL SELECT 'SYS-AR',COALESCE(SUM(total-paid_total),0) FROM customer_invoices WHERE branch_id=b.id AND status IN ('UNPAID','PARTIAL')
   UNION ALL SELECT 'SYS-AP',-COALESCE(SUM(total-paid_total),0) FROM supplier_invoices WHERE branch_id=b.id AND status IN ('UNPAID','PARTIAL')
  LOOP
   IF item.amount<>0 THEN INSERT INTO journal_lines(journal_entry_id,account_id,debit,credit) SELECT j,id,GREATEST(item.amount,0),GREATEST(-item.amount,0) FROM accounts WHERE code=item.code;opening:=opening+item.amount;END IF;
  END LOOP;
  IF opening<>0 THEN INSERT INTO journal_lines(journal_entry_id,account_id,debit,credit) SELECT j,id,GREATEST(-opening,0),GREATEST(opening,0) FROM accounts WHERE code='SYS-OPENING';END IF;
 END LOOP;
 INSERT INTO settings(key,value) VALUES('ledger_started_at',to_jsonb(now()));
END $$;
