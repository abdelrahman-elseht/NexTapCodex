ALTER TABLE catalog_products ADD COLUMN image_media_asset_id TEXT
  REFERENCES media_assets(id) ON DELETE RESTRICT;

CREATE INDEX catalog_products_image_media_idx
  ON catalog_products(image_media_asset_id)
  WHERE image_media_asset_id IS NOT NULL;
