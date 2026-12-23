-- The guest's countdown after a confirm (owner, 2026-12-20): minutes added to the order's longest "Ready in" item time. Per
-- business, like the other counter settings; 5 by default, 0 to 60 (domain/late-order.ts).
ALTER TABLE business_counter_settings ADD COLUMN ready_buffer_minutes INTEGER NOT NULL DEFAULT 5 CHECK (ready_buffer_minutes BETWEEN 0 AND 60);
