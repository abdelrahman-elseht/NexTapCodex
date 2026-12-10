-- Stores bounded bilingual product facts without adding public-path database reads.
ALTER TABLE catalog_products ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}'
  CHECK (length(CAST(details_json AS BLOB)) <= 16384);
