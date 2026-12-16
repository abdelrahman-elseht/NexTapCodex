-- A category's own photo for the guest menu's category chip (owner decision 2026-12-16, Job 8 causes B item 6). NULL: no
-- photo; the chip then uses a photo of any product in the category, and only then the lettered fallback. Like
-- catalog_products.image_asset_id it holds a private media asset id of the same page; the save also writes a
-- page_media_references row keyed `catalog:category:<id>`, which keeps the asset and counts toward the page image limit
-- (once, when a product of the page uses the same photo).
ALTER TABLE catalog_categories ADD COLUMN image_asset_id TEXT CHECK (image_asset_id IS NULL OR length(image_asset_id) BETWEEN 1 AND 512);
