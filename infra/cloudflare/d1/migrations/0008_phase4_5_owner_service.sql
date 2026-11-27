-- Phase 4.5 owner-service records are additive. Existing staff and publication
-- tables remain valid for Workers that do not read these records.

CREATE TABLE owner_identities (
  id TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL CHECK (length(issuer) BETWEEN 1 AND 255),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  email_key TEXT NOT NULL CHECK (length(email_key) BETWEEN 3 AND 320),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (issuer, subject)
);
CREATE INDEX owner_identities_email_idx ON owner_identities(email_key, active);

CREATE TABLE owner_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  email_key TEXT NOT NULL CHECK (length(email_key) BETWEEN 3 AND 320),
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  token_sha256 TEXT NOT NULL UNIQUE CHECK (length(token_sha256) = 64),
  invited_by_subject TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  redeemed_identity_id TEXT REFERENCES owner_identities(id) ON DELETE RESTRICT,
  redeemed_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  CHECK ((redeemed_identity_id IS NULL) = (redeemed_at IS NULL))
);
CREATE INDEX owner_invitations_pending_email_idx
  ON owner_invitations(business_id, email_key, expires_at)
  WHERE redeemed_at IS NULL AND revoked_at IS NULL;
CREATE UNIQUE INDEX owner_invitations_one_pending_scope_idx
  ON owner_invitations(business_id, email_key, role)
  WHERE redeemed_at IS NULL AND revoked_at IS NULL;

CREATE TABLE owner_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  identity_id TEXT NOT NULL REFERENCES owner_identities(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (business_id, identity_id),
  UNIQUE (id, business_id)
);
CREATE INDEX owner_memberships_identity_idx ON owner_memberships(identity_id, active);
CREATE INDEX owner_memberships_business_role_idx ON owner_memberships(business_id, role, active);

CREATE TABLE owner_service_settings (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  grant_revision INTEGER NOT NULL DEFAULT 0 CHECK (grant_revision >= 0),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE owner_page_grants (
  membership_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  capability TEXT NOT NULL CHECK (capability IN (
    'page:read', 'page:preview', 'page:reorder', 'page:publish', 'media:upload',
    'profile:details_edit', 'links:edit', 'contact:edit', 'payments:edit',
    'gallery:edit', 'faq:edit', 'testimonials:edit', 'services:edit',
    'featured_items:edit', 'branches:edit', 'reviews:edit', 'hours:weekly_edit',
    'hours:override_edit', 'hours:emergency_manage', 'announcements:edit',
    'catalog:products_edit', 'catalog:taxonomy_edit', 'catalog:offers_edit'
  )),
  granted_by_subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (membership_id, page_id, capability),
  FOREIGN KEY (membership_id, business_id)
    REFERENCES owner_memberships(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);
CREATE INDEX owner_page_grants_page_capability_idx
  ON owner_page_grants(page_id, capability, membership_id);

CREATE TABLE page_module_assignments (
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  module_id TEXT NOT NULL CHECK (length(module_id) BETWEEN 1 AND 80),
  assigned INTEGER NOT NULL DEFAULT 0 CHECK (assigned IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  limits_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(limits_json) AND length(CAST(limits_json AS BLOB)) <= 4096),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, module_id),
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);
CREATE INDEX page_module_assignments_business_idx
  ON page_module_assignments(business_id, module_id, assigned);

CREATE TABLE page_assignment_revisions (
  page_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);

CREATE TABLE owner_page_drafts (
  page_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  content_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(content_json) AND length(CAST(content_json AS BLOB)) <= 524288),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);

CREATE TABLE page_schedule_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  schedule_type TEXT NOT NULL CHECK (schedule_type IN (
    'weekly_hours', 'availability_override', 'announcement', 'offer'
  )),
  state TEXT NOT NULL CHECK (state IN ('draft', 'scheduled', 'live', 'ended', 'cancelled')),
  generation INTEGER NOT NULL DEFAULT 1 CHECK (generation > 0),
  timezone TEXT NOT NULL CHECK (length(timezone) BETWEEN 1 AND 80),
  all_day INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1)),
  starts_local TEXT,
  starts_offset_minutes INTEGER CHECK (starts_offset_minutes BETWEEN -840 AND 840),
  starts_at_utc TEXT,
  ends_local TEXT,
  ends_offset_minutes INTEGER CHECK (ends_offset_minutes BETWEEN -840 AND 840),
  ends_at_utc TEXT,
  recurrence_json TEXT CHECK (recurrence_json IS NULL OR json_valid(recurrence_json)),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)
    AND length(CAST(payload_json AS BLOB)) <= 65536),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT,
  CHECK ((starts_local IS NULL) = (starts_offset_minutes IS NULL)
    AND (starts_local IS NULL) = (starts_at_utc IS NULL)),
  CHECK ((ends_local IS NULL) = (ends_offset_minutes IS NULL)
    AND (ends_local IS NULL) = (ends_at_utc IS NULL)),
  CHECK (starts_at_utc IS NULL OR ends_at_utc IS NULL OR starts_at_utc < ends_at_utc)
);
CREATE INDEX page_schedule_jobs_due_idx ON page_schedule_jobs(state, starts_at_utc, ends_at_utc);
CREATE INDEX page_schedule_jobs_page_idx ON page_schedule_jobs(page_id, schedule_type, state);

