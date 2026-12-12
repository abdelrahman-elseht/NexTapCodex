-- Cron claim time (step 4 follow-up, owner-approved 2026-12-12): when a run took a scheduled transition. A run that died
-- after claiming (CPU limit, deploy) leaves the row 'claimed'; once its claim is 15 minutes old the next run takes it again.
-- Rows claimed before this column existed have NULL and count as stale. The publish that completes a transition is
-- conditional on the D1 page pointer, so a second taker cannot publish it twice.
ALTER TABLE page_schedule_work ADD COLUMN claimed_at TEXT;
