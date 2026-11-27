ALTER TABLE page_catalogs ADD COLUMN private_payload_key TEXT;
ALTER TABLE page_catalogs ADD COLUMN payload_images_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(payload_images_json) AND json_type(payload_images_json) = 'array'
    AND length(CAST(payload_images_json AS BLOB)) <= 32768);

CREATE UNIQUE INDEX page_catalogs_private_payload_key_idx
  ON page_catalogs(private_payload_key)
  WHERE private_payload_key IS NOT NULL;