CREATE TABLE page_schedule_work (
  id TEXT PRIMARY KEY NOT NULL,
  schedule_id TEXT NOT NULL REFERENCES page_schedule_jobs(id) ON DELETE RESTRICT,
  generation INTEGER NOT NULL CHECK (generation > 0),
  transition TEXT NOT NULL CHECK (transition IN ('start', 'end', 'cancel', 'reconcile')),
  due_at_utc TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'claimed', 'complete', 'failed', 'stale')),
  operation_id TEXT NOT NULL UNIQUE,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_attempt_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (schedule_id, generation, transition, due_at_utc)
);
CREATE INDEX page_schedule_work_due_idx ON page_schedule_work(state, due_at_utc);

CREATE TABLE page_catalogs (
  page_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_by_subject TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, business_id),
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT
);

CREATE TABLE catalog_categories (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  name_json TEXT NOT NULL CHECK (json_valid(name_json)
    AND length(CAST(name_json AS BLOB)) <= 2048),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 32767),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES page_catalogs(page_id, business_id) ON DELETE RESTRICT,
  UNIQUE (id, page_id),
  UNIQUE (page_id, position)
);

CREATE TABLE catalog_products (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(description_json) AND length(CAST(description_json AS BLOB)) <= 8192),
  price_minor_units INTEGER NOT NULL CHECK (price_minor_units >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  price_visible INTEGER NOT NULL DEFAULT 1 CHECK (price_visible IN (0, 1)),
  options_json TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(options_json) AND json_type(options_json) = 'array'
      AND json_array_length(options_json) <= 100
      AND length(CAST(options_json AS BLOB)) <= 32768),
  status_labels_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(status_labels_json) AND length(CAST(status_labels_json AS BLOB)) <= 2048),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 32767),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES page_catalogs(page_id, business_id) ON DELETE RESTRICT,
  UNIQUE (id, page_id),
  UNIQUE (page_id, position)
);
CREATE INDEX catalog_products_page_visibility_idx
  ON catalog_products(page_id, visible, position);

CREATE TABLE catalog_product_categories (
  product_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 32767),
  PRIMARY KEY (product_id, category_id),
  FOREIGN KEY (product_id, page_id)
    REFERENCES catalog_products(id, page_id) ON DELETE RESTRICT,
  FOREIGN KEY (category_id, page_id)
    REFERENCES catalog_categories(id, page_id) ON DELETE RESTRICT
);
CREATE INDEX catalog_product_categories_category_idx
  ON catalog_product_categories(page_id, category_id, position);

CREATE UNIQUE INDEX publication_candidates_owner_scope_idx
  ON publication_candidates(id, business_id, page_id);

CREATE UNIQUE INDEX page_schedule_jobs_owner_scope_idx
  ON page_schedule_jobs(id, page_id);
CREATE TABLE page_schedule_offer_products (
  schedule_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  PRIMARY KEY (schedule_id, product_id),
  FOREIGN KEY (schedule_id, page_id)
    REFERENCES page_schedule_jobs(id, page_id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id, page_id)
    REFERENCES catalog_products(id, page_id) ON DELETE RESTRICT
);
CREATE INDEX page_schedule_offer_products_product_idx
  ON page_schedule_offer_products(page_id, product_id, schedule_id);

CREATE TABLE owner_publication_intents (
  candidate_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  draft_revision INTEGER NOT NULL CHECK (draft_revision >= 0),
  grant_revision INTEGER NOT NULL CHECK (grant_revision >= 0),
  assignment_revision INTEGER NOT NULL CHECK (assignment_revision >= 0),
  catalog_revision INTEGER CHECK (catalog_revision IS NULL OR catalog_revision >= 0),
  operation_id TEXT NOT NULL,
  created_by_subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (page_id, business_id)
    REFERENCES business_pages(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (candidate_id, business_id, page_id)
    REFERENCES publication_candidates(id, business_id, page_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX owner_publication_intents_operation_idx
  ON owner_publication_intents(operation_id);
CREATE INDEX owner_publication_intents_page_idx
  ON owner_publication_intents(page_id, created_at DESC);

CREATE TABLE owner_catalog_publications (
  publication_id TEXT PRIMARY KEY NOT NULL REFERENCES page_publications(id) ON DELETE RESTRICT,
  page_id TEXT NOT NULL,
  catalog_revision INTEGER NOT NULL CHECK (catalog_revision >= 0),
  payload_key TEXT NOT NULL UNIQUE,
  byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
  content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64),
  verified_at TEXT NOT NULL,
  FOREIGN KEY (publication_id, page_id)
    REFERENCES page_publications(id, page_id) ON DELETE RESTRICT
);
CREATE INDEX owner_catalog_publications_page_idx
  ON owner_catalog_publications(page_id, verified_at DESC);

CREATE TABLE owner_operation_receipts (
  actor_subject TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 1 AND 80),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 160),
  request_fingerprint TEXT NOT NULL CHECK (length(request_fingerprint) = 64),
  operation_id TEXT NOT NULL UNIQUE,
  entity_id TEXT,
  result_json TEXT NOT NULL CHECK (json_valid(result_json)
    AND length(CAST(result_json AS BLOB)) <= 8192),
  created_at TEXT NOT NULL,
  PRIMARY KEY (actor_subject, operation, idempotency_key)
);
CREATE INDEX owner_operation_receipts_created_idx ON owner_operation_receipts(created_at);
