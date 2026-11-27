-- Staff admission is keyed only by the verified Cloudflare Access subject.
CREATE TABLE staff_identities (
  subject TEXT PRIMARY KEY NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE staff_capabilities (
  subject TEXT NOT NULL REFERENCES staff_identities(subject) ON DELETE CASCADE,
  capability TEXT NOT NULL CHECK (capability IN (
    'read', 'edit', 'media', 'publish', 'inventory', 'export', 'delete'
  )),
  business_id TEXT REFERENCES businesses(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (subject, capability, business_id)
);
CREATE INDEX staff_capabilities_business_idx ON staff_capabilities(business_id, capability);
CREATE UNIQUE INDEX staff_capabilities_global_idx
  ON staff_capabilities(subject, capability) WHERE business_id IS NULL;
