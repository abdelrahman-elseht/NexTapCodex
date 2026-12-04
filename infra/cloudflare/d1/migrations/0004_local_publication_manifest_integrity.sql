ALTER TABLE page_publications ADD COLUMN manifest_key TEXT;
ALTER TABLE page_publications ADD COLUMN manifest_sha256 TEXT CHECK (manifest_sha256 IS NULL OR length(manifest_sha256) = 64);
ALTER TABLE page_publications ADD COLUMN manifest_bytes INTEGER CHECK (manifest_bytes IS NULL OR manifest_bytes >= 0);
ALTER TABLE page_publications ADD COLUMN catalog_revision INTEGER NOT NULL DEFAULT 0 CHECK (catalog_revision >= 0);
CREATE TABLE image_plan_limits (
  tier TEXT PRIMARY KEY CHECK (length(tier) BETWEEN 1 AND 100),
  count_limit INTEGER NOT NULL CHECK (count_limit > 0)
);
INSERT INTO image_plan_limits (tier, count_limit)
SELECT image_plan_tier, 3 FROM businesses WHERE image_plan_tier = 'synthetic-test';

CREATE TABLE staff_business_grants (
  subject TEXT NOT NULL REFERENCES staff_identities(subject) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (subject, business_id)
);
CREATE INDEX staff_business_grants_business_idx ON staff_business_grants(business_id, subject);

CREATE TABLE takedown_events (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('takedown','restore')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL
);
CREATE INDEX takedown_events_page_idx ON takedown_events(page_id, created_at DESC);
