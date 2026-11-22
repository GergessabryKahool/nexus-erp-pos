-- Migration 035: Device user attribution and subscription metadata
ALTER TABLE authorized_devices
  ADD COLUMN IF NOT EXISTS last_user_username text,
  ADD COLUMN IF NOT EXISTS last_user_display_name text,
  ADD COLUMN IF NOT EXISTS last_user_role text;

CREATE INDEX IF NOT EXISTS idx_authorized_devices_last_user ON authorized_devices(last_user_username);
