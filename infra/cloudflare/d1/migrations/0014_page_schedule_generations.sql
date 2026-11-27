CREATE TABLE page_schedule_page_generations (
  page_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  accepted_revision INTEGER NOT NULL CHECK (accepted_revision > 0),
  owner_timezone TEXT NOT NULL CHECK (length(owner_timezone) BETWEEN 1 AND 80),
  baseline_candidate_id TEXT NOT NULL REFERENCES publication_candidates(id) ON DELETE RESTRICT,
  business_revision INTEGER NOT NULL CHECK (business_revision >= 0),
  page_revision INTEGER NOT NULL CHECK (page_revision >= 0),
  draft_revision INTEGER NOT NULL CHECK (draft_revision >= 0),
  grant_revision INTEGER NOT NULL CHECK (grant_revision >= 0),
  assignment_revision INTEGER NOT NULL CHECK (assignment_revision >= 0),
  approved_json TEXT NOT NULL CHECK (json_valid(approved_json)
    AND length(CAST(approved_json AS BLOB)) <= 262144),
  accepted_by_subject TEXT NOT NULL,
  accepted_at TEXT NOT NULL,
  PRIMARY KEY (page_id, business_id, accepted_revision),
  UNIQUE (baseline_candidate_id),
  FOREIGN KEY (page_id, business_id)
    REFERENCES page_schedule_pages(page_id, business_id) ON DELETE RESTRICT
);

CREATE INDEX page_schedule_page_generations_current_idx
  ON page_schedule_page_generations(page_id, business_id, accepted_revision DESC);
