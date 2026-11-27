-- Serialize each external Pages side-effect phase within the global target lease.
CREATE TABLE pages_target_phase_claims (
  target_id INTEGER NOT NULL CHECK (target_id = 1),
  fencing_generation INTEGER NOT NULL CHECK (fencing_generation > 0),
  operation_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('preview', 'production')),
  attempt_token TEXT NOT NULL,
  attempt_expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (target_id, fencing_generation, operation_id, phase),
  FOREIGN KEY (target_id) REFERENCES pages_target_lease(target_id) ON DELETE RESTRICT
);
