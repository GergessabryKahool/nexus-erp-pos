INSERT INTO permissions(code,module,name,description) SELECT code,module,name,name FROM (VALUES
 ('devices.inspect','devices','فحص الأجهزة والصور'),('devices.service','devices','الضمان والصيانة'),
 ('online.shipping','online','إدارة أسعار الشحن واعتماد الاستثناءات'),('online.commissions','online','إدارة عمولات السيلز')) AS p(code,module,name) ON CONFLICT(code) DO NOTHING;
CREATE TABLE device_inspections(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES products(id),branch_id uuid NOT NULL REFERENCES branches(id),
 checks jsonb NOT NULL,notes text NOT NULL,identity jsonb NOT NULL,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX device_inspections_product_idx ON device_inspections(product_id,created_at DESC);
CREATE TABLE device_inspection_photos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),inspection_id uuid NOT NULL REFERENCES device_inspections(id) ON DELETE CASCADE,
 image bytea NOT NULL CHECK(octet_length(image)<=2097152),mime text NOT NULL CHECK(mime='image/jpeg')
);
ALTER TABLE online_order_items ADD COLUMN device_identity jsonb NOT NULL DEFAULT '{}'::jsonb;
UPDATE online_order_items i SET device_identity=p.device_details FROM products p WHERE p.id=i.product_id;
ALTER TABLE online_orders ADD COLUMN shipping_review jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE online_orders ADD COLUMN status_changed_at timestamptz NOT NULL DEFAULT now();
UPDATE online_orders SET status_changed_at=updated_at;
CREATE TABLE device_order_checks(
 order_id uuid NOT NULL REFERENCES online_orders(id),product_id uuid NOT NULL REFERENCES products(id),stage text NOT NULL CHECK(stage IN ('prepare','receive-return')),
 identifier text NOT NULL,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(order_id,product_id,stage)
);
CREATE TABLE shipping_rates(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),government_id integer NOT NULL CHECK(government_id>0),
 area_id integer NOT NULL DEFAULT 0 CHECK(area_id>=0),amount numeric(18,4) NOT NULL CHECK(amount>=0),active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(branch_id,government_id,area_id)
);
CREATE TABLE online_alert_settings(
 branch_id uuid PRIMARY KEY REFERENCES branches(id),draft_hours integer NOT NULL DEFAULT 24 CHECK(draft_hours BETWEEN 1 AND 720),
 prepare_hours integer NOT NULL DEFAULT 48 CHECK(prepare_hours BETWEEN 1 AND 720),shipping_hours integer NOT NULL DEFAULT 72 CHECK(shipping_hours BETWEEN 1 AND 720),
 return_hours integer NOT NULL DEFAULT 48 CHECK(return_hours BETWEEN 1 AND 720),updated_by uuid REFERENCES users(id)
);
CREATE TABLE online_followups(
 order_id uuid PRIMARY KEY REFERENCES online_orders(id),assignee_id uuid NOT NULL REFERENCES users(id),next_at timestamptz NOT NULL,
 notes text NOT NULL,version integer NOT NULL DEFAULT 1,updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE carrier_shipments ADD COLUMN status_changed_at timestamptz NOT NULL DEFAULT now();
UPDATE carrier_shipments SET status_changed_at=COALESCE(synced_at,created_at);
CREATE TABLE sales_commission_rules(
 user_id uuid NOT NULL REFERENCES users(id),branch_id uuid NOT NULL REFERENCES branches(id),mode text NOT NULL CHECK(mode IN ('FIXED','PERCENT')),
 value numeric(18,4) NOT NULL CHECK(value>=0 AND (mode<>'PERCENT' OR value<=100)),active boolean NOT NULL DEFAULT false,
 updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,branch_id)
);
CREATE TABLE sales_commissions(
 order_id uuid PRIMARY KEY REFERENCES online_orders(id),user_id uuid NOT NULL REFERENCES users(id),branch_id uuid NOT NULL REFERENCES branches(id),
 mode text NOT NULL CHECK(mode IN ('FIXED','PERCENT')),rate numeric(18,4) NOT NULL CHECK(rate>=0),expected numeric(18,4) NOT NULL CHECK(expected>=0),
 paid_at timestamptz,paid_by uuid REFERENCES users(id),recovered_at timestamptz,recovered_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE commission_collections(
 transaction_id uuid NOT NULL REFERENCES online_courier_transactions(id),order_id uuid NOT NULL REFERENCES online_orders(id),
 amount numeric(18,4) NOT NULL CHECK(amount>0),created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(transaction_id,order_id)
);
INSERT INTO accounts(code,name,account_type,system_managed) VALUES('SYS-SALES-COMMISSION','عمولات السيلز','EXPENSE',true) ON CONFLICT(code) DO NOTHING;
CREATE TABLE device_warranties(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sale_item_id uuid NOT NULL UNIQUE REFERENCES sale_items(id),product_id uuid NOT NULL REFERENCES products(id),
 branch_id uuid NOT NULL REFERENCES branches(id),identity jsonb NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','VOID')),created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),CHECK(ends_at>starts_at)
);
CREATE TABLE device_service_cases(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),warranty_id uuid NOT NULL REFERENCES device_warranties(id),
 status text NOT NULL DEFAULT 'RECEIVED' CHECK(status IN ('RECEIVED','DIAGNOSED','REPAIRING','READY','HANDED_OVER')),
 complaint text NOT NULL,notes text NOT NULL DEFAULT '',estimate numeric(18,4) NOT NULL DEFAULT 0 CHECK(estimate>=0),
 warranty_covered boolean NOT NULL,version integer NOT NULL DEFAULT 1,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_open_device_service_case ON device_service_cases(warranty_id) WHERE status<>'HANDED_OVER';
CREATE TABLE device_service_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id uuid NOT NULL REFERENCES device_service_cases(id),status text NOT NULL,notes text NOT NULL,
 created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
