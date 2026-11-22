ALTER TABLE sales
  ADD COLUMN channel text NOT NULL DEFAULT 'POS'
    CHECK (channel IN ('POS', 'ONLINE')),
  ADD COLUMN external_platform text,
  ADD COLUMN external_order_reference text,
  ADD COLUMN tip_total numeric(18,4) NOT NULL DEFAULT 0
    CHECK (tip_total >= 0);

CREATE INDEX sales_channel_completed_idx
  ON sales(channel, completed_at DESC)
  WHERE status IN ('COMPLETED', 'RETURNED');

ALTER TABLE returns
  ADD COLUMN refund_method text NOT NULL DEFAULT 'CASH'
    CHECK (refund_method IN ('CASH', 'CARD', 'BANK', 'WALLET')),
  ADD COLUMN notes text;

CREATE INDEX returns_sale_created_idx ON returns(sale_id, created_at DESC);
