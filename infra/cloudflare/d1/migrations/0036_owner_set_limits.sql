-- Owner-set limits (owner rule 2026-12-13): a limit that only affects the cafe has a default the owner can change. SQLite
-- cannot change a CHECK, so both tables are rebuilt with wider bounds and copied row for row. Nothing references them.
-- loyalty_programs: stamp wait up to 30 days (was 24 hours), cashier daily cap up to 9999 (was 2000) and the new
-- undo_minutes (how long a stamp can be undone, 1 to 120, default 10; was fixed at 10 in domain/loyalty.ts).
-- business_counter_settings: late wait up to 240 minutes (was 60), plus table_waiting_max (orders a table can have waiting
-- at once, 1 to 20, default 3) and phone_gap_minutes (minutes between two orders from one phone, 0 to 30, default 2),
-- both fixed in domain/pager-order-guard.ts until now. The Worker validates the same bounds before it writes.
CREATE TABLE loyalty_programs_0035 (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  stamps_needed INTEGER NOT NULL DEFAULT 8 CHECK (stamps_needed BETWEEN 2 AND 20),
  reward_en TEXT NOT NULL DEFAULT 'A free drink' CHECK (length(reward_en) BETWEEN 1 AND 60),
  reward_ar TEXT NOT NULL DEFAULT 'مشروب مجاني' CHECK (length(reward_ar) BETWEEN 1 AND 60),
  cooldown_minutes INTEGER NOT NULL DEFAULT 30 CHECK (cooldown_minutes BETWEEN 0 AND 43200),
  cashier_daily_cap INTEGER NOT NULL DEFAULT 200 CHECK (cashier_daily_cap BETWEEN 1 AND 9999),
  updated_at TEXT NOT NULL,
  phone_line_mode TEXT NOT NULL DEFAULT 'default' CHECK (phone_line_mode IN ('default','custom','off')),
  phone_line_en TEXT NOT NULL DEFAULT '' CHECK (length(phone_line_en) <= 80),
  phone_line_ar TEXT NOT NULL DEFAULT '' CHECK (length(phone_line_ar) <= 80),
  group_stamps TEXT NOT NULL DEFAULT 'owner' CHECK (group_stamps IN ('owner','members')),
  undo_minutes INTEGER NOT NULL DEFAULT 10 CHECK (undo_minutes BETWEEN 1 AND 120)
);
INSERT INTO loyalty_programs_0035 (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,cashier_daily_cap,updated_at,phone_line_mode,phone_line_en,phone_line_ar,group_stamps)
  SELECT business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,cashier_daily_cap,updated_at,phone_line_mode,phone_line_en,phone_line_ar,group_stamps FROM loyalty_programs;
DROP TABLE loyalty_programs;
ALTER TABLE loyalty_programs_0035 RENAME TO loyalty_programs;

CREATE TABLE business_counter_settings_0035 (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  late_after_minutes INTEGER NOT NULL DEFAULT 5 CHECK (late_after_minutes BETWEEN 1 AND 240),
  updated_at TEXT NOT NULL,
  table_waiting_max INTEGER NOT NULL DEFAULT 3 CHECK (table_waiting_max BETWEEN 1 AND 20),
  phone_gap_minutes INTEGER NOT NULL DEFAULT 2 CHECK (phone_gap_minutes BETWEEN 0 AND 30)
);
INSERT INTO business_counter_settings_0035 (business_id,late_after_minutes,updated_at)
  SELECT business_id,late_after_minutes,updated_at FROM business_counter_settings;
DROP TABLE business_counter_settings;
ALTER TABLE business_counter_settings_0035 RENAME TO business_counter_settings;
