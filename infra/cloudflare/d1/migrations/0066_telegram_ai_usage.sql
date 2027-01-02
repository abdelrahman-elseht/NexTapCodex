-- How many AI model calls a cafe's Telegram bot made on its current day (owner, 2027-01), so nobody can run up the bill. One
-- row per business that is written over when the cafe's local date moves on, so the table never grows. Each call adds 1 before it is
-- made; a call refused at the limit is counted too. The limits themselves are in src/bot/ai-limit.ts.
CREATE TABLE telegram_ai_usage (
  business_id TEXT NOT NULL PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  decision_calls INTEGER NOT NULL DEFAULT 0 CHECK (decision_calls >= 0),
  text_calls INTEGER NOT NULL DEFAULT 0 CHECK (text_calls >= 0)
) WITHOUT ROWID;
