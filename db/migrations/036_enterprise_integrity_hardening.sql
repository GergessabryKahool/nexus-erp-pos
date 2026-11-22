-- Migration 036: Enterprise Accounting, Wallet, Referential, and Performance Hardening

-- 1. Dedicated system clearing & rounding accounts
INSERT INTO accounts(code, name, account_type, system_managed) VALUES
  ('SYS-ROUNDING', 'فروق تقريب محاسبية', 'EXPENSE', true),
  ('SYS-WALLET-DISPUTED', 'تحويلات محافظ مرفوضة تحت التسوية', 'ASSET', true)
ON CONFLICT(code) DO NOTHING;

-- 2. Deferred double-entry balance trigger on POSTED journal entries
CREATE OR REPLACE FUNCTION assert_balanced_posted_journal(target_entry_id uuid) RETURNS void AS $$
DECLARE
  entry_status text;
  sum_debit numeric(18,4);
  sum_credit numeric(18,4);
  line_count integer;
BEGIN
  IF target_entry_id IS NULL THEN
    RETURN;
  END IF;

  SELECT status INTO entry_status FROM journal_entries WHERE id = target_entry_id;
  IF entry_status = 'POSTED' THEN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
      INTO sum_debit, sum_credit, line_count
    FROM journal_lines
    WHERE journal_entry_id = target_entry_id;

    IF line_count < 2 OR ABS(sum_debit - sum_credit) > 0.0001 THEN
      RAISE EXCEPTION 'Unbalanced or incomplete POSTED journal entry % (lines=%, debit=%, credit=%)',
        target_entry_id, line_count, sum_debit, sum_credit;
    END IF;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION enforce_balanced_posted_journal_entry() RETURNS trigger AS $$
