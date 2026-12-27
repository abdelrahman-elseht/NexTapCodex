# Prompt to continue the NexTap UI/UX refactor

State written on 2026-12-26 at about 07:15 Cairo time. Branch head then: `86d48b21`. The handover zip was made just before the two last results below; this file and `reports/` are newer than it. Trust the branch over this file. It replaces the prompt of 2026-12-25.

You continue the UI/UX refactor of NexTap: the `NexTapCodex` repository, branch `claude/uiux-refactoring`. The guest, staff and owner screens are built. **You start with onboarding (new café setup), the last screens, in the same style and method as the screens already built.** Nothing the product does today may get lost. Nothing on this branch is live.

## Continue from the last point reached

Do not start over and do not redo finished work. Work was still running when this was written, so **first check how these ended**: read `git log` on the branch and the newest reports, then update section 6 for yourself.

| Running piece | What to look for |
|---|---|
| Test of the ring-off change (`1a8c02c4`): a new order shows under "New" at once | Pass or bugs (`reports/cashier-test.md`) |
| Publish with the internet cut, from Home and Products | Pass or bugs |
| Photo fix for staging, on its own branch from `release/staging` | Approved to prepare, not to merge |

Then fix any real bug they found, do the test-code work in section 8 step 1, and start onboarding (section 7). The new Cards screen and the whole browser set are already checked (section 6).

## 1. Read first, in this order

1. `AGENTS.md` and `CLAUDE.md`. Their Windows paths and `npm.cmd` are for the owner's computer; in a cloud session use the Linux forms. Where an older handoff or `docs/runbooks/CLAUDE_ORCHESTRATOR_HANDOFF.md` disagrees with this file, this file is newer.
2. `docs/runbooks/handoff-2026-12-26/`: `INDEX.md`, then `PICTURES.md` (the onboarding drawings), then only the report you need in `reports/`.
3. `docs/specs/ui-refactor/ONBOARDING.md`, then `TASKS.md` ("Rules for every page"), then the specs of the screens you reuse (`*_SCREEN.md`). `inventory/` lists everything each old page did.
4. `apps/owner/screens/onboarding/INDEX.md`: today's setup wizard, file by file.
5. The owner's design method (`ui-ux-refactoring-skill`, read only) and the `components` repository.
6. `git log --oneline -80`, to see what was pushed after this file.

Short paths below: `reports/` and `tools/` are inside `docs/runbooks/handoff-2026-12-26/`; spec names in capitals are in `docs/specs/ui-refactor/`; `domain/` and `routes/` are under `workers/phase1-foundation/src/`. Older tools and pictures are still in `docs/runbooks/handoff-2026-12-25/`.
The full handover pack (every drawing at full size, test screenshots, scripts, the paused landing page and the stand photos) is in `docs/runbooks/handoff-2026-12-26/zip/`, as one zip cut into parts. The owner chose to publish it. Join it only outside the repository and do not commit its contents again.

## 2. How to work with the owner

- Answer in simple, short English (the owner often writes in Egyptian Arabic).
- Show pictures of real screens at phone size, in English and Arabic, with real-looking cafe words, never test text.
- With each choice, first say who sees the screen, when, and what is wrong today. Then at most two options and your recommendation.
- Do not build a new design before the owner picks. Record each pick in the spec the same day. Follow the choices already in the specs.
- Check in the running app before you say what it does. Say what was checked, what failed and what was not checked.

## 3. How the work is run

- The main session only plans, hands out, checks and reports. It guards against drift and regressions, and does not code.
- Few sessions at once: at most 4 building. Testing may run beside them.
- One session per piece of work, small pieces, short reports. The session that builds a screen never tests it.
- Each screen goes: pictures, the owner picks, the pick is written in the spec, a fresh session builds it, a separate session tests it like a cafe owner and a customer, bugs go back to the builder, retest.
- Two sessions never edit the same files. Pull before starting and before every push.
- Save tokens: no work the owner did not ask for.

## 4. Design rules the owner taught

