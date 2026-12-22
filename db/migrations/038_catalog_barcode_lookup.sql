-- The primary-only unique index cannot serve POS reads of every barcode
-- for a product. Keep the existing uniqueness and add a non-partial lookup.
CREATE INDEX IF NOT EXISTS product_barcodes_product_unit_idx
  ON product_barcodes(product_id, unit_id);
