-- Preserve the identifier verified at checkout for invoice reprints.
-- Historical sales have no recorded scan; do not infer one from current products.
-- Some existing local installations received this column outside the runner.
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS device_scan text;