- One everyday question or goal per screen, one main button, nothing competing with it. If they must stop to understand it, it is wrong.
- Compact: small tags, no wasted space, no long scrolling. Rare things are closed lines that show their current value.
- Plain words an ordinary cafe owner understands. A number example wherever a choice needs one.
- Show the real result while they edit. Changes save by themselves with "Saved" and Undo where that suits. Things you can edit look like boxes with a pencil.
- Ranges say what they cover. Cafe time everywhere, shown as AM/PM and named ("Cairo time"). Arabic digits typed in number boxes become 0-9.
- White space, no cards inside cards, no coloured badges, one row open at a time, chosen items dark with white text, flat buttons that react. Existing tokens and shared parts only.
- English and Arabic are equal, right to left included. Customers are «العميل / العملاء». Help lessons and pictures change with their screen.
- The app and Help use formal, simple Arabic.
- Text the owner writes for guests has a clearly named English place and Arabic place on the same screen.
- Cashier screens: assume the cashier knows nothing about phones. Plain buttons with words, numbered steps with small pictures.
- Figures per staff member matter: keep them on the first screen.
- Animations: optimised micro-animations that give correct feedback. Never drop or re-time an animation of the customer page.

## 5. Limits

- Commit and push only to `claude/uiux-refactoring`. Never `main`, `staging` or `release/staging`. No pull request, merge or deploy unless the owner asks.
- No options that change the architecture or the cost. Get the most from data already saved and requests already made. An exception needs a calculation proving no added cost, and low risk; the owner still prefers to avoid it.
- No database migration, remote resource, DNS, real customer data, real invitations or live AI calls without asking. Reading a menu with AI costs money: do not make it read more than today.
- Customer script limits, all nearly full: cart.js 11,870 (no byte left), cart-order.js 2,926 (no byte left), group-cart.js 8,910. Prefer changing the published data on the server. Raising a limit needs the owner's own OK.
- The staff app's first file must stay small: do not statically import `staff-api` or `staff-state` from `main.tsx` or `staff-rights.tsx`.
- The repository is public. No names, emails, secrets, customer data, AI names, Co-Authored-By lines or session links in anything pushed. Do not rewrite old history.
- Commit author AND committer: `NexTap <dev@nextap.invalid>` (set `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`, merges included). Check `git log --format=fuller` before every push.

## 6. Where things stand

