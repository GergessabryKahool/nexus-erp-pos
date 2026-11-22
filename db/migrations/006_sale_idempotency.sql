CREATE TABLE sale_idempotency (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL,
  request_hash text NOT NULL,
  sale_id uuid NOT NULL UNIQUE REFERENCES sales(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_key)
);
