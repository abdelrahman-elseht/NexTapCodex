-- Staff-managed business palettes and page-scoped business presentation presets.
CREATE TABLE profile_palettes (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 80),
  name_en TEXT NOT NULL CHECK (length(name_en) BETWEEN 1 AND 100),
  name_ar TEXT NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 100),
  primary_color TEXT NOT NULL CHECK (length(primary_color) = 7 AND substr(primary_color, 1, 1) = '#' AND upper(substr(primary_color, 2)) NOT GLOB '*[^0-9A-F]*'),
  secondary_color TEXT NOT NULL CHECK (length(secondary_color) = 7 AND substr(secondary_color, 1, 1) = '#' AND upper(substr(secondary_color, 2)) NOT GLOB '*[^0-9A-F]*'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

INSERT INTO profile_palettes (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by)
VALUES ('default','Default','الافتراضي','#491024','#D7AD58','active',1,'2026-12-06T00:00:00.000Z','system','2026-12-06T00:00:00.000Z','system');

INSERT INTO profile_palettes (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by) VALUES
  ('olive-ink','Olive ink','زيتوني','#3f4a2b','#c8a45d','active',1,'2026-12-06T00:00:00.000Z','migration','2026-12-06T00:00:00.000Z','migration'),
  ('terracotta','Terracotta','طوبي','#a4502f','#e2b07a','active',1,'2026-12-06T00:00:00.000Z','migration','2026-12-06T00:00:00.000Z','migration'),
  ('harbor','Harbor','الميناء','#1f4e6b','#8fc1d4','active',1,'2026-12-06T00:00:00.000Z','migration','2026-12-06T00:00:00.000Z','migration'),
  ('berry','Berry','توتي','#6b1f4a','#e3a1c4','active',1,'2026-12-06T00:00:00.000Z','migration','2026-12-06T00:00:00.000Z','migration');

-- Preserve every palette identifier written by migration 0011 while moving the constraint
-- from its fixed enum to the managed palette table. Unknown historical IDs resolve to default.
INSERT OR IGNORE INTO profile_palettes (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by)
SELECT palette_id, 'Legacy ' || palette_id, 'قديم ' || palette_id, '#491024', '#D7AD58', 'active', 1,
  updated_at, 'migration', updated_at, 'migration' FROM business_brand_settings;

ALTER TABLE business_brand_settings RENAME TO business_brand_settings_0011;
CREATE TABLE business_brand_settings (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  palette_id TEXT DEFAULT 'default' REFERENCES profile_palettes(id) ON DELETE SET NULL,
  logo_media_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  cover_media_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);
INSERT INTO business_brand_settings (business_id,palette_id,logo_media_asset_id,cover_media_asset_id,revision,updated_at)
SELECT business_id,palette_id,logo_media_asset_id,cover_media_asset_id,revision,updated_at FROM business_brand_settings_0011;
DROP TABLE business_brand_settings_0011;

ALTER TABLE business_pages ADD COLUMN business_type_preset_id TEXT NOT NULL DEFAULT 'general';
