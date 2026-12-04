-- Additive local-only completion of the rebuild-plan domain contracts.
-- No triggers or stored procedures encode business workflow.

ALTER TABLE card_assignment_history ADD COLUMN reason TEXT CHECK (reason IS NULL OR length(reason) <= 500);

CREATE UNIQUE INDEX media_assets_id_page_idx ON media_assets(id, page_id);
ALTER TABLE catalog_products ADD COLUMN status_labels_json TEXT NOT NULL DEFAULT '{}' CHECK (length(CAST(status_labels_json AS BLOB)) <= 4096);
ALTER TABLE catalog_products ADD COLUMN image_asset_id TEXT;

CREATE TABLE catalog_categories (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES page_catalogs(page_id) ON DELETE CASCADE,
  title_json TEXT NOT NULL CHECK (length(CAST(title_json AS BLOB)) <= 4096),
  position INTEGER NOT NULL CHECK (position >= 0),
  UNIQUE (page_id, position),
  UNIQUE (id, page_id)
);

CREATE TABLE catalog_product_categories (
  product_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (product_id, category_id),
  UNIQUE (product_id, position),
  FOREIGN KEY (product_id, page_id) REFERENCES catalog_products(id, page_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id, page_id) REFERENCES catalog_categories(id, page_id) ON DELETE CASCADE
);
CREATE INDEX catalog_category_products_idx ON catalog_product_categories(category_id, position);

CREATE TABLE page_schedules (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  schedule_kind TEXT NOT NULL CHECK (schedule_kind IN ('weekly_hours','availability_override','announcement','offer')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  generation INTEGER NOT NULL DEFAULT 1 CHECK (generation > 0),
  state TEXT NOT NULL CHECK (state IN ('draft','scheduled','active','cancelled','completed')),
  timezone TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0,1)),
  local_start TEXT,
  local_end TEXT,
  selected_utc_offset TEXT,
  starts_at_utc TEXT,
  ends_at_utc TEXT,
  draft_json TEXT NOT NULL CHECK (length(CAST(draft_json AS BLOB)) <= 32768),
  published_json TEXT CHECK (published_json IS NULL OR length(CAST(published_json AS BLOB)) <= 32768),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  cancelled_at TEXT,
  UNIQUE (id, page_id),
  CHECK ((state = 'cancelled' AND cancelled_at IS NOT NULL) OR state != 'cancelled'),
  CHECK (ends_at_utc IS NULL OR starts_at_utc IS NULL OR ends_at_utc > starts_at_utc)
);
CREATE INDEX page_schedules_due_idx ON page_schedules(page_id, state, starts_at_utc, ends_at_utc);

CREATE TABLE page_schedule_work (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  generation INTEGER NOT NULL CHECK (generation > 0),
  transition TEXT NOT NULL CHECK (length(transition) BETWEEN 1 AND 80),
  due_at_utc TEXT NOT NULL,
  operation_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('pending','claimed','completed','failed','cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (schedule_id, generation, transition, due_at_utc),
  FOREIGN KEY (schedule_id, page_id) REFERENCES page_schedules(id, page_id) ON DELETE CASCADE
);
CREATE INDEX page_schedule_work_due_idx ON page_schedule_work(state, due_at_utc);

ALTER TABLE page_catalogs ADD COLUMN published_revision INTEGER NOT NULL DEFAULT 0 CHECK (published_revision >= 0);

CREATE TABLE profile_analytics_daily (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  utc_day TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('whatsapp','phone','directions')),
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (business_id, utc_day, action)
);
INSERT INTO profile_analytics_daily (business_id, utc_day, action, count)
SELECT business_id, utc_day, action, count FROM business_daily_actions;
DROP TABLE business_daily_actions;
