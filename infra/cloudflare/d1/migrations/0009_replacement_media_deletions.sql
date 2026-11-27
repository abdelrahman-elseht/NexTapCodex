-- Preserve auditable replacement-cleanup evidence after source metadata is removed.
CREATE TABLE replacement_media_deletions (
  media_asset_id TEXT NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  replaced_publication_id TEXT NOT NULL,
  replacement_publication_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason = 'approved_replacement'),
  approved_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (media_asset_id, replaced_publication_id, replacement_publication_id),
  CHECK (replaced_publication_id <> replacement_publication_id)
);

CREATE INDEX replacement_media_deletions_media_idx
  ON replacement_media_deletions(media_asset_id, deleted_at);
CREATE INDEX replacement_media_deletions_replaced_publication_idx
  ON replacement_media_deletions(replaced_publication_id, replacement_publication_id);
