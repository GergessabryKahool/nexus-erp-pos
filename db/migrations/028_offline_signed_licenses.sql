-- Per-installation signed license state. The private signing key is never stored here.
CREATE TABLE app_license_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  activation_code text CHECK (activation_code IS NULL OR length(activation_code) <= 12000),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  activated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_license_state(singleton) VALUES(true) ON CONFLICT(singleton) DO NOTHING;
