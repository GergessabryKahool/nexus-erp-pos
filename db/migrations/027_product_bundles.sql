-- Bundles are sellable parent products whose stock is consumed from components.
-- Existing prepared recipes and historical sale rows keep their old meaning.
ALTER TABLE recipes
  ADD COLUMN kind text NOT NULL DEFAULT 'PREPARED'
    CHECK (kind IN ('PREPARED', 'BUNDLE'));

ALTER TABLE sale_items
  ADD COLUMN bundle_snapshot boolean NOT NULL DEFAULT false;

CREATE INDEX recipes_active_kind_idx ON recipes(kind, product_id) WHERE active;
