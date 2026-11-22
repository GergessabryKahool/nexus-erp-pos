INSERT INTO permissions(code,module,name,description)
SELECT code,'support',name,name FROM (VALUES
  ('support.view','مشاهدة تذاكر الفرع'),
  ('support.create','إنشاء تذكرة ومتابعة الطلبات الخاصة'),
  ('support.reply','الرد على التذاكر المسموح بها'),
  ('support.manage','إدارة حالات وأولويات التذاكر'),
  ('support.approve','اعتماد أو رفض التذاكر'),
  ('support.assign','إسناد التذاكر لموظف مختص')
) AS p(code,name)
ON CONFLICT(code) DO UPDATE SET module=EXCLUDED.module,name=EXCLUDED.name,description=EXCLUDED.description;

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 3 AND 160),
  category text NOT NULL CHECK (category IN ('GENERAL','TECHNICAL','ACCESS','SALES','INVENTORY','CUSTOMER','OTHER')),
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL','IMPORTANT','URGENT','CRITICAL')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('PENDING_APPROVAL','OPEN','IN_PROGRESS','WAITING','RESOLVED','CLOSED','REJECTED')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 10 AND 4000),
  requires_approval boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  approval_note text CHECK (approval_note IS NULL OR length(approval_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'PENDING_APPROVAL') = (requires_approval AND approved_at IS NULL)),
  CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);
CREATE INDEX support_tickets_branch_status_updated_idx ON support_tickets(branch_id,status,updated_at DESC);
CREATE INDEX support_tickets_creator_updated_idx ON support_tickets(created_by,updated_at DESC);
CREATE INDEX support_tickets_assignee_updated_idx ON support_tickets(assigned_to,updated_at DESC) WHERE assigned_to IS NOT NULL;

CREATE TABLE support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 4000),
  message_type text NOT NULL DEFAULT 'COMMENT' CHECK (message_type IN ('COMMENT','SYSTEM')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages(ticket_id,created_at,id);

CREATE TABLE support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('CREATED','REPLIED','STATUS_CHANGED','PRIORITY_CHANGED','ASSIGNED','APPROVED','REJECTED')),
  previous_value text,
  next_value text,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ticket_events_ticket_idx ON support_ticket_events(ticket_id,created_at DESC);
