ALTER TABLE products ADD COLUMN device_details jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE product_device_identifiers (
 product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('SERIAL','IMEI')),
 value text NOT NULL,
 PRIMARY KEY(kind,value), UNIQUE(product_id,kind,value)
);
CREATE INDEX product_device_identifiers_product_idx ON product_device_identifiers(product_id);
INSERT INTO permissions(code,module,name,description) VALUES
 ('salesportal.access','salesportal','صفحة السيلز: إنشاء ومتابعة طلباتي','إنشاء طلبات للبيع ومتابعة طلبات المستخدم فقط') ON CONFLICT(code) DO NOTHING;
ALTER TABLE online_orders ADD COLUMN sales_portal boolean NOT NULL DEFAULT false;
ALTER TABLE online_orders ADD COLUMN delivery_details jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX online_orders_seller_idx ON online_orders(created_by,created_at DESC) WHERE sales_portal;
CREATE TABLE carrier_shipments (
 order_id uuid PRIMARY KEY REFERENCES online_orders(id),
 carrier_code text NOT NULL UNIQUE,
 status_code text, status_text text NOT NULL DEFAULT '',
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 synced_at timestamptz, last_error text, last_attempt_at timestamptz,
 next_sync_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE carrier_status_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES carrier_shipments(order_id),
 status_code text,status_text text NOT NULL,details jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX carrier_status_events_order_idx ON carrier_status_events(order_id,created_at DESC);
CREATE TABLE carrier_locations (
 kind text NOT NULL CHECK(kind IN ('government','area')),parent_id integer NOT NULL DEFAULT 0,
 external_id integer NOT NULL,name text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,parent_id,external_id)
);
