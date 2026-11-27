-- Keep Phase 2 publication snapshots private until Phase 3 verifies real artifacts.
CREATE TABLE publication_candidates (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  page_id TEXT NOT NULL,
  business_revision INTEGER NOT NULL CHECK (business_revision >= 0),
  page_revision INTEGER NOT NULL CHECK (page_revision >= 0),
  snapshot_json TEXT NOT NULL
    CHECK (json_valid(snapshot_json) AND length(CAST(snapshot_json AS BLOB)) <= 262144),
  status TEXT NOT NULL DEFAULT 'pending_artifacts'
    CHECK (status = 'pending_artifacts'),
  created_by_subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);

CREATE INDEX publication_candidates_page_idx
  ON publication_candidates(page_id, created_at DESC, id DESC);
CREATE INDEX publication_candidates_business_idx
  ON publication_candidates(business_id, created_at DESC);
