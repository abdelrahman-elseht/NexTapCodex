-- Synthetic owner identity and read-only staff scope for local browser acceptance.
INSERT OR IGNORE INTO staff_business_grants (subject, business_id, granted_by, created_at)
VALUES ('test-auditor', 'biz-test-001', 'test-admin', '2026-12-05T00:00:00.000Z');

UPDATE businesses SET plan_tier='T2',plan_pro=1 WHERE id='biz-test-001';

INSERT OR IGNORE INTO owner_identities (id, issuer, subject, verified_email, email_key, active, created_at, updated_at)
VALUES ('phase2-owner-identity', 'https://nextap.cloudflareaccess.com', 'phase2-owner', 'owner@example.test', 'owner@example.test', 1,
  '2026-12-05T00:00:00.000Z', '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO owner_memberships (id, identity_id, business_id, membership_kind, active, grant_revision, created_at, updated_at)
VALUES ('phase2-owner-membership', 'phase2-owner-identity', 'biz-test-001', 'owner', 1, 1,
  '2026-12-05T00:00:00.000Z', '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO page_catalogs (page_id, revision, updated_at)
VALUES ('page-test-001', 1, '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO catalog_products (id, page_id, product_code, title_json, options_json, price_minor, visible, price_visible, position)
VALUES ('phase2-product-001', 'page-test-001', 'synthetic-item', '{"en":"Synthetic item","ar":"منتج تجريبي"}', '[]', 1250, 1, 1, 0);

INSERT OR IGNORE INTO business_feature_entitlements (business_id, feature_id, revision, enabled, updated_at)
VALUES ('biz-test-001', 'wifi_leads', 1, 1, '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO page_feature_assignments (page_id, feature_id, assigned, updated_at)
VALUES ('page-test-001', 'wifi_leads', 1, '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO page_sections (id, page_id, section_kind, position, enabled, content_json, revision, updated_at)
VALUES ('phase2-profile-section', 'page-test-001', 'profile-view', 0, 1,
  '{"language":"en","direction":"ltr","brandName":"Synthetic Studio","businessName":"Synthetic Profile","logo":{"src":"/profile-assets/site/assets/logo.svg","alt":"Synthetic Studio"},"cover":{"src":"/profile-assets/site/assets/morning-bun-cover.avif","alt":"Synthetic storefront"},"location":"Cairo","openStatus":"Open today","rating":"5.0","contact":{"phone":"+201000000000","whatsapp":"https://wa.me/201000000000"},"actions":{"directions":"https://maps.example.test/synthetic"},"services":[],"topPicks":[],"testimonials":[],"about":{"heading":"About","body":"A synthetic profile for local browser tests."},"gallery":[],"socialLinks":[],"openingHours":[],"branches":[],"faqs":[],"payments":[],"footerLogo":{"src":"/profile-assets/site/assets/logo.svg","alt":"Synthetic Studio"},"wifi":{"slug":"synthetic-profile","skipEnabled":true,"ssid":"Synthetic Guest Wi-Fi","password":"synthetic-only","fields":[{"name":"name","type":"text","required":true,"label":"Your name"}]}}',
  1, '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO page_sections (id, page_id, section_kind, position, enabled, content_json, revision, updated_at)
VALUES ('phase2-about-section', 'page-test-001', 'about', 1, 1,
  '{"heading":"About this business","body":"A synthetic section for owner page editor browser tests."}',
  1, '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO wifi_forms (id, page_id, revision, enabled, retention_days, fields_json, updated_at)
VALUES ('phase2-wifi-form', 'page-test-001', 1, 1, 7, '[{"name":"name","label":"Your name","type":"text","required":true}]', '2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO owner_service_settings (business_id, enabled, grant_revision, updated_at)
VALUES ('biz-test-001', 1, 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_assignment_state (page_id, revision, updated_at)
VALUES ('page-test-001', 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
VALUES ('page-test-001', 'wifi_leads', 1, 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
VALUES ('page-test-001', 'profile', 1, 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
VALUES ('page-test-001', 'catalog', 1, 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
VALUES ('page-test-001', 'schedule', 1, 1, '2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id, module_id, assigned, revision, updated_at)
VALUES ('page-test-001', 'analytics', 1, 1, '2026-12-05T00:00:00.000Z');
