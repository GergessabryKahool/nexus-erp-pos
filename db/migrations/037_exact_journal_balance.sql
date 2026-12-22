-- Reuse the deferred triggers installed by 036. Application rounding is posted
-- as a journal line, so the persisted NUMERIC amounts must balance exactly.
-- Do not rewrite any historical entries.
CREATE OR REPLACE FUNCTION assert_balanced_posted_journal(target_entry_id uuid) RETURNS void AS $$
DECLARE
  sum_debit numeric;
  sum_credit numeric;
  line_count bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM journal_entries WHERE id = target_entry_id AND status = 'POSTED') THEN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
      INTO sum_debit, sum_credit, line_count
      FROM journal_lines WHERE journal_entry_id = target_entry_id;
    IF line_count < 2 OR sum_debit <> sum_credit THEN
      RAISE EXCEPTION 'Unbalanced or incomplete POSTED journal entry % (lines=%, debit=%, credit=%)',
        target_entry_id, line_count, sum_debit, sum_credit;
    END IF;
  END IF;
END;
$$ LANGUAGE plpgsql;
