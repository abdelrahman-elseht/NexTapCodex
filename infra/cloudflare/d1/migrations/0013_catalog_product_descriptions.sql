-- Adds optional bilingual product descriptions to the catalog draft contract.
ALTER TABLE catalog_products ADD COLUMN description_json TEXT NOT NULL DEFAULT '{}'
  CHECK (length(CAST(description_json AS BLOB)) <= 32768);
