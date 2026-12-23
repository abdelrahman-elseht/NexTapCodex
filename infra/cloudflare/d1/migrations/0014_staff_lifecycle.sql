-- Reversible lifecycle state without rebuilding the FK parent businesses table.
ALTER TABLE businesses ADD COLUMN archived_at TEXT;
ALTER TABLE business_pages ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0);
ALTER TABLE business_pages ADD COLUMN archived_at TEXT;
ALTER TABLE business_pages ADD COLUMN archived_availability_state TEXT CHECK (archived_availability_state IN ('available','unavailable'));
ALTER TABLE business_pages ADD COLUMN business_archive_availability_state TEXT CHECK (business_archive_availability_state IN ('available','unavailable'));
