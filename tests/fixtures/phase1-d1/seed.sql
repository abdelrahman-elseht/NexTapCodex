INSERT OR IGNORE INTO businesses (id, name, status, image_plan_tier, created_at, updated_at)
VALUES ('biz-test-001', 'Synthetic Local Business', 'active', 'synthetic-test', '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z');

INSERT OR IGNORE INTO business_pages (id, business_id, page_kind, title, slug, language, template_id, has_menu, created_at, updated_at)
VALUES ('page-test-001', 'biz-test-001', 'main', 'Synthetic Profile', 'synthetic-profile', 'en', 'profile-default', 0, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z');

INSERT OR IGNORE INTO slug_registry (slug, page_id, kind, created_at)
VALUES ('synthetic-profile', 'page-test-001', 'canonical', '2026-11-30T00:00:00.000Z');

INSERT OR IGNORE INTO staff_identities (subject, role, active, created_at, updated_at)
VALUES
  ('test-admin', 'administrator', 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'),
  ('test-auditor', 'auditor', 1, '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z');

INSERT OR IGNORE INTO staff_business_grants (subject, business_id, granted_by, created_at)
VALUES ('test-admin', 'biz-test-001', 'test-admin', '2026-11-30T00:00:00.000Z');

INSERT OR IGNORE INTO staff_slug_capabilities (subject, granted_by, granted_at)
VALUES ('test-admin', 'test-admin', '2026-11-30T00:00:00.000Z');

