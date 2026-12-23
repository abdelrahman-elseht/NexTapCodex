-- Owner onboarding wizard: what the owner needs back after a reload, besides the step and the field statuses (owner decision 2026-12-20, found in a real-owner browser run).
-- owner_onboarding_progress.resume_json keeps, per page, the wizard's small view state: the style the owner is looking at (a template id, before the one-time choice), which
-- fields were found in photos (the "from photos" marks), the opening-hours text the AI read that is not a week, and for each upload tile the names and statuses of the photos
-- (never the photos or their content: the originals stay on the owner's phone). The Worker validates it (domain/onboarding-progress.ts: closed keys, closed status words,
-- list and length caps) and the column's own cap keeps a row small. Existing rows read as '{}'.
ALTER TABLE owner_onboarding_progress ADD COLUMN resume_json TEXT NOT NULL DEFAULT '{}' CHECK (length(CAST(resume_json AS BLOB)) <= 8192);
