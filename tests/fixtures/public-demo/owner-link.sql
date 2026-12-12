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
