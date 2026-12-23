-- Fresh local-only candidate schema. This does not claim byte parity with the
-- unavailable historical 0001-0008 migrations reported in remote evidence.
PRAGMA foreign_keys = ON;

CREATE TABLE businesses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE business_pages (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  parent_page_id TEXT,
  page_kind TEXT NOT NULL DEFAULT 'main' CHECK (page_kind IN ('main','branch')),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  slug TEXT NOT NULL UNIQUE,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ar')),
  template_id TEXT NOT NULL DEFAULT 'profile-default',
  has_menu INTEGER NOT NULL DEFAULT 0 CHECK (has_menu IN (0,1)),
  draft_revision INTEGER NOT NULL DEFAULT 1 CHECK (draft_revision > 0),
  publication_version INTEGER NOT NULL DEFAULT 0 CHECK (publication_version >= 0),
  published_publication_id TEXT,
  availability_state TEXT NOT NULL DEFAULT 'available' CHECK (availability_state IN ('available','unavailable','takedown')),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, business_id),
  FOREIGN KEY (parent_page_id, business_id) REFERENCES business_pages(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (published_publication_id, id) REFERENCES page_publications(id, page_id) ON DELETE RESTRICT,
  CHECK ((page_kind = 'main' AND parent_page_id IS NULL) OR (page_kind = 'branch' AND parent_page_id IS NOT NULL))
);

CREATE INDEX business_pages_business_idx ON business_pages(business_id, page_kind, created_at);
CREATE INDEX business_pages_parent_idx ON business_pages(parent_page_id);

CREATE TABLE page_sections (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  section_kind TEXT NOT NULL CHECK (length(section_kind) BETWEEN 1 AND 80),
  position INTEGER NOT NULL CHECK (position >= 0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  content_json TEXT NOT NULL CHECK (length(CAST(content_json AS BLOB)) <= 131072),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, section_kind),
  UNIQUE (page_id, position)
);

CREATE TABLE page_contacts (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  draft_json TEXT NOT NULL CHECK (length(CAST(draft_json AS BLOB)) <= 16384),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE slug_registry (
  slug TEXT PRIMARY KEY CHECK (length(slug) BETWEEN 1 AND 120),
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('canonical','alias')),
  created_at TEXT NOT NULL,
  UNIQUE (slug, page_id)
);
CREATE UNIQUE INDEX slug_one_canonical_per_page ON slug_registry(page_id) WHERE kind = 'canonical';
CREATE INDEX slug_page_idx ON slug_registry(page_id);