Built, pushed and tried by a separate session in a local copy (not on real phones): the urgent fixes, cashier and waiter pages, order history and Sales, Products and offers (with checkout offers), the whole page editor (with Today's news), Home, menus, Wi-Fi, sharing, Loyalty, Team, sign-in, account, the staff app (S-1 to S-10), "access turned off", the Team invite screen and formal Arabic. A check against the old app found a few small things missing; they were put back, except one staff button left out on purpose (section 10). See `reports/nothing-lost-check.md`.

Also fixed and tested since the last prompt: photos changed but not published no longer block "Sold out" and timed offers; names in Arabic only save on an Arabic page; cafe time in Order history; typed text and delivery price on the phone's own Back; sold out on the cashier, in the cart, in offers and on a stale page; offer end dates; mistyped loyalty numbers.

**The last pieces** (see "Continue from the last point reached" for what is still to check):

| Piece | State when this was written |
|---|---|
| Staff card screen, option 1 (a short row per card, a sheet) | Built (`6c9b3225`) and passed its separate test. The list shows a short code (first 8 characters of the batch plus the card number), the sheet shows the full number, search finds both. Not checked: the Arabic conflict message, retired cards, 1440 px. Decided: editors and publishers keep the blocked screen |
| Ring off | Built and pushed (`1a8c02c4`): a new order shows under "New" on the cashier phone at once. Test running. Left as it is: on the owner's phone with the ring off, an open Orders screen shows a new order only when reopened, because making it live would add a server read per order |
| Publish with the connection cut | On the news screen it works. From Home and Products: being tested |
| Whole browser test set, at `8462298b` | No new real bugs. 26 of 44 files passed in the set; 11 still fail alone, some of them already on `24da8a90`. Full list: `reports/full-browser-run.md` |
| Photo fix alone, for staging | Being prepared. Merging needs the owner's yes |

## 7. FIRST: onboarding (new café setup)

A new owner meets this at first sign-in: `/owner/businesses/:b/pages/:p/setup`, code in `apps/owner/screens/onboarding/`. A working wizard exists in the older look (only its style screen was remade). Second-round drawings exist, **proposed, not approved, nothing built**: `PICTURES.md`, `ONBOARDING.md`.

**What is wrong today** (checked in the running app without the AI photo reader, before the last language pass): 15 screens to publish; the café name is asked again although NexTap typed it; without the AI the menu step offers a spreadsheet or a button that leaves setup; with no menu, later screens are empty; Publish is grey at the end because WhatsApp was never required earlier.

### Screen by screen

"Drawn" means in the second-round drawings. None of the 16 is built as drawn.

| # | Screen | Drawn | Today's code | What is missing |
|---|---|---|---|---|
| 1 | Welcome, name, logo, cover, menu and social photos | Yes | `steps/welcome.tsx` | New look; menu language question (below); PDF menus (photos only today) |
| 2 | Name and photos (top of the page) | Yes | `steps/name-area.tsx` | New look; fill in the name NexTap typed and say where each value came from |
| 3 | Opening hours | Yes | `steps/hours.tsx` | New look; several groups of days not drawn; today's screen also has About |
| 4 | Style | Yes | `steps/style.tsx` (body already in the new style, also used by the page editor) | New frame; colour search and more palettes not drawn |
| 5 | Contact | Yes | `steps/quick.tsx`, one long form | New screen; WhatsApp or phone required here; "Add more" list and Wi-Fi not drawn |
| 6 | Services | Yes | `steps/services.tsx` | New look; the turned card (button and WhatsApp message) not drawn |
| 7 | Check the page and publish | Yes | checkpoint screen; publish only at the end today | Publishing here depends on pick 1 |
| 8 | Live, with QR code | Yes | `steps/done.tsx` (end only: share, copy, link to QR) | New screen mid-flow, with the QR shown and printable (pick 1) |
| 9 | Add your menu | Yes | `steps/menu.tsx` | New look; PDF; typing items inside setup when there is no AI reader (not drawn) |
| 10 | Check your menu | Yes | the importer's preview, then a checkpoint | New screen; the item window, adding a category, moving items, turning an item into an add-on not drawn |
| 11 | Choices per category (drawn as 12) | Yes | `steps/options.tsx`, `steps/prep-times.tsx` | New look; the item window and "ready in" time not drawn |
| 12 | Item photos (drawn as 11) | Yes | `steps/media.tsx`, `photo-check.tsx`, `photo-review.tsx` | New look; checking unsure photos, add-ons and flavours not drawn |
| 13 | Opening offer | Yes | `steps/offers.tsx` | New look, with the built offer card; the item window not drawn |
| 14 | Ordering (order types, delivery, tax, service, tables, two offers) | Yes | `steps/cart.tsx` (tax, service, delivery) | New screen; number of tables is not in setup today; the cart as the customer sees it not drawn |
| 15 | Publish the menu | Yes | `steps/publish.tsx` | New look; the confirm sheet and the list of skipped steps not drawn |
| 16 | Done | Yes | `steps/done.tsx` | New look |

### First onboarding work: the drawings, before anything is built

1. **Correct the order in the drawings: choices come before item photos.** The owner decided it, recorded in `ONBOARDING.md`, table "Decided", row E: "Photos | After options and add-ons." The second-round drawings (and the "Proposed flow" table in that file) show photos first; correct both.
2. **Draw what was never drawn:** loading and AI reading states; errors, lost connection and resume; the menu without the AI reader; screens for plans without ordering or without a menu; the item window; the turned service card; and the other windows and states named in the last column above.
3. Then build, after the two picks below.

**Nothing may be lost.** Read the wizard's `INDEX.md` first: uploads and AI reading, the one-tap photo check, About, Wi-Fi, the order times notice before Publish, "publish without them", resume after closing, and saving only on a step change (an owner decision that keeps requests low).

### What the owner already decided

The table in `ONBOARDING.md` ("Decided"): start from round one's option 3; never ask name or location twice; hours on the third screen; style D with an enlargeable preview; every step shows what NexTap chose; per step choices for contact, services, menu, photos, options, offers, cart, publish and QR.

### Ask at the start (picks were never made)

1. **When does the page go live?** A (recommended): after the page part (screen 8), with the QR; the menu is added after and Home offers to continue. This adds one publish per new café. B: one run, one publish at the end.
2. **Where do the small settings go** (questions, announcement, bottom words, empty cart words, save contact, loyalty, time between stamps, extra time on orders, lessons)? A (recommended): a short "Finish your page" list on Home. B: one more screen in setup.

Also tell them, and recommend: screen 1 can ask "Which language do you write your menu in?". Today it comes from the staff app's language when the page is made and the owner can never change it, so an Arabic-only café may be forced to type English names. It needs no database change: write `language` and `direction` in the profile draft (`domain/page-language.ts`), move the typed name to the matching slot, save at once, ask only while no product exists. `routes/owner-counter.ts` (cashier ready-time words) still reads the page row's language. Checked in code, not run.

Also check before building: whether PDF menus can be read without raising reading cost, and that nothing needs a database change.

### Run it locally

Start the Worker and the owner app (section 11) with `NEXTAP_LOCAL_BROWSER_IDENTITY=owner` for vite; then as staff (`x-local-test-staff: test-admin`) `POST /admin/businesses` and `POST /admin/businesses/<id>/pages`; the owner app then opens `/setup`. Drawing scripts: `tools/drawing/` (`draw-setup`, `draw-choices`, `parts.mjs`).

## 8. Then, in this order

1. **Test code only (no product change), after checking the ring-off test** (`reports/full-browser-run.md`):
   - Update the tests the redesign made old: `analytics-settings` and `journey-j8` (`/analytics` now opens Sales); the `journey-j8` CSV step (History has 7, 30 and 45 days, no "All"); `journey-j3` ("Cashier phone" needs an exact match; its loyalty checks after that line did not run, so run them).
   - Stop video saving from failing tests in the test helper (`tests/e2e/journey-helpers.ts`).
2. **Lessons, Help and their pictures.** Ask the owner first which model to use. Lessons only teach features that exist. Missing from them: "Sold out today", the waiter link, the new page editor steps, the new setup. Then remake the pictures once: `node scripts/help-shots.mjs` (over 30 minutes in the cloud; `--topic <id>` for one lesson). Two tests in `tests/unit/help-pictures.test.ts` fail until then.
3. **Ask yes or no:** three waiter features (O-51: an alert for a new order on a phone that only has the waiter page; O-55: a new or lost waiter phone starts empty; O-57: a table calls the waiter or asks for the bill) and a warning when the loyalty free item leaves the menu (needs a database change).
4. **NFC card links on the live system.** Staff make cards and the download writes `<public address>/c/<token>` into the tag and the QR (`domain/manufacturing.ts`), but only `/local/live/c/:token` exists (`routes/domain.ts`), which works on a test computer only. The same on the start commit. Build the live link before any card is handed out. It may need DNS or routing, so ask first.
5. **Final full test**, then real phones (section 12).
6. **Go live**, only when the owner says so (section 13).

The landing page stays paused (section 14).

### Smaller open items and things never tried

- Missing-name message on an Arabic page: tried for a product only, not for a category, choice or offer.
- Sign out from the "access turned off" screen with a real cookie session.
- "See my page" title on move and hide at 320 px.
- The new ring button words (O-12, O-13) were not all seen by a tester; the tap screen and owner phone ring were checked only partly.
- A stale delivery or pickup page still sends a line that sold out meanwhile, flagged for staff (as before).
- New café time zone: a test page shows "UTC" in Opening hours; check a real new café gets Cairo.
- "Publishes not finished" in the staff app is always empty: nothing writes `publication_candidates`.
- "Last downloaded" in Order history shows only on the 45-day view. Ask whether that is wanted.
- Rows in `TASKS.md` sections 1 to 7 not marked "Done" were not all rechecked. Check them before going live.
- Left out for cost, new data or risk (tell the owner): staff S-13, S-14 undo, S-15, N-8.

## 9. Picks and where they are recorded

| Pick | Recorded in |
|---|---|
| Page editor screens, offers at checkout, Today's news (option 1, with how long) | `PAGE_EDITOR_SCREEN.md` |
| Loyalty tabs, staff, moving a card, free item, last 14 days | `LOYALTY_SCREEN.md` |
| Team and roles, account, picker, lessons behaviour, formal Arabic, access turned off | `TEAM_SIGNIN_SCREEN.md` |
| Cashier: camera refused, sold out by any cashier, waiter link only, stop-order line also under the closed row | `CASHIER.md`, `WAITER_SCREEN.md`, `TASKS.md` |
| Staff app: confirm before one-press actions, missing main page button, address requests, S-4, S-2, S-6, S-5, S-7 and S-10 (option 1 each), card screen option 1 | `TASKS.md` section 8 |
| Analytics inside Sales | `ANALYTICS_SCREEN.md` |
| Onboarding decisions | `ONBOARDING.md` |

## 10. Decided for the owner, and they may still change it

- Signing out clears the owner's and guests' data from the phone, after a warning and a download. Order alerts continue after sign-out.
- A waiter's "Done" stays on that waiter's phone, and the page says so.
- Without "Publish changes", a helper can only prepare an offer that starts now and waits for Publish.
- "On orders from" counts the total after free or cheaper items. A new free delivery offer starts at 200.
- The "English | Arabic" switch was extended from About to the name, location and list cards.
- The dine-in and service message lines are hidden (nobody received them); the table note stays because guests see it.
- A picked time zone moves both the opening-hours zone and the page's clock at publish.
- The old "Start a new schedule instead" button inside the staff planned-change form was not brought back: its own screen does it.

## 11. Running and checking

- `npm ci`. Full gate: `npm run check:all` (`npm test` alone takes 20 to 30 minutes in a cloud container: run it in the background). Also `npm run build:apps` then `npm run check:bundle-budget`, which `check:all` does not run.
- Browser tests: `npm run test:e2e -- <file> --workers=1 --trace off`, one run at a time (ports 8787, 4193, 4194). Set `NEXTAP_EVIDENCE_DIR` and `TPL_EVIDENCE_DIR` to folders outside the repo and restore `tests/e2e/.playwright-mcp/` after.
- In a cloud container never run `playwright install`. If Playwright asks for a newer browser build than the one in `/opt/pw-browsers`, make a folder of links under the asked names to the installed ones and set `PLAYWRIGHT_BROWSERS_PATH` to it (`help-shots.mjs` wants `/opt/pw-browsers` itself). A test that fails only while saving its video is not a product bug.
- Local app: Worker `PLAYWRIGHT_RUN_ID=<name> node tests/e2e/start-local-worker.mjs` (8787, fresh data); owner app `node node_modules/vite/bin/vite.js --config apps/owner/vite.config.ts --host 127.0.0.1 --port 4194 --strictPort`; staff app the same with `apps/staff/vite.config.ts`, port 4193 and `NEXTAP_LOCAL_BROWSER_IDENTITY=staff`.
- Test sign-in: headers `x-local-test-owner: phase2-owner`, `x-local-test-owner-email: owner@example.test`; business `biz-test-001`, page `page-test-001`; staff `x-local-test-staff: test-admin`. Extra headers are missing on saves sent while a page closes: use `docs/runbooks/handoff-2026-12-25/tools/testing/sign-in-proxy.mjs.txt` (copy without `.txt`, port 4295) or a real sign-in.
- Real e-mailed-code sign-in locally: after seeding, restart `wrangler dev` on the same `--persist-to` with `--var LOCAL_TEST_AUTH:false`; the code is prefilled.
- A helper for tests: rows in `owner_business_grant_state`, `owner_identities` (issuer `https://nextap.cloudflareaccess.com`) and `owner_memberships` (kind `staff`) with `wrangler d1 execute --local`; turning access off needs grants `active=0` and both grant revisions raised. Invites cannot be redeemed locally.
- Cashier in browser tests: `createLiveCafe`, `createStaff`, `lockCounterPhone`, `openCounterPhone` (`tests/e2e/journey-cashier.ts`). `setOffline` does not cut requests behind `page.route`: use `route.abort("internetdisconnected")`.
- Traps: a frozen browser clock (`clock.setFixedTime`, the help-shots browser) makes every ring button ignore taps. Set `timezoneId` to `Africa/Cairo`. The help-shots browser bundles reads into `POST /owner/batch`.
- The demo page's business type is `general`; set `business_pages.business_type_preset_id='restaurant'` to see table service. Scheduled jobs locally: `GET /cdn-cgi/local/scheduled?cron=*%2F5+*+*+*+*`. Orders need the pager `ratelimits` bindings and a push subscription, or the order route answers 503.
- Drawing pictures: `tools/drawing/` (copy without `.txt`; `parts.mjs` is the shared look; needs `npm i @fontsource/ibm-plex-sans @fontsource/ibm-plex-sans-arabic lucide-static` in a scratch folder given as `DRAW_DEPS`). In Arabic pictures wrap numbers with spaces or ranges in `<bdi dir="ltr">`.

## 12. Tests, and the final full test

| Check | Last result |
|---|---|
| Types, lint, architecture, docs, file budget, encoding, stories, customer view, bundle budget | All passed at `8462298b` |
| Unit and UI tests, full run | At `7594ce11` (2026-12-25): 4,301 tests, only the 2 Help-picture tests failed. Not re-run in full since; run it first |
| Browser set at `8462298b` | No new real bugs; some old tests to update (section 8, step 1) |

**Fail already on the start commit `24da8a90`, so not caused by this work:** `journey-edge` E7, E8 at 320 px and F1; `leads-inbox`; `site-templates-guest-page` "Arabic prices stay on one line" (320, 390); `journey-j10-templates-across` (receipt contrast); `site-templates-staff` (desktop); staff `staff-directory` (language switch) and `staff-full-journey` (timeout). Check any other failure against that commit before blaming new work.

The final test, before going live: everything together against `24da8a90` (nothing lost); the full gate and the whole browser set with Help pictures remade; sign-out with a real cookie session; "Stop the ring" with a test order; move and hide with a helper without publish access, a new empty business and an Arabic guest page; a timed run of the customer page's animations; then real phones (ring, alerts with the ring off, camera, photo of a code, QR scan, iPhone).

**Never done:** real phones, iPhone or Safari, screen readers, real e-mails, real WhatsApp, a real Orange Cash line, a deployed copy, live AI.

## 13. Going live, only when the owner says so

Order: database migration `0058_order_history`, then the staff Worker, then the owner Worker and app together (the Worker before the app). Then publish every live cafe page again: older published pages keep the old scripts and the old offer price rule, and ask for item choices only after their next publish. No other migration was added on this branch. Build the NFC card link first (section 8). `release/staging` takes changes only by a pull request the owner merges; an old pull request from a work branch to `main` (#46) must not be merged.

**Staging has one known bug today:** publish, change a product photo and save without publishing; then "Sold out" and timed offers do not reach customers, and the old photo can be deleted. Until fixed there, press Publish after changing a photo.

## 14. The landing page (paused)

Paused by the owner; do not continue until they ask. Its files are in the handover zip under `landing-page/`, with a README. Real plan prices and the WhatsApp number are needed from the owner first.

## 15. What only the owner can do

- Say yes or no to the photo fix on staging, and to the items in section 8, step 3.
- Try the cashier camera screen on a real iPhone and Android, and an order with the ring off.
- Try the Orange Cash code (`*7115*7*number*amount#`) once on an Orange line, and scan one printed pale gold QR code.
- Give real plan names, prices and the WhatsApp number (landing page).

## Start

Read section 1, check what was pushed since this file, and send the owner one short message: what is finished, the two onboarding questions with their pictures, and anything else that waits for them.

## 16. The handover pack (zip in parts)

In `docs/runbooks/handoff-2026-12-26/zip/`: four parts, `nextap-handoff.zip.part-00` to `part-03`, about 142 MB joined. Join them outside the repository and check the checksum.

Linux or Mac, from that folder:

```
cat nextap-handoff.zip.part-* > /tmp/nextap-handoff.zip
sha256sum /tmp/nextap-handoff.zip
```

Windows (Command Prompt), from that folder:

```
copy /b nextap-handoff.zip.part-00+nextap-handoff.zip.part-01+nextap-handoff.zip.part-02+nextap-handoff.zip.part-03 %TEMP%\nextap-handoff.zip
certutil -hashfile %TEMP%\nextap-handoff.zip SHA256
```

SHA-256 of the joined zip: `3cfdf713d1d00add894c7eec59f6fe73cdc1318accea6b1facac295feea52544`
