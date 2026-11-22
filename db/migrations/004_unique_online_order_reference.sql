CREATE UNIQUE INDEX sales_external_order_reference_idx
  ON sales(external_platform, external_order_reference)
  WHERE channel = 'ONLINE' AND external_order_reference IS NOT NULL;
