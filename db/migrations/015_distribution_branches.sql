-- Add the requested branches without renaming or moving existing operating data.
ALTER TABLE warehouses ADD COLUMN is_distribution_center boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX warehouses_one_distribution_center ON warehouses ((true)) WHERE is_distribution_center;

INSERT INTO branches(code,name) VALUES
  ('MAHATTA','محطه'), ('GAMAL','جمال'), ('CENTRAL','مخزن الرئيسي')
ON CONFLICT (code) DO NOTHING;

INSERT INTO warehouses(branch_id,code,name,is_distribution_center)
SELECT id,code,CASE code WHEN 'MAHATTA' THEN 'مخزن محطه' WHEN 'GAMAL' THEN 'مخزن جمال' ELSE 'مخزن الرئيسي' END,code='CENTRAL'
FROM branches WHERE code IN ('MAHATTA','GAMAL','CENTRAL')
ON CONFLICT (branch_id,code) DO NOTHING;

INSERT INTO cash_registers(branch_id,code,name)
SELECT id,'POS-1','خزينة ' || name FROM branches WHERE code IN ('MAHATTA','GAMAL')
ON CONFLICT (branch_id,code) DO NOTHING;
