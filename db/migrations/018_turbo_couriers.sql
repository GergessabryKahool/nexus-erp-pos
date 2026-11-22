ALTER TABLE online_couriers ADD COLUMN provider_code text CHECK(provider_code IS NULL OR provider_code='TURBO');
CREATE UNIQUE INDEX online_couriers_provider_branch ON online_couriers(branch_id,provider_code);
INSERT INTO online_couriers(branch_id,name,phone,provider_code)
SELECT id,'Turbo — شركة الشحن','','TURBO' FROM branches WHERE active
ON CONFLICT(branch_id,provider_code) DO NOTHING;
