CREATE TABLE auth_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX auth_sessions_user_active_idx ON auth_sessions(user_id, expires_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions(expires_at);
CREATE INDEX reservations_phone_created_idx ON reservations(guest_phone, created_at DESC);

CREATE TABLE request_rate_limits (
  scope text NOT NULL CHECK (length(scope) BETWEEN 1 AND 64),
  subject_hash text NOT NULL CHECK (subject_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, subject_hash)
);
CREATE INDEX request_rate_limits_updated_idx ON request_rate_limits(updated_at);

-- Existing process-local rate counters are intentionally not migrated. These
-- records contain hashed identifiers and are cleaned opportunistically by the
-- application after they have been inactive for 30 days.
