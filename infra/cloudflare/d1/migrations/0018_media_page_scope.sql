ALTER TABLE media_assets ADD COLUMN owner_page_id TEXT
  REFERENCES business_pages(id) ON DELETE RESTRICT;

CREATE INDEX media_assets_owner_page_idx
  ON media_assets(business_id, owner_page_id)
  WHERE owner_page_id IS NOT NULL;
