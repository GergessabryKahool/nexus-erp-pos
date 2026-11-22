INSERT INTO permissions(code,module,name,description)
SELECT code,'online',name,name FROM (VALUES
 ('online.view','صلاحيات الأونلاين — فتح القسم وعرض الطلبات'),
 ('online.create','إنشاء وتعديل طلبات الأونلاين'), ('online.import','استيراد طلبات الأونلاين'),
 ('online.prepare','تأكيد وتجهيز الطلبات'), ('online.dispatch','تسليم وإلغاء تسليم المندوب'),
 ('online.deliver','تأكيد تسليم العميل'), ('online.return','استلام المرتجعات والاستبدال'),
 ('online.finance','تحصيل وتسوية عهدة المندوب'), ('online.couriers','إدارة المندوبين'),
 ('online.print','طباعة الطلبات والباركود')) AS p(code,name) ON CONFLICT(code) DO NOTHING;

INSERT INTO accounts(code,name,account_type,system_managed) VALUES
 ('SYS-COURIER','عهد وتحصيلات المندوبين','ASSET',true),
 ('SYS-ONLINE-STOCK','بضاعة الأونلاين مع المندوبين','ASSET',true),
 ('SYS-SHIPPING','إيراد التوصيل','REVENUE',true),
 ('SYS-DELIVERY-EXPENSE','مصروفات وتسويات التوصيل','EXPENSE',true)
ON CONFLICT(code) DO NOTHING;
ALTER TABLE sale_payments DROP CONSTRAINT sale_payments_method_check;
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_method_check CHECK(method IN ('CASH','CARD','BANK','WALLET','CREDIT','GIFT','COURIER'));
ALTER TABLE sales ADD COLUMN shipping_total numeric(18,4) NOT NULL DEFAULT 0 CHECK(shipping_total>=0);

CREATE TABLE online_couriers(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),branch_id uuid NOT NULL REFERENCES branches(id),
 name text NOT NULL,phone text NOT NULL DEFAULT '',active boolean NOT NULL DEFAULT true,
 balance numeric(18,4) NOT NULL DEFAULT 0 CHECK(balance>=0),
 created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX online_couriers_branch_idx ON online_couriers(branch_id,active);
CREATE TABLE online_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_number text NOT NULL UNIQUE DEFAULT ('ON-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16))),
 branch_id uuid NOT NULL REFERENCES branches(id),warehouse_id uuid NOT NULL REFERENCES warehouses(id),
 platform text NOT NULL DEFAULT 'MANUAL',external_reference text,
 customer_name text NOT NULL,customer_phone text NOT NULL,address text NOT NULL DEFAULT '',
 delivery_mode text NOT NULL CHECK(delivery_mode IN ('DELIVERY','PICKUP')),
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','CONFIRMED','PREPARED','ASSIGNED','OUT_FOR_DELIVERY','DELIVERED','RETURN_PENDING','RETURNED','CANCELLED')),
 courier_id uuid REFERENCES online_couriers(id),sale_id uuid UNIQUE REFERENCES sales(id),
 exchange_for_id uuid REFERENCES online_orders(id),
 subtotal numeric(18,4) NOT NULL DEFAULT 0 CHECK(subtotal>=0),tax_total numeric(18,4) NOT NULL DEFAULT 0 CHECK(tax_total>=0),
 shipping_total numeric(18,4) NOT NULL DEFAULT 0 CHECK(shipping_total>=0),total numeric(18,4) NOT NULL DEFAULT 0 CHECK(total>=0),
 stock_value numeric(18,4) NOT NULL DEFAULT 0 CHECK(stock_value>=0),notes text NOT NULL DEFAULT '',
 version integer NOT NULL DEFAULT 1,created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX online_order_external_once ON online_orders(lower(platform),lower(external_reference)) WHERE external_reference IS NOT NULL;
CREATE INDEX online_orders_branch_status_idx ON online_orders(branch_id,status,created_at DESC);
CREATE INDEX online_orders_courier_idx ON online_orders(courier_id,status);
CREATE TABLE online_order_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
 product_id uuid NOT NULL REFERENCES products(id),unit_id uuid NOT NULL REFERENCES units(id),
 product_name text NOT NULL,sku text NOT NULL,unit_name text NOT NULL,
 quantity numeric(24,6) NOT NULL CHECK(quantity>0),base_quantity numeric(24,6) NOT NULL CHECK(base_quantity>0),
 unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),unit_cost numeric(18,4) NOT NULL CHECK(unit_cost>=0),
 tax_rate numeric(8,4) NOT NULL CHECK(tax_rate BETWEEN 0 AND 100),line_total numeric(18,4) NOT NULL CHECK(line_total>=0),
 UNIQUE(order_id,product_id)
);
CREATE INDEX online_order_items_order_idx ON online_order_items(order_id);
CREATE TABLE online_order_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES online_orders(id),
 action text NOT NULL,from_status text,to_status text,notes text NOT NULL DEFAULT '',
 created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX online_order_events_order_idx ON online_order_events(order_id,created_at);
CREATE TABLE online_courier_transactions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),courier_id uuid NOT NULL REFERENCES online_couriers(id),
 branch_id uuid NOT NULL REFERENCES branches(id),order_id uuid REFERENCES online_orders(id),
 kind text NOT NULL CHECK(kind IN ('DELIVERY','COLLECTION','ADVANCE','DEDUCTION','EXPENSE')),
 amount numeric(18,4) NOT NULL CHECK(amount>0),balance_after numeric(18,4) NOT NULL CHECK(balance_after>=0),
 notes text NOT NULL DEFAULT '',created_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX online_courier_delivery_once ON online_courier_transactions(order_id) WHERE kind='DELIVERY';
CREATE INDEX online_courier_transactions_courier_idx ON online_courier_transactions(courier_id,created_at DESC);
