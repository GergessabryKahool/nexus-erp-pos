ALTER TABLE products
  ADD COLUMN meat_type text NOT NULL DEFAULT '',
  ADD COLUMN cut_name text NOT NULL DEFAULT '',
  ADD COLUMN origin_country text NOT NULL DEFAULT '',
  ADD COLUMN storage_condition text NOT NULL DEFAULT 'CHILLED' CHECK (storage_condition IN ('FRESH','CHILLED','FROZEN','AMBIENT')),
  ADD COLUMN storage_temp_min numeric(6,2),
  ADD COLUMN storage_temp_max numeric(6,2),
  ADD COLUMN shelf_life_days integer CHECK (shelf_life_days > 0),
  ADD COLUMN expiry_alert_days integer NOT NULL DEFAULT 7 CHECK (expiry_alert_days BETWEEN 0 AND 365),
  ADD COLUMN preferred_supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  ADD CONSTRAINT product_storage_temperature_range CHECK (storage_temp_min IS NULL OR storage_temp_max IS NULL OR storage_temp_min <= storage_temp_max);

CREATE TABLE product_unit_conversions (
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  factor numeric(24,12) NOT NULL CHECK (factor > 0),
  PRIMARY KEY (product_id,unit_id)
);

INSERT INTO units(code,name,dimension,decimal_precision,is_reference) VALUES
  ('kg','كيلوجرام','WEIGHT',3,true), ('g','جرام','WEIGHT',0,false),
  ('tonne','طن','WEIGHT',3,false), ('lb','رطل','WEIGHT',3,false),
  ('pcs','قطعة','COUNT',0,true), ('carton','كرتونة','COUNT',0,false),
  ('tray','طبق','COUNT',0,false), ('bag','كيس','COUNT',0,false),
  ('carcass','ذبيحة','COUNT',0,false), ('half-carcass','نصف ذبيحة','COUNT',0,false)
ON CONFLICT(code) DO NOTHING;

INSERT INTO unit_conversions(from_unit_id,to_unit_id,factor)
SELECT f.id,t.id,v.factor FROM (VALUES ('kg','g',1000::numeric),('tonne','kg',1000::numeric),('lb','kg',0.45359237::numeric)) AS v(source,target,factor)
JOIN units f ON f.code=v.source JOIN units t ON t.code=v.target
WHERE NOT EXISTS (SELECT 1 FROM unit_conversions c WHERE (c.from_unit_id=f.id AND c.to_unit_id=t.id) OR (c.from_unit_id=t.id AND c.to_unit_id=f.id))
ON CONFLICT DO NOTHING;

INSERT INTO product_categories(code,name) VALUES
  ('MEAT-BEEF','لحوم بقري'), ('MEAT-BUFFALO','لحوم جاموسي'), ('MEAT-LAMB','لحوم ضأن'),
  ('MEAT-POULTRY','دواجن'), ('MEAT-OFFAL','أحشاء وكبدة'), ('MEAT-PROCESSED','لحوم مجهزة ومفروم')
ON CONFLICT(code) DO NOTHING;
