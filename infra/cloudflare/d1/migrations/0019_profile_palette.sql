ALTER TABLE business_pages
  ADD COLUMN palette_id TEXT NOT NULL DEFAULT 'olive-ink'
  CHECK (palette_id IN ('olive-ink', 'terracotta', 'harbor', 'berry'));
