-- Serialize production mutations to the shared Pages project. An expired lease
-- remains active until its operation is explicitly reconciled and released.
CREATE TABLE pages_target_lease (
  target_id INTEGER PRIMARY KEY NOT NULL CHECK (target_id = 1),
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  operation_id TEXT,
  lease_owner TEXT,
  lease_expires_at TEXT,
  state TEXT NOT NULL CHECK (state IN ('idle', 'active')),
  acquired_at TEXT,
  updated_at TEXT NOT NULL,
  last_terminal_status TEXT CHECK (last_terminal_status IS NULL OR last_terminal_status IN ('delivered', 'failed', 'reconciled')),
  CHECK (
    (state = 'idle' AND operation_id IS NULL AND lease_owner IS NULL AND lease_expires_at IS NULL)
    OR
    (state = 'active' AND operation_id IS NOT NULL AND lease_owner IS NOT NULL
      AND lease_expires_at IS NOT NULL AND acquired_at IS NOT NULL)
  )
);

INSERT INTO pages_target_lease (target_id, generation, state, updated_at)
VALUES (1, 0, 'idle', '1970-01-01T00:00:00.000Z');

-- This durable queue is consumed by the scheduled-backup runner. It does not
-- authorize direct deletion from Worker-owned R2 buckets.
CREATE TABLE backup_media_prune_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  media_asset_id TEXT NOT NULL,
  replaced_publication_id TEXT NOT NULL,
  replacement_publication_id TEXT NOT NULL,
  expected_media_sha256 TEXT NOT NULL CHECK (length(expected_media_sha256) = 64),
  expected_manifest_json TEXT NOT NULL CHECK (
    json_valid(expected_manifest_json)
    AND length(CAST(expected_manifest_json AS BLOB)) <= 16384
  ),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'leased', 'complete', 'failed')),
  lease_owner TEXT,
  lease_expires_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at TEXT NOT NULL,
  last_attempt_at TEXT,
  last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) <= 120),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (media_asset_id, replaced_publication_id, replacement_publication_id),
  FOREIGN KEY (media_asset_id, replaced_publication_id, replacement_publication_id)
    REFERENCES replacement_media_deletions(media_asset_id, replaced_publication_id, replacement_publication_id)
    ON DELETE RESTRICT,
  CHECK ((state = 'leased') = (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)),
  CHECK ((state = 'complete') = (completed_at IS NOT NULL)),
  CHECK (replaced_publication_id <> replacement_publication_id)
);

CREATE INDEX backup_media_prune_outbox_due_idx
  ON backup_media_prune_outbox(state, next_attempt_at, created_at);
