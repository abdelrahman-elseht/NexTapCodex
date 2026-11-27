-- Accepted schedule transitions retain their immutable publication candidate and
-- can be retried safely by the UTC Cron consumer.
ALTER TABLE page_schedule_work ADD COLUMN candidate_id TEXT
  REFERENCES publication_candidates(id) ON DELETE RESTRICT;
ALTER TABLE business_pages ADD COLUMN owner_timezone TEXT
  CHECK (owner_timezone IS NULL OR length(owner_timezone) BETWEEN 1 AND 80);
ALTER TABLE page_schedule_work ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'
  CHECK (priority IN ('takedown', 'deactivation', 'normal'));
ALTER TABLE page_schedule_work ADD COLUMN lease_owner TEXT;
ALTER TABLE page_schedule_work ADD COLUMN lease_expires_at TEXT;
ALTER TABLE page_schedule_work ADD COLUMN claim_token TEXT;
ALTER TABLE page_schedule_work ADD COLUMN accepted_schedule_revision INTEGER NOT NULL DEFAULT 0
  CHECK (accepted_schedule_revision >= 0);

CREATE TABLE page_schedule_pages (
  page_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  accepted_revision INTEGER NOT NULL DEFAULT 0 CHECK (accepted_revision >= 0),
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, business_id),
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);

CREATE TABLE page_schedule_generations (
  schedule_id TEXT NOT NULL REFERENCES page_schedule_jobs(id) ON DELETE RESTRICT,
  generation INTEGER NOT NULL CHECK (generation > 0),
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  owner_timezone TEXT NOT NULL CHECK (length(owner_timezone) BETWEEN 1 AND 80),
  candidate_id TEXT REFERENCES publication_candidates(id) ON DELETE RESTRICT,
  accepted_schedule_revision INTEGER NOT NULL CHECK (accepted_schedule_revision > 0),
  approved_json TEXT NOT NULL CHECK (json_valid(approved_json)
    AND length(CAST(approved_json AS BLOB)) <= 65536),
  accepted_at TEXT NOT NULL,
  accepted_by_subject TEXT NOT NULL,
  PRIMARY KEY (schedule_id, generation),
  UNIQUE (schedule_id, generation, business_id, page_id, accepted_schedule_revision),
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (page_id, business_id)
    REFERENCES page_schedule_pages(page_id, business_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX page_schedule_generations_scope_revision_key
  ON page_schedule_generations(schedule_id, generation, business_id, page_id, accepted_schedule_revision);
CREATE INDEX page_schedule_generations_page_revision_idx
  ON page_schedule_generations(page_id, accepted_schedule_revision, schedule_id, generation);

CREATE TABLE page_schedule_drafts (
  schedule_id TEXT PRIMARY KEY NOT NULL REFERENCES page_schedule_jobs(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  draft_json TEXT NOT NULL CHECK (json_valid(draft_json)
    AND length(CAST(draft_json AS BLOB)) <= 65536),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

UPDATE page_schedule_work
SET state = 'pending'
WHERE state = 'claimed';

CREATE INDEX page_schedule_work_claim_idx
  ON page_schedule_work(state, priority, due_at_utc, lease_expires_at);

CREATE TRIGGER page_schedule_work_claim_consistency_insert
BEFORE INSERT ON page_schedule_work
WHEN (NEW.state = 'claimed') <> (NEW.lease_owner IS NOT NULL
  AND NEW.lease_expires_at IS NOT NULL AND NEW.claim_token IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'page_schedule_work_claim_inconsistent');
END;

CREATE TRIGGER page_schedule_work_claim_consistency_update
BEFORE UPDATE OF state, lease_owner, lease_expires_at, claim_token ON page_schedule_work
WHEN (NEW.state = 'claimed') <> (NEW.lease_owner IS NOT NULL
  AND NEW.lease_expires_at IS NOT NULL AND NEW.claim_token IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'page_schedule_work_claim_inconsistent');
END;
