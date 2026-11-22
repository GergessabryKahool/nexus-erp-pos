ALTER TABLE users
  ADD COLUMN avatar_data bytea,
  ADD COLUMN avatar_content_type text,
  ADD COLUMN avatar_updated_at timestamptz,
  ADD CONSTRAINT users_avatar_content_type_check
    CHECK (avatar_content_type IS NULL OR avatar_content_type = 'image/webp'),
  ADD CONSTRAINT users_avatar_size_check
    CHECK (avatar_data IS NULL OR octet_length(avatar_data) <= 2000000),
  ADD CONSTRAINT users_avatar_consistency_check
    CHECK ((avatar_data IS NULL AND avatar_content_type IS NULL AND avatar_updated_at IS NULL)
        OR (avatar_data IS NOT NULL AND avatar_content_type = 'image/webp' AND avatar_updated_at IS NOT NULL));

ALTER TABLE products
  ADD COLUMN image_data bytea,
  ADD COLUMN image_content_type text,
  ADD COLUMN image_updated_at timestamptz,
  ADD CONSTRAINT products_image_content_type_check
    CHECK (image_content_type IS NULL OR image_content_type = 'image/webp'),
  ADD CONSTRAINT products_image_size_check
    CHECK (image_data IS NULL OR octet_length(image_data) <= 2000000),
  ADD CONSTRAINT products_image_consistency_check
    CHECK ((image_data IS NULL AND image_content_type IS NULL AND image_updated_at IS NULL)
        OR (image_data IS NOT NULL AND image_content_type = 'image/webp' AND image_updated_at IS NOT NULL));
