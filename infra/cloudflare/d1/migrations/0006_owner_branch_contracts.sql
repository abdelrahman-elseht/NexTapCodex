-- Owns additive Phase 1 owner-service data contracts for analytics, Wi-Fi leads, and catalog extensions.

CREATE TABLE page_tracking_settings (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  selected_actions_json TEXT NOT NULL DEFAULT '[]' CHECK (length(CAST(selected_actions_json AS BLOB)) <= 4096),
  selected_product_ids_json TEXT NOT NULL DEFAULT '[]' CHECK (length(CAST(selected_product_ids_json AS BLOB)) <= 8192),
  updated_at TEXT NOT NULL
);

CREATE TABLE page_feature_assignments (
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  feature_id TEXT NOT NULL CHECK (feature_id IN ('wifi_leads')),
  assigned INTEGER NOT NULL CHECK (assigned IN (0,1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, feature_id)
);

CREATE TABLE wifi_forms (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL UNIQUE REFERENCES business_pages(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  retention_days INTEGER NOT NULL DEFAULT 7 CHECK (retention_days BETWEEN 1 AND 7),
  fields_json TEXT NOT NULL DEFAULT '[]' CHECK (length(CAST(fields_json AS BLOB)) <= 8192),
  updated_at TEXT NOT NULL
);

CREATE TABLE wifi_leads (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  form_id TEXT NOT NULL REFERENCES wifi_forms(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  values_json TEXT NOT NULL CHECK (length(CAST(values_json AS BLOB)) <= 8192),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE (form_id, idempotency_key)
);
CREATE INDEX wifi_leads_expiry_idx ON wifi_leads(expires_at);
CREATE INDEX wifi_leads_page_idx ON wifi_leads(page_id, created_at DESC);

CREATE TABLE catalog_custom_fields (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL CHECK (length(field_key) BETWEEN 1 AND 80),
  label_json TEXT NOT NULL CHECK (length(CAST(label_json AS BLOB)) <= 2048),
  value_type TEXT NOT NULL CHECK (value_type IN ('text','number','boolean','select','multi_select')),
  option_group_id TEXT,
  required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0,1)),
  UNIQUE (business_id, field_key)
);

ALTER TABLE catalog_products ADD COLUMN custom_fields_json TEXT NOT NULL DEFAULT '{}' CHECK (length(CAST(custom_fields_json AS BLOB)) <= 8192);

CREATE TABLE catalog_option_groups (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  options_json TEXT NOT NULL CHECK (length(CAST(options_json AS BLOB)) <= 8192),
  UNIQUE (business_id, name)
);

CREATE TABLE branch_catalog_links (
  page_id TEXT PRIMARY KEY REFERENCES business_pages(id) ON DELETE CASCADE,
  source_page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  linked_at TEXT NOT NULL,
  CHECK (page_id <> source_page_id)
);

CREATE TABLE slug_change_requests (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL,
  proposed_slug TEXT NOT NULL CHECK (length(proposed_slug) BETWEEN 1 AND 120),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decision_actor_id TEXT,
  decision_reason TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX slug_change_requests_page_idx ON slug_change_requests(page_id, created_at DESC);

CREATE TABLE staff_slug_capabilities (
  subject TEXT PRIMARY KEY REFERENCES staff_identities(subject) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL
);
