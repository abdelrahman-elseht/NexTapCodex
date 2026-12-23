-- Owner sign-in by emailed code (Phase 3 task 4): owners sign in with a one-time code that NexTap emails through Resend,
-- not Cloudflare Access (security/owner-sign-in.ts). owner_sign_in_codes keeps one code per email address, stored only
-- as a SHA-256 digest, with its 10-minute expiry, its wrong tries (at most 5) and how many codes went out in the current
-- hour (at most 5, one a minute). owner_sessions keeps the digest of each signed-in phone's session cookie and the
-- identity claims the code proved; sign-out sets revoked_at. Neither table holds a code or a cookie value.
CREATE TABLE IF NOT EXISTS owner_sign_in_codes (
  email_key TEXT PRIMARY KEY CHECK (length(email_key) BETWEEN 3 AND 320),
  code_digest TEXT NOT NULL CHECK (length(code_digest) = 64),
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  last_sent_at TEXT NOT NULL,
  window_started_at TEXT NOT NULL,
  window_sends INTEGER NOT NULL DEFAULT 1 CHECK (window_sends BETWEEN 0 AND 5)
);
CREATE TABLE IF NOT EXISTS owner_sessions (
  token_digest TEXT PRIMARY KEY CHECK (length(token_digest) = 64),
  issuer TEXT NOT NULL CHECK (length(issuer) BETWEEN 1 AND 500),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 500),
  verified_email TEXT NOT NULL CHECK (length(verified_email) BETWEEN 3 AND 320),
  email_key TEXT NOT NULL CHECK (length(email_key) BETWEEN 3 AND 320),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS owner_sessions_email_key_idx ON owner_sessions(email_key, expires_at);
