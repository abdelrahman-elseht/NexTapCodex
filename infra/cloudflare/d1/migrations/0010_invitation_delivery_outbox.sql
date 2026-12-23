-- Durable, encrypted invitation delivery events. Token digests remain in owner_invitations.
CREATE TABLE invitation_delivery_outbox (
  event_id TEXT PRIMARY KEY,
  invitation_id TEXT NOT NULL REFERENCES owner_invitations(token_digest) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  encrypted_envelope TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 1 AND 256),
  operation_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','unknown')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  provider_message_id TEXT,
  error_class TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  last_attempt_at TEXT,
  CHECK (status != 'sent' OR provider_message_id IS NOT NULL)
);
CREATE INDEX invitation_delivery_outbox_pending_idx
  ON invitation_delivery_outbox(status, created_at)
  WHERE status IN ('pending','failed');
CREATE INDEX invitation_delivery_outbox_invitation_idx
  ON invitation_delivery_outbox(invitation_id, created_at DESC);
