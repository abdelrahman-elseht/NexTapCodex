-- Phase 2 profile sections; preserve all existing rows and ordering.
CREATE TABLE page_sections_phase2 (
  id TEXT PRIMARY KEY NOT NULL,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  section_key TEXT NOT NULL CHECK (length(section_key) BETWEEN 1 AND 40),
  title TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 32767),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  kind TEXT NOT NULL CHECK (kind IN (
    'hero', 'about', 'hours', 'contact', 'quick_actions', 'social', 'payments',
    'links', 'services', 'gallery', 'reviews', 'branch', 'faq', 'testimonials'
  )),
  content_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(content_json) AND length(CAST(content_json AS BLOB)) <= 65536),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, section_key),
  UNIQUE (page_id, position)
);

INSERT INTO page_sections_phase2 (
  id, page_id, section_key, title, position, enabled, kind, content_json, created_at, updated_at
)
SELECT id, page_id, section_key, title, position, enabled, kind, content_json, created_at, updated_at
FROM page_sections;

DROP TABLE page_sections;
ALTER TABLE page_sections_phase2 RENAME TO page_sections;
CREATE INDEX page_sections_order_idx ON page_sections(page_id, position);
