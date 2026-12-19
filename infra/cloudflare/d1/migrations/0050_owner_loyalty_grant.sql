-- A collaborator can be given loyalty stamps (owner, 2026-12-19): the program (on or off, stamps per free item, the free
-- item) and fixing a guest's stamp count, as the new page grant 'loyalty:manage'. SQLite cannot change a CHECK, so
-- owner_page_grants is rebuilt with the wider list and copied row for row. Nothing references the table. Cashier PINs,
-- cashier phones and removing a guest's card stay owner-only (routes/owner-loyalty.ts).
CREATE TABLE owner_page_grants_0050 (
  membership_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  capability TEXT NOT NULL CHECK (capability IN (
    'page:read','page:edit','page:publish','media:upload',
    'catalog:products_edit','catalog:taxonomy_edit','catalog:offers_edit',
    'tracking:manage','leads:read','leads:export','leads:delete','schedule:manage',
    'loyalty:manage'
  )),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (membership_id, page_id, capability),
  FOREIGN KEY (membership_id, business_id) REFERENCES owner_memberships(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (page_id, business_id) REFERENCES business_pages(id, business_id) ON DELETE CASCADE
);
INSERT INTO owner_page_grants_0050 (membership_id,business_id,page_id,capability,active,revision,updated_at)
  SELECT membership_id,business_id,page_id,capability,active,revision,updated_at FROM owner_page_grants;
DROP TABLE owner_page_grants;
ALTER TABLE owner_page_grants_0050 RENAME TO owner_page_grants;
CREATE INDEX owner_page_grants_page_idx ON owner_page_grants(business_id, page_id, capability, active);
