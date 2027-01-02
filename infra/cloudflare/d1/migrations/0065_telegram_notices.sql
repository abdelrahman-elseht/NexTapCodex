-- What the Telegram bot sends without being asked (owner, 2027-01): the daily report now, three alerts next. One row per
-- business and kind: on or off, and when. at_minute is the local minute of the day, weekdays a bit for each day (1 is Sunday,
-- 64 is Saturday; src/bot/notices.ts says which day a time after midnight belongs to). due_at is the next time in UTC, NULL
-- when it is off, when the bot has no linked person, and for orders_stopped while nothing is stopped until turned on. A run moves due_at on before it sends, so two runs never send one twice;
-- attempts counts the tries of one Telegram refused, and last_day is the local day the last report was about or the last alert
-- was sent. One index for every kind: the once-a-minute run asks one query.
CREATE TABLE telegram_notices (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('daily_report','order_waiting','orders_stopped','offer_ending')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  at_minute INTEGER NOT NULL DEFAULT 0 CHECK (at_minute BETWEEN 0 AND 1439),
  weekdays INTEGER NOT NULL DEFAULT 127 CHECK (weekdays BETWEEN 1 AND 127),
  due_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_day TEXT CHECK (last_day IS NULL OR length(last_day) = 10),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (business_id, kind)
) WITHOUT ROWID;
CREATE INDEX telegram_notices_due_idx ON telegram_notices(due_at) WHERE due_at IS NOT NULL;
-- People linked before this get them too. The time is long past, so the first run only works out the real next one.
INSERT INTO telegram_notices (business_id,kind,due_at,updated_at)
  SELECT l.business_id,k.value,'2026-01-01T00:00:00.000Z',l.linked_at FROM telegram_bot_links l, json_each('["daily_report","orders_stopped","offer_ending"]') k;
