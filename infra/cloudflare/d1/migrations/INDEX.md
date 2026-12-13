# D1 migrations

Purpose: Stores the ordered SQL migration series that creates and evolves the local Phase 1 D1 schema.

Boundary: Migrations are append-only schema changes; application queries, seed fixtures, and runtime recovery scripts live elsewhere.

Important files: `0001_local_phase1_foundation.sql` through `0009_wifi_leads_entitlements.sql`, `0010_invitation_delivery_outbox.sql`, `0011_business_brand_and_branch_timezone.sql`, `0012_profile_palettes_and_business_type_presets.sql`, `0013_catalog_product_descriptions.sql`, `0014_staff_lifecycle.sql`, `0015_pager_push_subscriptions.sql`, `0016_catalog_product_details.sql`, `0017_media_asset_renditions.sql`, `0018_media_companion_renditions.sql`, `0019_pager_tables.sql`, `0020_static_page_sync.sql`, `0021_schedule_work_claimed_at.sql`, `0022_loyalty_counter.sql`, and `0023_pager_order_guard.sql`.

- `0013_catalog_product_descriptions.sql`: adds bounded bilingual `catalog_products.description_json` (default `'{}'`, 32 KiB SQL cap).
- `0014_staff_lifecycle.sql`: adds `businesses.archived_at`, and `business_pages.revision`, `archived_at`, `archived_availability_state`, and `business_archive_availability_state` for reversible staff archive/restore.
- `0015_pager_push_subscriptions.sql`: stores branch page push subscriptions with endpoint uniqueness per page.
- `0016_catalog_product_details.sql`: adds bounded bilingual product details JSON, defaulting to `{}`.

Navigation: Parent [D1 index](../INDEX.md).

- `0017_media_asset_renditions.sql`: links a media asset's 1x upload to its 2x rendition (superseded by 0018).
- `0018_media_companion_renditions.sql`: retires 2x renditions (one stored file per slot) and recreates `media_asset_renditions` with a `role` (`item-window` or `logo-view`) linking a slot photo to its companion file.
- `0019_pager_tables.sql`: adds `page_pager_settings` (an operating page's table count) and `label`/`tables` on `pager_push_subscriptions` (a phone's name and waiter section; NULL tables means every table).
- `0020_static_page_sync.sql`: adds `static_page_sync`, the pages whose static-host copies (`b/<slug>` in R2) still need refreshing.
- `0021_schedule_work_claimed_at.sql`: adds `claimed_at` on `page_schedule_work`, when a cron run took the transition, so a claim left by a run that died is taken again after 15 minutes.
- `0022_loyalty_counter.sql`: adds loyalty stamps and cashier mode: `loyalty_programs` (one per business), `counter_cashiers` (staff names and hashed PINs), `counter_locks` (phones in cashier mode, by a hashed cookie), `loyalty_cards` (keyed hash of the guest's phone, its last 3 digits, optional first name, stamp counts) and `loyalty_events` (stamps and free items, kept 90 days).
- `0023_pager_order_guard.sql`: adds `pager_order_guard`, one small row per guest on-site order (table, hashed phone key, state, time; no items, name or note) for the order limits and spam flags; rows older than 2 days are pruned hourly.
- `0024_loyalty_guest_cards.sql` (its token hash and `loyalty_card_links` are removed by 0025): adds `loyalty_order_claims` (a guest order sent through NexTap with a phone number: keyed phone hash, last 3 digits, first name and the hash of the guest's private card token, for a one-tap stamp; pruned after 2 days) and `loyalty_card_links` (hashes of private card tokens a guest's phone keeps to see its stamps; removed with the card).
- `0025_loyalty_lean_writes.sql`: cuts loyalty writes. Drops `loyalty_card_links` and `loyalty_order_claims.guest_token_hash` (card links are now signed tokens, nothing stored), and drops the time indexes the hourly cleanup no longer needs (`loyalty_events_created_idx`, `loyalty_order_claims_created_idx`, `pager_order_guard_age`) and `loyalty_events_cashier_day_idx` (the cashier's daily count uses the business-and-day index). Each dropped index was one more written row on every insert and delete.
- `0026_business_qr_style.sql`: adds `business_brand_settings.qr_style_json`, the staff-set look of the business's profile QR (gradient, centre logo choice, size step and shape; `domain/qr-style.ts`). NULL means the default, the Wi-Fi QR's gold look.
- `0027_page_counter_settings.sql`: adds `page_counter_settings`, an operating page's counter mode switch: `ring_remote` 0 means a phone in counter mode rings on a loop only for table orders (delivery and pickup come as normal notifications). No row means ring for every order.
- `0028_catalog_sold_out.sql`: adds `catalog_sold_out`, the items a branch marked "Sold out today" (live state outside the catalog draft). `until_utc` is 04:00 branch time on the next business day; the guest page compares it with the clock, so nothing clears it. Turning it off deletes the row.
- `0029_pager_order_status.sql`: adds to `pager_order_guard` `repeat_key` (hash of page, table and the order's items, to flag the same order sent again within 10 minutes), `closed_by` (the phone or cashier name that confirmed it first) and `guest_cancelled` (1 when the guest said a waiter took it by hand). The guest page reads the order's state after sending (`/api/pager/:slug/status`); no order content is stored.
- `0031_media_preview.sql`: adds nullable `media_assets.preview` (CHECK length <= 1200), the owner's browser-made blurred preview of a photo as a WebP data URI (`domain/media-preview.ts` checks it; the customer page paints it under gallery, services and catalog card photos while they load). NULL for older photos.
- `0030_loyalty_phone_line.sql`: adds to `loyalty_programs` `phone_line_mode` (`default` builds the line from the program, `custom` uses the two texts, `off` shows none), `phone_line_en` and `phone_line_ar` (up to 80 characters each): the line under the optional WhatsApp number at checkout. Local only until deployed.
- `0032_business_counter_settings.sql`: adds `business_counter_settings(business_id, late_after_minutes 1 to 60, updated_at)`, the owner's per-business wait before an unanswered incoming order shows Late on the cashier screen (no row means 5; `domain/late-order.ts`, `domain/late-order-settings.ts`).
- `0033_counter_staff_tables.sql`: adds `counter_cashiers.tables` (a waiter's own tables as ranges such as `1-5,8`; NULL for every table) and `pager_push_subscriptions.counter_lock_id` (the staff phone a subscription came from, so it follows the tables of whoever signs in there; `domain/counter.ts` `linkStaffPhonePush`).
