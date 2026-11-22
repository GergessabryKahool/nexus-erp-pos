CREATE TABLE password_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  email_fingerprint text NOT NULL,
  token_hash text UNIQUE,
  expires_at timestamptz,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((token_hash IS NULL AND expires_at IS NULL) OR (token_hash IS NOT NULL AND expires_at IS NOT NULL))
);

CREATE INDEX password_reset_requests_rate_idx
  ON password_reset_requests (email_fingerprint, created_at DESC);

CREATE INDEX password_reset_requests_expiry_idx
  ON password_reset_requests (expires_at)
  WHERE used_at IS NULL AND token_hash IS NOT NULL;
