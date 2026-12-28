-- Sold items of days whose full orders are past keeping, gzip JSON (domain/order-history-store.ts packOldDayItems). A day has
-- its items here or in items_json, never both. Apply it before the Workers that read it.
ALTER TABLE page_order_days ADD COLUMN items_gz BLOB;
