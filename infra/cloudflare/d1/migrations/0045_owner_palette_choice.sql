-- The owner picks the page colours once, while first building the page (owner decision 2026-12-15); after that only
-- NexTap staff change them from the staff app. owner_palette_chosen_at is set by that one owner pick and never cleared by
-- staff changes, so the owner app shows "contact NexTap" from then on. Palette choice is no longer a tier feature.
ALTER TABLE business_brand_settings ADD COLUMN owner_palette_chosen_at TEXT;
