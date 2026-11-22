CREATE TABLE device_external_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES products(id),branch_id uuid NOT NULL REFERENCES branches(id),
 imei text NOT NULL CHECK(imei ~ '^[0-9]{15}$'),identity jsonb NOT NULL,
 source text NOT NULL CHECK(source IN ('TELEPHONY','GSMA')),
 result text NOT NULL,
 recording_method text NOT NULL DEFAULT 'MANUAL' CHECK(recording_method='MANUAL'),
 fee_amount numeric(18,4),checked_at timestamptz NOT NULL,
 reference text NOT NULL,notes text NOT NULL,
 created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((source='TELEPHONY' AND result IN ('REGISTERED','FEES_DUE','RESTRICTED','UNKNOWN')) OR (source='GSMA' AND result IN ('NOT_LISTED','LOST_STOLEN','BLOCKED','UNKNOWN'))),
 CHECK((source='TELEPHONY' AND result='FEES_DUE' AND fee_amount IS NOT NULL AND fee_amount>0) OR (result<>'FEES_DUE' AND fee_amount IS NULL))
);
CREATE INDEX device_external_reviews_branch_idx ON device_external_reviews(branch_id,created_at DESC);
CREATE INDEX device_external_reviews_product_idx ON device_external_reviews(product_id,checked_at DESC);
