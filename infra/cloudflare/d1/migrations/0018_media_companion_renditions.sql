-- Photos now keep one stored file per slot (no 1x/2x pair). The renditions table instead links a photo to its companion
-- file, cut from the same upload: a product card photo to its item-window file, and a logo to its larger logo-view file
-- (the tap-to-enlarge view). Development data only: former 2x rendition assets are retired.
UPDATE media_assets SET deleted_at = COALESCE(deleted_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
WHERE id IN (SELECT rendition_asset_id FROM media_asset_renditions);
DROP TABLE media_asset_renditions;
CREATE TABLE media_asset_renditions (
  media_asset_id TEXT PRIMARY KEY REFERENCES media_assets(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('item-window', 'logo-view')),
  rendition_asset_id TEXT NOT NULL UNIQUE REFERENCES media_assets(id) ON DELETE CASCADE,
  CHECK (media_asset_id <> rendition_asset_id)
);
