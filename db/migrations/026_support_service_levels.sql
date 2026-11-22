ALTER TABLE support_tickets
  ADD COLUMN due_at timestamptz,
  ADD COLUMN first_response_at timestamptz,
  ADD COLUMN resolved_at timestamptz;

UPDATE support_tickets
SET due_at=created_at + CASE priority
  WHEN 'CRITICAL' THEN interval '1 hour'
  WHEN 'URGENT' THEN interval '4 hours'
  WHEN 'IMPORTANT' THEN interval '24 hours'
  ELSE interval '72 hours'
END;

ALTER TABLE support_tickets ALTER COLUMN due_at SET NOT NULL;
CREATE INDEX support_tickets_sla_due_idx ON support_tickets(branch_id,due_at) WHERE status NOT IN ('RESOLVED','CLOSED','REJECTED');
