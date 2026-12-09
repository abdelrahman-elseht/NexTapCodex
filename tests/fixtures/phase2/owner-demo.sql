-- Isolated local owner demo principal and synthetic profile; apply only to nextap-owner-demo.
INSERT OR IGNORE INTO businesses (id,name,status,created_at,updated_at)
VALUES ('owner-demo-business','Local owner demo','active','2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
VALUES ('owner-demo-page','owner-demo-business','main','Demo Profile','local-owner-demo','en','profile-default',
  '2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO page_sections (id,page_id,section_kind,position,enabled,content_json,revision,updated_at)
VALUES ('owner-demo-about','owner-demo-page','about',0,1,
  '{"heading":"About this demo","body":"Synthetic local-only owner workspace."}',1,'2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO owner_identities (id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
VALUES ('owner-demo-fixed-identity','https://owner-demo.cloudflareaccess.com','nextap-local-owner-demo',
  'owner-demo@example.test','owner-demo@example.test',1,'2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO owner_memberships (id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
VALUES ('owner-demo-fixed-membership','owner-demo-fixed-identity','owner-demo-business','owner',1,1,
  '2026-12-05T00:00:00.000Z','2026-12-05T00:00:00.000Z');

INSERT OR IGNORE INTO owner_business_grant_state (business_id,revision,updated_at)
VALUES ('owner-demo-business',1,'2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_service_settings (business_id,enabled,grant_revision,updated_at)
VALUES ('owner-demo-business',1,1,'2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_assignment_state (page_id,revision,updated_at)
VALUES ('owner-demo-page',1,'2026-12-05T00:00:00.000Z');
INSERT OR IGNORE INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at)
VALUES ('owner-demo-page','profile',1,1,'2026-12-05T00:00:00.000Z');
