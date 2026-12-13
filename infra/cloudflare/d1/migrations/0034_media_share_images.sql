-- A JPEG "share" copy of a cover or logo photo for link previews (owner-approved 2026-12-13): WhatsApp shows no AVIF or WebP
-- preview. The owner's browser makes it at upload (cover 1200x630, logo 600x600, at most 150 KiB) and sends it with the photo;
-- the Worker only checks it (JPEG signature, exact size, byte cap) and stores it as a private asset. Publication copies it
-- with the photo and the page's og:image uses it. One share file per photo; no row for older photos or a browser that
-- made none. A separate table because media_asset_renditions allows one companion per photo and the logo already has one.
CREATE TABLE media_asset_share_images (
  media_asset_id TEXT PRIMARY KEY REFERENCES media_assets(id) ON DELETE CASCADE,
  share_asset_id TEXT NOT NULL UNIQUE REFERENCES media_assets(id) ON DELETE CASCADE,
  CHECK (media_asset_id <> share_asset_id)
);
