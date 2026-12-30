-- Three plans plus Pro (owner, 2026-12-30). plan_pro: 1 when the business has Pro, its own switch beside plan_tier.
-- The plans move once, in one statement, so no business moves twice: the old T2 and T3 are the new T2, the old T4 is the new T3,
-- T1 stays. Every business here today gets Pro, so none loses what it has, while a new one starts without it (DEFAULT 0).
-- The old CHECK still allows T4: changing it would rebuild businesses, which many tables cascade from. The Worker
-- (domain/entitlements.ts) no longer accepts T4.
ALTER TABLE businesses ADD COLUMN plan_pro INTEGER NOT NULL DEFAULT 0 CHECK (plan_pro IN (0,1));
UPDATE businesses SET plan_pro = 1,
  plan_tier = CASE plan_tier WHEN 'T3' THEN 'T2' WHEN 'T4' THEN 'T3' ELSE plan_tier END;
