-- Owns the separate owner identity, invitation, membership, module assignment, and grant contracts.

CREATE TABLE owner_identities (
  id TEXT PRIMARY KEY,
  issuer TEXT NOT NULL CHECK (length(issuer) BETWEEN 1 AND 500),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 500),
  verified_email TEXT NOT NULL CHECK (length(verified_email) BETWEEN 3 AND 320),
  email_key TEXT NOT NULL CHECK (length(email_key) BETWEEN 3 AND 320),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (issuer, subject)
);
CREATE INDEX owner_identities_email_key_idx ON owner_identities(email_key, active);

CREATE TABLE owner_invitations (
  token_digest TEXT PRIMARY KEY CHECK (length(token_digest) = 64),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL CHECK (length(invited_email) BETWEEN 3 AND 320),
  invited_email_key TEXT NOT NULL CHECK (length(invited_email_key) BETWEEN 3 AND 320),
  membership_kind TEXT NOT NULL CHECK (membership_kind IN ('owner','staff')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  redeemed_at TEXT,
  redeemed_by_identity_id TEXT REFERENCES owner_identities(id) ON DELETE RESTRICT,
  redemption_id TEXT UNIQUE,
  CHECK ((redeemed_at IS NULL AND redeemed_by_identity_id IS NULL AND redemption_id IS NULL) OR
         (redeemed_at IS NOT NULL AND redeemed_by_identity_id IS NOT NULL AND redemption_id IS NOT NULL))
);
CREATE INDEX owner_invitations_business_idx ON owner_invitations(business_id, created_at DESC);
CREATE INDEX owner_invitations_expiry_idx ON owner_invitations(expires_at) WHERE redeemed_at IS NULL AND revoked_at IS NULL;

-- Business-wide fence for invitation and membership authority changes, including initial-owner invitations.
CREATE TABLE owner_business_grant_state (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);
INSERT INTO owner_business_grant_state (business_id, revision, updated_at)
SELECT id, 1, created_at FROM businesses;

CREATE TABLE owner_memberships (
  id TEXT PRIMARY KEY,
  identity_id TEXT NOT NULL REFERENCES owner_identities(id) ON DELETE RESTRICT,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  membership_kind TEXT NOT NULL CHECK (membership_kind IN ('owner','staff')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  grant_revision INTEGER NOT NULL DEFAULT 1 CHECK (grant_revision > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (identity_id, business_id),
  UNIQUE (id, business_id)
);
CREATE INDEX owner_memberships_identity_idx ON owner_memberships(identity_id, active, business_id);
CREATE INDEX owner_memberships_business_idx ON owner_memberships(business_id, active);

CREATE TABLE owner_service_settings (
  business_id TEXT PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  grant_revision INTEGER NOT NULL DEFAULT 1 CHECK (grant_revision > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE owner_page_assignment_state (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE owner_page_module_assignments (
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  module_id TEXT NOT NULL CHECK (module_id IN ('profile','catalog','analytics','wifi_leads','schedule')),
  assigned INTEGER NOT NULL CHECK (assigned IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, module_id)
);

CREATE TABLE owner_page_grants (
  membership_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  capability TEXT NOT NULL CHECK (capability IN (
    'page:read','page:edit','page:publish','media:upload',
    'catalog:products_edit','catalog:taxonomy_edit','catalog:offers_edit',
    'tracking:manage','leads:read','leads:export','leads:delete','schedule:manage'
  )),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (membership_id, page_id, capability),
  FOREIGN KEY (membership_id, business_id) REFERENCES owner_memberships(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (page_id, business_id) REFERENCES business_pages(id, business_id) ON DELETE CASCADE
);
CREATE INDEX owner_page_grants_page_idx ON owner_page_grants(business_id, page_id, capability, active);
