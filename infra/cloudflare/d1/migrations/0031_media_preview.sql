-- A tiny blurred preview of an owner photo (owner-approved 2026-12-12). The owner's browser makes it at upload (about 16 px
-- on the long side, WebP) and sends it as a data URI; the server only checks the string (domain/media-preview.ts) and stores it.
-- The customer page paints it under the photo while the photo downloads. NULL: no preview (older photos, or the browser made none).
ALTER TABLE media_assets ADD COLUMN preview TEXT CHECK (preview IS NULL OR length(preview) <= 1200);
