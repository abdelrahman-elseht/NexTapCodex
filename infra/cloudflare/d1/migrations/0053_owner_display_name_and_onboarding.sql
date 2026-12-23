-- AI-first owner onboarding wizard (owner decisions 2026-12-20, workers/phase1-foundation/src/domain/onboarding-progress.ts).
-- owner_identities.display_name is what the owner typed on the welcome step ("what should we call you?"): NULL until they do,
-- 1 to 60 characters, validated by the Worker (domain/owner-display-name.ts). owner_onboarding_progress keeps where the owner
-- stopped in the wizard, one row per page, so they can leave and resume at the same step: the step (every step can be skipped,
-- `skipped_json` lists the skipped ones), the status of each prefilled field (ok / unsure / empty, never the values: those
-- live in the page draft) and completed_at, set only when the owner reaches `done`. Publishing is not a step of its own state:
-- the page's live publication says whether it was published.
ALTER TABLE owner_identities ADD COLUMN display_name TEXT CHECK (display_name IS NULL OR length(display_name) BETWEEN 1 AND 60);

CREATE TABLE IF NOT EXISTS owner_onboarding_progress (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  step TEXT NOT NULL CHECK (step IN ('welcome','page','quick','services','home_check','menu','media','catalog_check','options','offers','cart','final_check','publish','done')),
  fields_json TEXT NOT NULL DEFAULT '{}' CHECK (length(CAST(fields_json AS BLOB)) <= 2048),
  skipped_json TEXT NOT NULL DEFAULT '[]' CHECK (length(CAST(skipped_json AS BLOB)) <= 256),
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (business_id, page_id),
  FOREIGN KEY (page_id, business_id) REFERENCES business_pages(id, business_id) ON DELETE CASCADE
) WITHOUT ROWID;
