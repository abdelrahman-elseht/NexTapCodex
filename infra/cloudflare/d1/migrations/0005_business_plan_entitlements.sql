-- Tier entitlement is product state. The image_plan_limits table and legacy
-- image_plan_tier column remain compatibility data only.
ALTER TABLE businesses ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'T1'
  CHECK (plan_tier IN ('T1','T2','T3','T4'));
UPDATE businesses SET plan_tier = CASE WHEN image_plan_tier = 'synthetic-test' THEN 'T2' ELSE 'T1' END;
