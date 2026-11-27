-- Allow restoration work to claim its own fenced Pages target phase.
CREATE TABLE pages_target_phase_claims_next (
  target_id INTEGER NOT NULL CHECK (target_id = 1),
  fencing_generation INTEGER NOT NULL CHECK (fencing_generation > 0),
  operation_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('preview', 'production', 'compensation')),
  attempt_token TEXT NOT NULL,
  attempt_expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (target_id, fencing_generation, operation_id, phase),
  FOREIGN KEY (target_id) REFERENCES pages_target_lease(target_id) ON DELETE RESTRICT
);
INSERT INTO pages_target_phase_claims_next
  (target_id, fencing_generation, operation_id, phase, attempt_token, attempt_expires_at, updated_at)
SELECT target_id, fencing_generation, operation_id, phase, attempt_token, attempt_expires_at, updated_at
FROM pages_target_phase_claims;
DROP TABLE pages_target_phase_claims;
ALTER TABLE pages_target_phase_claims_next RENAME TO pages_target_phase_claims;
