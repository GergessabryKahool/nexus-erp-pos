CREATE TABLE support_ticket_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES support_ticket_messages(id) ON DELETE CASCADE,
  original_name text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 120),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp','application/pdf')),
  file_size integer NOT NULL CHECK (file_size BETWEEN 1 AND 5242880),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  file_data bytea NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (octet_length(file_data)=file_size)
);
CREATE INDEX support_ticket_attachments_message_idx ON support_ticket_attachments(message_id,created_at,id);
CREATE INDEX support_ticket_attachments_ticket_idx ON support_ticket_attachments(ticket_id,created_at DESC);