BEGIN
  PERFORM assert_balanced_posted_journal(NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION enforce_balanced_posted_journal_line() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM assert_balanced_posted_journal(OLD.journal_entry_id);
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM assert_balanced_posted_journal(NEW.journal_entry_id);
    IF OLD.journal_entry_id IS DISTINCT FROM NEW.journal_entry_id THEN
      PERFORM assert_balanced_posted_journal(OLD.journal_entry_id);
    END IF;
  ELSE
    PERFORM assert_balanced_posted_journal(NEW.journal_entry_id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_balanced ON journal_entries;
CREATE CONSTRAINT TRIGGER trg_journal_entries_balanced
  AFTER INSERT OR UPDATE OF status ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION enforce_balanced_posted_journal_entry();

DROP TRIGGER IF EXISTS trg_journal_lines_balanced ON journal_lines;
CREATE CONSTRAINT TRIGGER trg_journal_lines_balanced
  AFTER INSERT OR UPDATE OR DELETE ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION enforce_balanced_posted_journal_line();

DROP FUNCTION IF EXISTS enforce_balanced_posted_journal();

-- 3. Immutable append-only audit logs (preserving ON DELETE SET NULL FK cascade on deleted users)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.user_id IS NOT NULL
     AND NEW.user_id IS NULL
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.action IS NOT DISTINCT FROM OLD.action
     AND NEW.entity_type IS NOT DISTINCT FROM OLD.entity_type
     AND NEW.entity_id IS NOT DISTINCT FROM OLD.entity_id
     AND NEW.before_data IS NOT DISTINCT FROM OLD.before_data
     AND NEW.after_data IS NOT DISTINCT FROM OLD.after_data
     AND NEW.request_id IS NOT DISTINCT FROM OLD.request_id
     AND NEW.ip IS NOT DISTINCT FROM OLD.ip
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only and cannot be %', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;
CREATE TRIGGER trg_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- 4. Wallet transfer active-target and active-reference uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS wallet_transfers_active_sale_uidx
  ON wallet_transfers(sale_id)
  WHERE sale_id IS NOT NULL AND status IN ('PENDING', 'CONFIRMED');

CREATE UNIQUE INDEX IF NOT EXISTS wallet_transfers_active_online_uidx
  ON wallet_transfers(online_order_id)
  WHERE online_order_id IS NOT NULL AND status IN ('PENDING', 'CONFIRMED');

CREATE UNIQUE INDEX IF NOT EXISTS wallet_transfers_active_reference_uidx
  ON wallet_transfers(merchant_phone, provider, upper(reference_number))
  WHERE reference_number IS NOT NULL AND status IN ('PENDING', 'CONFIRMED');

-- 5. Case-insensitive external order reference uniqueness & nullable variant_id uniqueness
DROP INDEX IF EXISTS sales_external_order_reference_idx;
CREATE UNIQUE INDEX IF NOT EXISTS sales_external_order_reference_idx
  ON sales(lower(COALESCE(external_platform, '')), lower(external_order_reference))
  WHERE channel = 'ONLINE' AND external_order_reference IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS purchase_order_items_unique_line_idx
  ON purchase_order_items(purchase_order_id, product_id, variant_id) NULLS NOT DISTINCT;

CREATE UNIQUE INDEX IF NOT EXISTS stock_transfer_items_unique_line_idx
  ON stock_transfer_items(transfer_id, product_id, variant_id) NULLS NOT DISTINCT;

-- 6. Financial & operational non-negative CHECK constraints (idempotent)
ALTER TABLE loyalty_accounts DROP CONSTRAINT IF EXISTS loyalty_accounts_balance_nonneg;
ALTER TABLE loyalty_accounts ADD CONSTRAINT loyalty_accounts_balance_nonneg CHECK (balance >= 0 AND lifetime_earned >= 0);

ALTER TABLE shifts DROP CONSTRAINT IF EXISTS shifts_cash_nonneg;
ALTER TABLE shifts ADD CONSTRAINT shifts_cash_nonneg CHECK (opening_cash >= 0 AND expected_cash >= 0 AND (actual_cash IS NULL OR actual_cash >= 0));

ALTER TABLE returns DROP CONSTRAINT IF EXISTS returns_totals_nonneg;
ALTER TABLE returns ADD CONSTRAINT returns_totals_nonneg CHECK (total >= 0 AND credit_total >= 0 AND refund_total >= 0);

ALTER TABLE customer_invoices DROP CONSTRAINT IF EXISTS customer_invoices_settled_le_total;
ALTER TABLE customer_invoices ADD CONSTRAINT customer_invoices_settled_le_total CHECK (paid_total + credit_total <= total + 0.0001);

ALTER TABLE supplier_invoices DROP CONSTRAINT IF EXISTS supplier_invoices_settled_le_total;
ALTER TABLE supplier_invoices ADD CONSTRAINT supplier_invoices_settled_le_total CHECK (paid_total + credit_total <= total + 0.0001);

ALTER TABLE payroll DROP CONSTRAINT IF EXISTS payroll_amounts_nonneg;
ALTER TABLE payroll ADD CONSTRAINT payroll_amounts_nonneg CHECK (gross_pay >= 0 AND deductions >= 0 AND net_pay >= 0 AND deductions <= gross_pay);

-- 7. Protect historical configuration/budget foreign keys with ON DELETE RESTRICT
ALTER TABLE budgets DROP CONSTRAINT IF EXISTS budgets_branch_id_fkey;
ALTER TABLE budgets ADD CONSTRAINT budgets_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT;
ALTER TABLE budgets DROP CONSTRAINT IF EXISTS budgets_account_id_fkey;
ALTER TABLE budgets ADD CONSTRAINT budgets_account_id_fkey FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT;

ALTER TABLE product_prices DROP CONSTRAINT IF EXISTS product_prices_product_id_fkey;
ALTER TABLE product_prices ADD CONSTRAINT product_prices_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE product_prices DROP CONSTRAINT IF EXISTS product_prices_branch_id_fkey;
ALTER TABLE product_prices ADD CONSTRAINT product_prices_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT;

ALTER TABLE pricing_rules DROP CONSTRAINT IF EXISTS pricing_rules_branch_id_fkey;
ALTER TABLE pricing_rules ADD CONSTRAINT pricing_rules_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT;
ALTER TABLE pricing_rules DROP CONSTRAINT IF EXISTS pricing_rules_category_id_fkey;
ALTER TABLE pricing_rules ADD CONSTRAINT pricing_rules_category_id_fkey FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE RESTRICT;

-- 8. Performance indexes on high-traffic reporting and POS joins
CREATE INDEX IF NOT EXISTS journal_lines_entry_idx ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS journal_lines_account_idx ON journal_lines(account_id, journal_entry_id);
CREATE INDEX IF NOT EXISTS journal_entries_branch_status_date_idx ON journal_entries(branch_id, status, entry_date DESC);
CREATE INDEX IF NOT EXISTS sales_branch_status_completed_idx ON sales(branch_id, status, completed_at DESC);
CREATE INDEX IF NOT EXISTS sale_items_sale_idx ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS sale_items_product_idx ON sale_items(product_id);
CREATE INDEX IF NOT EXISTS sale_items_device_scan_idx ON sale_items((upper(trim(device_scan)))) WHERE device_scan IS NOT NULL AND trim(device_scan) <> '';
CREATE INDEX IF NOT EXISTS sale_payments_sale_idx ON sale_payments(sale_id);
CREATE INDEX IF NOT EXISTS return_items_sale_item_idx ON return_items(sale_item_id);
CREATE INDEX IF NOT EXISTS return_items_return_idx ON return_items(return_id);
CREATE INDEX IF NOT EXISTS cash_movements_shift_idx ON cash_movements(shift_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shifts_register_opened_idx ON shifts(cash_register_id, opened_at DESC);
