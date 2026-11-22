CREATE TABLE customer_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_normalized text NOT NULL UNIQUE,
  verified_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (phone_normalized ~ '^[0-9]{8,15}$')
);

CREATE TABLE customer_otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_normalized text NOT NULL,
  code_hash text NOT NULL,
  request_ip_hash text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_otp_phone_created_idx ON customer_otp_codes(phone_normalized,created_at DESC);
CREATE INDEX customer_otp_ip_created_idx ON customer_otp_codes(request_ip_hash,created_at DESC);

CREATE TABLE customer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_id uuid NOT NULL REFERENCES customer_identities(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_sessions_identity_idx ON customer_sessions(identity_id,expires_at DESC);

CREATE TABLE customer_gift_cards (
  identity_id uuid NOT NULL REFERENCES customer_identities(id) ON DELETE CASCADE,
  gift_card_id uuid NOT NULL REFERENCES gift_cards(id) ON DELETE CASCADE,
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(identity_id,gift_card_id)
);

CREATE TABLE online_order_tracking (
  order_id uuid PRIMARY KEY REFERENCES online_orders(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customer_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 1200),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX customer_reviews_status_created_idx ON customer_reviews(status,created_at DESC);
CREATE INDEX customer_reviews_branch_idx ON customer_reviews(branch_id,created_at DESC);

CREATE TABLE customer_message_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_normalized text NOT NULL,
  message text NOT NULL CHECK (length(message) <= 2000),
  source_type text NOT NULL,
  source_id uuid,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENDING','SENT','FAILED')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX customer_message_outbox_pending_idx ON customer_message_outbox(status,created_at)
  WHERE status IN ('PENDING','FAILED');

ALTER TABLE reservations ADD COLUMN public_token_hash text UNIQUE;
ALTER TABLE reservations ADD COLUMN public_token_ciphertext text;
ALTER TABLE reservations ADD COLUMN public_request_key uuid UNIQUE;
ALTER TABLE reservations ADD COLUMN public_request_ip_hash text;
ALTER TABLE online_orders ADD COLUMN notifications_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE online_orders ADD COLUMN customer_phone_normalized text
  GENERATED ALWAYS AS (regexp_replace(customer_phone,'[^0-9]','','g')) STORED;
CREATE INDEX online_orders_customer_phone_normalized_idx ON online_orders(customer_phone_normalized);

ALTER TABLE customers ADD COLUMN phone_normalized text
  GENERATED ALWAYS AS (regexp_replace(COALESCE(phone,''),'[^0-9]','','g')) STORED;
CREATE INDEX customers_phone_normalized_idx ON customers(phone_normalized) WHERE active;
