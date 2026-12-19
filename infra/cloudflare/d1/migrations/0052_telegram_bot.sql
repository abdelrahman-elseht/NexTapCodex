-- Telegram operations bot (AI design 2026-12-19, workers/phase1-foundation/src/bot). One person per business runs the bot:
-- the owner, or one collaborator the owner hands it to. telegram_bot_links holds that one link (business_id is the key,
-- so a new link replaces the old one); the Telegram account can be linked to one business at a time. The person acts on
-- one page with the same grants and tier limits as the owner app, checked on every command, and a membership that is no
-- longer active closes the link. telegram_link_codes holds the SHA-256 digest of a one-use code (16 random bytes,
-- base64url) that the owner app makes for t.me/<bot>?start=<code>; it expires after 10 minutes. telegram_updates keeps
-- each Telegram update_id seen, so a redelivered update runs once; the cron prunes rows older than two days.
CREATE TABLE IF NOT EXISTS telegram_bot_links (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES owner_memberships(id) ON DELETE CASCADE,
  identity_id TEXT NOT NULL REFERENCES owner_identities(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL UNIQUE CHECK (length(telegram_user_id) BETWEEN 1 AND 20),
  telegram_chat_id TEXT NOT NULL CHECK (length(telegram_chat_id) BETWEEN 1 AND 20),
  linked_by TEXT NOT NULL,
  linked_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS telegram_link_codes (
  code_hash TEXT PRIMARY KEY CHECK (length(code_hash) = 64),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES owner_memberships(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS telegram_link_codes_business_idx ON telegram_link_codes(business_id);

CREATE TABLE IF NOT EXISTS telegram_updates (
  update_id INTEGER PRIMARY KEY,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS telegram_updates_received_idx ON telegram_updates(received_at);

-- The bot's short conversation state per business (the request being built, its buttons, voice notes it could not
-- understand in a row, requests waiting their turn): JSON of at most 8 KB, replaced on every message, cleared after an
-- hour of silence (the cron). No message text is kept beyond what the open request needs.
CREATE TABLE IF NOT EXISTS telegram_bot_sessions (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL CHECK (length(CAST(state_json AS BLOB)) <= 8192),
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

-- The bot's publish queue (AI design: batched publishing). A confirmed menu change asks for a publish; the first ask
-- sets due_at two minutes ahead and later asks join it, so one publish carries them all. The once-a-minute cron (or the
-- person's "publish now") publishes due rows from the live data and skips a page whose catalog has nothing new.
-- publishes_day / publishes_count count the page's bot publishes on its local day: past 50 the window grows to 10
-- minutes and past 100 to 30, and publishing never stops. A failed publish keeps the change, retries twice, then tells
-- the person (notified_at) with a "try again" button. bot_revision is the catalog draft revision the bot's own waiting
-- changes left: a draft at that revision holds no app edits, so the next bot change does not ask about them.
CREATE TABLE IF NOT EXISTS bot_publish_queue (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  due_at TEXT,
  requested_by TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 80),
  notified_at TEXT,
  publishes_day TEXT,
  publishes_count INTEGER NOT NULL DEFAULT 0 CHECK (publishes_count >= 0),
  bot_revision INTEGER,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS bot_publish_queue_due_idx ON bot_publish_queue(due_at) WHERE due_at IS NOT NULL;
