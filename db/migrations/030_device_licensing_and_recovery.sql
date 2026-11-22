-- Migration 030: Device-level licensing, terminal registration, and secure recovery key

CREATE TABLE IF NOT EXISTS authorized_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_fingerprint text NOT NULL UNIQUE,
  device_name text NOT NULL DEFAULT 'جهاز جديد',
  browser text,
  os text,
  ip_address text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'blocked')),
  duration_days integer NOT NULL DEFAULT 365,
  activated_at timestamptz,
  expires_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_authorized_devices_fingerprint ON authorized_devices(device_fingerprint);
CREATE INDEX IF NOT EXISTS idx_authorized_devices_status ON authorized_devices(status);

-- Add device enforcement mode and master recovery key to app_license_state
ALTER TABLE app_license_state
  ADD COLUMN IF NOT EXISTS device_enforcement text NOT NULL DEFAULT 'required' CHECK (device_enforcement IN ('off', 'required')),
  ADD COLUMN IF NOT EXISTS master_recovery_key text;
