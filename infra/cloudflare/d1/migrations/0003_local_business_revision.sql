ALTER TABLE businesses ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0);
ALTER TABLE businesses ADD COLUMN image_plan_tier TEXT;
CREATE UNIQUE INDEX business_one_main_page ON business_pages(business_id) WHERE page_kind = 'main' AND deleted_at IS NULL;
ALTER TABLE media_assets ADD COLUMN width INTEGER CHECK (width IS NULL OR width > 0);
ALTER TABLE media_assets ADD COLUMN height INTEGER CHECK (height IS NULL OR height > 0);
ALTER TABLE cards ADD COLUMN last_operation_id TEXT;
CREATE TABLE catalog_publications (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES page_catalogs(page_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  snapshot_json TEXT NOT NULL CHECK (length(CAST(snapshot_json AS BLOB)) <= 262144),
  created_at TEXT NOT NULL,
  UNIQUE (page_id, revision)
);

CREATE TABLE page_media_references (
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  media_asset_id TEXT NOT NULL,
  reference_key TEXT NOT NULL CHECK (length(reference_key) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  PRIMARY KEY (page_id, media_asset_id, reference_key),
  FOREIGN KEY (media_asset_id, page_id) REFERENCES media_assets(id, page_id) ON DELETE RESTRICT
);
CREATE INDEX page_media_references_image_idx ON page_media_references(page_id, media_asset_id);
