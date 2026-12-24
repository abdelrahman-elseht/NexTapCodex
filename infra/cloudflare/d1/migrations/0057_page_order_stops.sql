-- "Stop orders" (owner, 2026-12-24): the owner or the cashier stops one order type, or all of them, for 30 minutes, for the
-- rest of today, or until turned on again. One row per page: stops_json is {"dine_in"|"delivery"|"pickup":
-- {"from": ms, "until": ms or null}}. A stop ends by comparing until with the clock, so no job clears it. Its own table,
-- not page_counter_settings, whose rows are deleted when that switch is reset.
CREATE TABLE page_order_stops (
  page_id TEXT PRIMARY KEY NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  stops_json TEXT NOT NULL CHECK (json_valid(stops_json) AND length(stops_json) <= 512),
  updated_at TEXT NOT NULL
);