CREATE TABLE publication_candidates (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  expected_draft_revision INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  snapshot_json TEXT NOT NULL CHECK (length(CAST(snapshot_json AS BLOB)) <= 524288),
  manifest_json TEXT NOT NULL CHECK (length(CAST(manifest_json AS BLOB)) <= 65536),
  status TEXT NOT NULL CHECK (status IN ('prepared','verified','activated','failed','cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  activated_at TEXT,
  UNIQUE (page_id, version),
  UNIQUE (id, page_id)
);
CREATE INDEX publication_candidates_page_idx ON publication_candidates(page_id, version DESC);

CREATE TABLE page_publications (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  snapshot_json TEXT NOT NULL CHECK (length(CAST(snapshot_json AS BLOB)) <= 524288),
  manifest_json TEXT NOT NULL CHECK (length(CAST(manifest_json AS BLOB)) <= 65536),
  html_key TEXT NOT NULL,
  html_sha256 TEXT NOT NULL CHECK (length(html_sha256) = 64),
  html_bytes INTEGER NOT NULL CHECK (html_bytes >= 0),
  verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (page_id, version),
  UNIQUE (id, page_id)
);
CREATE INDEX page_publications_business_idx ON page_publications(business_id, created_at DESC);
CREATE UNIQUE INDEX business_pages_publication_pointer_fk ON page_publications(id, page_id);

-- The composite reference guarantees that a page can only point at its own version.
CREATE TABLE page_publication_pointer_guard (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id),
  publication_id TEXT NOT NULL,
  FOREIGN KEY (publication_id, page_id) REFERENCES page_publications(id, page_id)
);

CREATE TABLE media_assets (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE RESTRICT,
  privacy TEXT NOT NULL CHECK (privacy IN ('private','public')),
  media_role TEXT NOT NULL CHECK (media_role IN ('original','draft','derivative')),
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  source_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((privacy = 'private' AND media_role IN ('original','draft')) OR (privacy = 'public' AND media_role = 'derivative'))
);
CREATE INDEX media_assets_page_idx ON media_assets(page_id, deleted_at);

CREATE TABLE publication_media (
  publication_id TEXT NOT NULL REFERENCES page_publications(id) ON DELETE RESTRICT,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
  PRIMARY KEY (publication_id, media_asset_id)
);

CREATE TABLE card_batches (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  batch_code TEXT NOT NULL UNIQUE CHECK (length(batch_code) BETWEEN 1 AND 80),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES card_batches(id) ON DELETE RESTRICT,
  token TEXT NOT NULL UNIQUE,
  serial TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('inactive','active','disabled','retired')),
  assigned_page_id TEXT REFERENCES business_pages(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((state = 'active' AND assigned_page_id IS NOT NULL) OR state != 'active')
);
CREATE INDEX cards_assignment_idx ON cards(assigned_page_id, state);

CREATE TABLE card_assignment_history (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  previous_page_id TEXT REFERENCES business_pages(id) ON DELETE RESTRICT,
  next_page_id TEXT REFERENCES business_pages(id) ON DELETE RESTRICT,
  operation TEXT NOT NULL CHECK (operation IN ('assigned','reassigned','activated','deactivated','disabled','retired')),
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX card_history_card_idx ON card_assignment_history(card_id, created_at);

CREATE TABLE staff_identities (
  subject TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('administrator','publisher','editor','inventory','auditor')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 1 AND 100),
  business_id TEXT REFERENCES businesses(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL CHECK (length(entity_type) BETWEEN 1 AND 80),
  entity_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded','denied','failed')),
  metadata_json TEXT NOT NULL CHECK (length(CAST(metadata_json AS BLOB)) <= 4096),
  created_at TEXT NOT NULL
);
CREATE INDEX audit_business_idx ON audit_events(business_id, created_at DESC);

CREATE TABLE operation_receipts (
  actor_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_sha256 TEXT NOT NULL CHECK (length(request_sha256) = 64),
  response_json TEXT NOT NULL CHECK (length(CAST(response_json AS BLOB)) <= 16384),
  created_at TEXT NOT NULL,
  PRIMARY KEY (actor_id, operation_id, idempotency_key)
);

CREATE TABLE business_daily_actions (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  utc_day TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('whatsapp','phone','directions')),
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (business_id, utc_day, action)
);

CREATE TABLE page_schedule_jobs (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL CHECK (generation > 0),
  state TEXT NOT NULL CHECK (state IN ('scheduled','running','completed','cancelled','failed')),
  timezone TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (length(CAST(payload_json AS BLOB)) <= 32768),
  created_at TEXT NOT NULL,
  UNIQUE (page_id, generation)
);

CREATE TABLE page_catalogs (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL
);
CREATE TABLE catalog_products (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES page_catalogs(page_id) ON DELETE CASCADE,
  product_code TEXT NOT NULL,
  title_json TEXT NOT NULL CHECK (length(CAST(title_json AS BLOB)) <= 4096),
  options_json TEXT NOT NULL CHECK (length(CAST(options_json AS BLOB)) <= 8192),
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
  price_visible INTEGER NOT NULL DEFAULT 1 CHECK (price_visible IN (0,1)),
  position INTEGER NOT NULL CHECK (position >= 0),
  UNIQUE (page_id, product_code),
  UNIQUE (page_id, position),
  UNIQUE (id, page_id)
);

CREATE TABLE operation_rate_limits (
  scope_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  accepted_count INTEGER NOT NULL CHECK (accepted_count >= 0),
  PRIMARY KEY (scope_key, window_start)
);
