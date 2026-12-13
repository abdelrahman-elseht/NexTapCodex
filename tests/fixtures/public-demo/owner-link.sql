-- Public demo only (scripts/build-demo-hosted.mjs): gives the owner app's demo identity the seeded business, the same
-- rows the local demo adds when the staff app creates a business (provisionLocalBrowserOwner in src/index.ts), so the
-- owner app has a page to open straight after a deploy. Synthetic data only; safe to run more than once.
INSERT OR IGNORE INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
VALUES ('local-browser-owner','https://nextap.cloudflareaccess.com','local-browser-owner','owner@example.test','owner@example.test',1,'2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z');

INSERT OR IGNORE INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
SELECT 'local-browser-owner:biz-test-001','local-browser-owner','biz-test-001','owner',1,1,'2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z'
WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at)
SELECT 'biz-test-001',1,1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001')
ON CONFLICT(business_id) DO NOTHING;

-- The seeded business is a bare row (tests/fixtures/phase1-d1/seed.sql), so give it what a business and page made in the staff
-- app get (domain/pages.ts createBusiness and createPage): every owner module on its page, so pager, loyalty, catalog,
-- schedule, Wi-Fi leads and tracking open as the owner, plus the page's profile, contact and catalog rows.
-- Top plan (T4) so catalog and cart are on; only while nobody changed the plan in the staff app, so a later choice stays.
UPDATE businesses SET plan_tier='T4' WHERE id='biz-test-001' AND plan_tier='T1'
  AND NOT EXISTS (SELECT 1 FROM audit_events WHERE business_id='biz-test-001' AND operation='business.plan_tier.change');

INSERT OR IGNORE INTO owner_business_grant_state(business_id,revision,updated_at)
SELECT 'biz-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT OR IGNORE INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at)
SELECT 'biz-test-001','wifi_leads',1,1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at)
SELECT 'page-test-001:profile-view','page-test-001','profile-view',0,1,'{"businessName":"Synthetic Local Business"}',1,'2026-12-12T00:00:00.000Z'
WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001')
  AND NOT EXISTS (SELECT 1 FROM page_sections WHERE page_id='page-test-001' AND section_kind='profile-view');

INSERT OR IGNORE INTO page_contacts(page_id,draft_json,revision,updated_at)
SELECT 'page-test-001','{}',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO page_catalogs(page_id,revision,updated_at)
SELECT 'page-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO owner_page_assignment_state(page_id,revision,updated_at)
SELECT 'page-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at)
SELECT 'page-test-001',m.module_id,1,1,'2026-12-12T00:00:00.000Z'
FROM (SELECT 'profile' AS module_id UNION ALL SELECT 'catalog' UNION ALL SELECT 'analytics' UNION ALL SELECT 'wifi_leads' UNION ALL SELECT 'schedule') m
WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

-- Loyalty stamps on, as the customer demo page shows them ("Collect 8 stamps, get a free coffee"), so orders with a
-- WhatsApp number come to the owner's order cards with a stamp button (every order type). No wait between two stamps of
-- one number, for testing. Kept once the owner saves the program on the Loyalty stamps screen.
INSERT OR IGNORE INTO loyalty_programs (business_id, enabled, stamps_needed, reward_en, reward_ar, cooldown_minutes, updated_at)
VALUES ('biz-test-001', 1, 8, 'A free coffee', 'قهوة مجانية', 0, '2026-12-12T00:00:00.000Z');
