ALTER TABLE page_catalogs ADD COLUMN payload_key TEXT;
ALTER TABLE page_catalogs ADD COLUMN payload_sha256 TEXT
  CHECK (payload_sha256 IS NULL OR length(payload_sha256) = 64);
ALTER TABLE page_catalogs ADD COLUMN payload_byte_length INTEGER
  CHECK (payload_byte_length IS NULL OR payload_byte_length >= 0);
ALTER TABLE page_catalogs ADD COLUMN payload_revision INTEGER
  CHECK (payload_revision IS NULL OR payload_revision >= 0);

CREATE UNIQUE INDEX page_catalogs_payload_key_idx
  ON page_catalogs(payload_key)
  WHERE payload_key IS NOT NULL;
