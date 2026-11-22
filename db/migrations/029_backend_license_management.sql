-- Add database columns for self-contained, backend-managed licensing
ALTER TABLE app_license_state
  ADD COLUMN IF NOT EXISTS enforcement text NOT NULL DEFAULT 'off' CHECK (enforcement IN ('off', 'required')),
  ADD COLUMN IF NOT EXISTS instance_secret text,
  ADD COLUMN IF NOT EXISTS public_key text,
  ADD COLUMN IF NOT EXISTS private_key text;
