-- Canonical business-wide brand settings and durable branch-local timezone.
CREATE TABLE business_brand_settings (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  palette_id TEXT NOT NULL DEFAULT 'olive-ink'
    CHECK (palette_id IN ('olive-ink','terracotta','harbor','berry')),
  logo_media_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  cover_media_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);

INSERT INTO business_brand_settings (business_id, updated_at)
SELECT id, updated_at FROM businesses;

ALTER TABLE business_pages ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Africa/Cairo';
