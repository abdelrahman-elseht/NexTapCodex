CREATE TABLE media_asset_renditions (
  media_asset_id TEXT PRIMARY KEY REFERENCES media_assets(id) ON DELETE CASCADE,
  density INTEGER NOT NULL CHECK (density = 2),
  rendition_asset_id TEXT NOT NULL UNIQUE REFERENCES media_assets(id) ON DELETE CASCADE,
  CHECK (media_asset_id <> rendition_asset_id)
);
