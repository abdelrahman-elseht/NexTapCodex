# Restore one café on staging

Purpose: put one café's data back to a backup without touching any other business (Phase 3 task 8 in the [rebuild plan](../REBUILD_EXECUTION_PLAN.md)). Every step is a run of the Staging workflow on `release/staging` (Actions > Staging > Run workflow), with the `staging` environment's own Cloudflare secret, so each run is logged. Nobody types a key. Production has its own steps once it exists.

Tools: `.github/workflows/staging.yml` (job `data`) and `scripts/release/restore-one-cafe.mjs`.

## Why not D1 Time Travel alone

Time Travel puts the **whole** database back to a minute in the last 30 days, so every other café would lose its changes too. Keep it for a whole-database disaster. For one café, this runbook works from a full export (the backup) and restores only that café's rows. Each data run still prints the current Time Travel point in its summary, so a bad restore can be undone with Time Travel to that point.

## What is restored, and what is not

Restored: every row of the café's business, its pages, products, sections, media records, publications, loyalty program, cards and events, cashiers and PINs, cashier-mode phones, pager phones, Wi-Fi forms and settings.

Not restored, on purpose:
- **Nightly totals and tap counts** (`page_order_days`, `page_tap_days`, `tap_rollup_days`, `profile_analytics_daily`). They stay as they are now, so no day is lost or counted twice (see "Nightly totals" below).
- **History** (`audit_events`, `takedown_events`): what happened stays recorded.
- **Wi-Fi sign-ups** (`wifi_leads`), so guest details that expired after the backup do not come back.
- **Shared tables** with no business: owner sign-ins and sessions, NexTap staff, rate limits, image plan limits, palettes.
- **R2 files** (photos, published pages). Republishing the page from the owner app rebuilds its public files.
- **The order book** (each page's Durable Object, below).

## Open orders: the order book

Since release 2 a page's guest orders live in its order book Durable Object (`order-book-object.ts`, `domain/order-book.ts`), not in D1. The object keeps keys and states for 2 days, then prunes them; the contents of an order nobody answered are sealed on its row under an hour key that goes within hours. A point-in-time restore of the object brings such a row and its old key back, but contents past 60 minutes are never returned.

- A D1 restore never touches it. Orders waiting at the counter stay waiting, staff can still confirm or ignore them, and a guest's cancel still works. There is nothing to export or re-import, so no new code is needed for this.
- The older plan line "rebuild the order-check objects from D1's orders" no longer applies: D1 has no orders to rebuild from.
- What staff do after a restore:
  1. **Connect the phones again** if they were connected after the backup. Pager phones and cashier-mode phones are D1 rows (`pager_push_subscriptions`, `counter_locks`), so they go back to the backup. A page with no connected phone answers every new order with "Not sent". Owner app > Pager devices > Connect this device, or turn cashier mode on again.
  2. **Sign cashiers in again** with their PINs. PINs changed after the backup go back to the old ones.
  3. **Fix stamps given after the backup.** A stamp is a D1 row, so it is gone, but the order book remembers the order as stamped and refuses a second stamp on it. Owner app > Loyalty stamps > Fix a guest's stamps adds it back.
  4. **Remove again** any guest removed after the backup (Loyalty stamps > Remove a guest), because their card comes back.

## Nightly totals: nothing counted twice

- The order book writes each finished day once, 15 minutes after the page's local midnight, as one row per page per day (`page_order_days`, primary key page and day). A second run rewrites the same row from the object's rows and never adds to it.
- The restore leaves `page_order_days` as it is. So days written after the backup stay, and no day is written twice.
- The tap counter works the same way: the hourly rollup writes each finished local day once per time zone (`tap_rollup_days`) and replaces that day's rows in `page_tap_days`, never adds to them. The restore leaves both as they are.
- Check: run `nightly-totals` before and after the restore. The same days with the same counts must show, and each day only once.

## Steps

Fill the inputs in Run workflow. `slug` is the café's page slug (Test Café: `test-cafe`).

0. **Bucket, once** (WRITES: creates one bucket). Action `backup-bucket`. It makes the private bucket `nextap-staging-backups` if it is missing, with a rule that deletes every file after 30 days, and shows that its public r2.dev address is off. The repository is public, so exports never go to run artifacts or the log, and links Wrangler prints are blanked. The token needs R2 edit permission; if this step is refused, the owner adds it to the staging token.
1. **Backup** (read-only on D1). Action `backup`. It exports the whole staging D1, compresses it and keeps it in the private bucket as `d1/<run ID>.sql.gz` for 30 days. Write down the run ID (the number at the end of the run's address).
   For the drill: take the backup, then change something visible on the café (a product price, the loyalty reward text), so the restore has something to put back.
2. **Totals before** (read-only). Action `nightly-totals`, slug. Keep the summary.
3. **Plan** (read-only). Action `restore-plan`, slug, `backup_run` = the run ID from step 1. It exports staging as it is now, works out what differs for that café only, runs the change on an in-memory copy with foreign keys on, and checks the result there. It fails, and changes nothing, if the copy shows any other business changed, a café row that does not match the backup, or a new foreign-key problem. Its summary lists per table how many rows it would delete, update and insert. `restore.sql` and the export it planned from are kept in the private bucket as `restore/<run ID>-restore-plan.tar.gz`.
4. **Apply** (WRITES staging). Action `restore-apply`, the same slug and `backup_run`, and `confirm` = the slug again. It plans again from a fresh export, applies `restore.sql` with `wrangler d1 execute --remote --file`, exports again and checks: the café's rows equal the backup and no other business changed. The summary shows the Time Travel point from before the write, and the private bucket keeps the before, after and plan files as `restore/<run ID>-restore-apply.tar.gz`.
5. **Totals after** (read-only). Action `nightly-totals` again; compare with step 2.
6. **Staff steps** from "Open orders" above, then place one test order on the guest page and check it reaches the phone.

If step 4's check fails, the whole database can go back to the Time Travel point in step 4's summary (`wrangler d1 time-travel restore nextap-staging-app --bookmark <point>`, run as a workflow job after the owner's go-ahead). On staging that also undoes other test changes made in those minutes.

Limits: the café must exist in the backup, and the database must still have the backup's columns (restore before a migration that changed a table, or restore into a database at the same migration). If the café's slug moved to another business since the backup, restore by business id with the script's `--business`.

## Drill record

2026-12-14, staging, Test Café (`test-cafe`), backups in the private bucket:
- Bucket: run 49308388039 made `nextap-staging-backups` (30-day delete rule, r2.dev off).
- Backup: run 49308569167 at 16:25 Cairo; the log shows the export link as hidden and the run has no artifact. Card ending 919 had 1 stamp.
- Change after the backup: the owner gave one more stamp as cashier Mona at about 16:27 (card at 2 of 6).
- Totals before: run 49309168422: 1 card, 2 stamps, 2 stamp records, 2 pager phones; no nightly rows yet.
- Plan: run 49309326582, rehearsed on a copy, passed: `loyalty_cards` 1 update, `loyalty_events` 1 delete, nothing else.
- Apply: run 49309496227, 2 rows written; check passed (the café's rows match the backup and no other business changed). Time Travel point before the write is in its summary.
- Totals after: run 49309683126: 1 card, 1 stamp, 1 stamp record, 2 pager phones; nightly rows unchanged (none yet).
- Staff steps: none needed; the phones and PINs were unchanged after the backup, and the removed stamp was a cashier stamp with no order behind it.
- Not covered by this drill: the nightly totals had no rows yet (first one after 00:15 Cairo), and no photo or page change was restored.
