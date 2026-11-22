INSERT INTO permissions(code,module,name,description)
SELECT code,'backend',name,name FROM (VALUES
 ('backend.view','عرض لوحة الباك إند'),
 ('backend.manage','إدارة حماية لوحة الباك إند'),
 ('backend.maintenance','التحكم في وضع الصيانة'),
 ('backend.users','إدارة المنح المؤقتة للمستخدمين'),
 ('backend.backup','تصدير النسخ الاحتياطية'),
 ('backend.audit','عرض سجل تدقيق الباك إند')
) AS p(code,name) ON CONFLICT(code) DO NOTHING;

CREATE TABLE backend_access_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  password_hash text,
  session_duration_minutes integer NOT NULL DEFAULT 30 CHECK(session_duration_minutes BETWEEN 5 AND 480),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((NOT enabled) OR password_hash IS NOT NULL)
);
INSERT INTO backend_access_settings(singleton) VALUES(true) ON CONFLICT(singleton) DO NOTHING;

CREATE TABLE backend_access_attempts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  failed_attempt_count integer NOT NULL DEFAULT 0 CHECK(failed_attempt_count >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_permission_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id) ON DELETE SET NULL,
  revocation_reason text,
  CHECK(expires_at > starts_at),
  CHECK(length(note) <= 1000),
  CHECK(revocation_reason IS NULL OR length(revocation_reason) <= 1000)
);
CREATE UNIQUE INDEX user_permission_grants_one_open_idx ON user_permission_grants(user_id,permission_id) WHERE revoked_at IS NULL;
CREATE INDEX user_permission_grants_effective_idx ON user_permission_grants(user_id,starts_at,expires_at) WHERE revoked_at IS NULL;
CREATE INDEX user_permission_grants_expiry_idx ON user_permission_grants(expires_at) WHERE revoked_at IS NULL;
