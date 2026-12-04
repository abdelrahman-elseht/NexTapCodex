-- Owns immutable catalog artifact metadata and retryable stable-reference activation.

ALTER TABLE catalog_publications ADD COLUMN artifact_key TEXT;
ALTER TABLE catalog_publications ADD COLUMN artifact_sha256 TEXT CHECK (artifact_sha256 IS NULL OR length(artifact_sha256) = 64);
ALTER TABLE catalog_publications ADD COLUMN artifact_bytes INTEGER CHECK (artifact_bytes IS NULL OR artifact_bytes >= 0);

CREATE TABLE catalog_reference_reconciliation (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  artifact_key TEXT NOT NULL,
  artifact_sha256 TEXT NOT NULL CHECK (length(artifact_sha256) = 64),
  artifact_bytes INTEGER NOT NULL CHECK (artifact_bytes >= 0),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) <= 80),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, revision) REFERENCES catalog_publications(page_id, revision) ON DELETE CASCADE
);
CREATE INDEX catalog_reference_reconciliation_updated_idx ON catalog_reference_reconciliation(updated_at);
