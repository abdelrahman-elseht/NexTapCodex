-- The guest's countdown (owner, 2026-12-20): minutes the owner adds to an order's longest item preparation time, so the
-- guest's page counts down from the confirm to "ready" (domain/late-order.ts readyBufferOrDefault). Per business, like
-- the other counter settings; 5 by default, 0 to 60.
ALTER TABLE business_counter_settings ADD COLUMN ready_buffer_minutes INTEGER NOT NULL DEFAULT 5 CHECK (ready_buffer_minutes BETWEEN 0 AND 60);
