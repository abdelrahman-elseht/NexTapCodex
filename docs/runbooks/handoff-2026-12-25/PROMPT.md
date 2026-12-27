# Prompt to continue the NexTap UI/UX refactor

State written on 2026-12-25 at about 23:10 Cairo time, after all running work had finished and was pushed. Branch head then: `b78f0caf`. Trust the branch over this file.

You continue the UI/UX refactor of NexTap: the `NexTapCodex` repository, branch `claude/uiux-refactoring`. Nothing the product does today may get lost. Nothing on this branch is live.

## 1. Read first, in this order

1. `AGENTS.md` and `CLAUDE.md`. Their Windows paths and `npm.cmd` are for the owner's computer; in a cloud session use the Linux forms. Where `docs/runbooks/CLAUDE_ORCHESTRATOR_HANDOFF.md` or an older handoff disagrees with this file, this file is newer (they describe other branches and older work).
2. `docs/runbooks/handoff-2026-12-25/`: `INDEX.md`, then `PICTURES.md` (unbuilt drawings first), then only the report you need in `reports/`.
3. `docs/specs/ui-refactor/TASKS.md` (every task, "Rules for every page", open decisions), `INDEX.md` in the same folder, and the spec of the page you work on (`*_SCREEN.md`, `CASHIER.md`). `inventory/` lists everything each old page did: it is the "nothing may be lost" check.
4. The owner's design method, the `ui-ux-refactoring-skill` repository (same GitHub account, read only). Use it for every page. The `components` repository there has light animated components to reuse where they help.
5. `git log --oneline -60` on the branch, to see what was pushed after this file.

Short paths below: `reports/` and `tools/` are inside `docs/runbooks/handoff-2026-12-25/`; `*.md` spec names are in `docs/specs/ui-refactor/`; `domain/` and `routes/` are under `workers/phase1-foundation/src/`.

The older handoff `docs/runbooks/handoff-2026-12-24/` is history: most of its "do next" list is done.

## 2. How to work with the owner

- Answer in simple, short English (the owner often writes in Egyptian Arabic).
- Show pictures of real screens at phone size, in English and Arabic, with real-looking cafe words, never test text.
- With each choice, first say who sees the page, when, and what is wrong today. Then at most two options and your recommendation. One screen at a time.
- Do not build a new design before the owner picks. Record each pick in the spec the same day. Follow the choices already in the specs.
- Check in the running app before you say what it does. Say what was checked, what failed and what was not checked.

## 3. How the work is run

- The main session only plans, hands out, checks and reports. It guards against drift and regressions, and does not code.
- Few sessions at once: at most 4 building. Testing may run beside them.
- One session per piece of work, small pieces, short reports. The session that builds a page never tests it.
- Each page goes: pictures, the owner picks, the pick is written in the spec, a fresh session builds it, a separate session tests it like a cafe owner and a customer, bugs go back to the builder, retest.
- Two sessions never edit the same files. Pull before starting and before every push.
- Save tokens: no work the owner did not ask for.

## 4. Design rules the owner taught

- One everyday question or goal per screen, one main button, nothing competing with it. If they must stop to understand it, it is wrong.
- Compact: small tags, no wasted space, no long scrolling. Rare things are closed lines that show their current value.
- Plain words an ordinary cafe owner understands. A number example wherever a choice needs one.
- Show the real result while they edit. Changes save by themselves with "Saved" and Undo where that suits. Things you can edit look like boxes with a pencil.
- Ranges say what they cover ("45 days", not "All", when only 45 days are kept). Cafe time everywhere, shown as AM/PM and named ("Cairo time"). Arabic digits typed in number boxes become 0-9.
- White space, no cards inside cards, no coloured badges, one row open at a time, chosen items dark with white text, flat buttons that react. Existing tokens and shared parts only.
- English and Arabic are equal, right to left included. Customers are «العميل / العملاء». Help lessons and pictures change with their page.
- The app and Help use formal, simple Arabic.
- Text the owner writes for guests has a clearly named English place and Arabic place on the same screen.
- Cashier screens: assume the cashier knows nothing about phones. Plain buttons with words, numbered steps with small pictures.
- Figures per staff member matter: keep them on the first screen.
- Animations: optimised micro-animations that give correct feedback. Never drop or re-time an animation of the customer page.

## 5. Limits

- Commit and push only to `claude/uiux-refactoring`. Never `main`, `staging` or `release/staging`. No pull request, merge or deploy unless the owner asks.
- No options that change the architecture or the cost. Get the most from data already saved and requests already made. An exception needs a calculation proving no added cost, and low risk; the owner still prefers to avoid it.
- No database migration, remote resource, DNS, real customer data, real invitations or live AI calls without asking.
- Customer script limits: cart.js 11,870 and group-cart.js 8,910. Raising any limit needs the owner's own OK.
- The repository is public. No names, emails, secrets, customer data, AI names, Co-Authored-By lines or session links in anything pushed. Do not rewrite old history.
- Commit author AND committer: `NexTap <dev@nextap.invalid>` (set `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`, merges included). Check `git log --format=fuller` before every push.

## 6. What is done

Built and pushed, **not live**. "Tested" means a separate session tried it in a local copy, not on real phones.

| Part | Main commits | Separate test |
|---|---|---|
| Urgent fixes F-1 to F-21, orders that ring no phone, cashier page, one-order screen, waiter page, connected phones, order history (45 days), Sales, Products, Home and menus, one-card offer screen | before `f9a9f2ca` | Passed earlier |
| Offers ask for their items' choices; offers and planned changes on cafe time | `e58c30b1` `89c1bf76` `341528cb` `d5438f96` `c3121e44` `b51e91ab` | Mostly passed: `reports/offer-options-test.md` (its last fixes came after some of its findings, see section 7) |
| Team page, helper access, phone removal | `88dd50fb` `bc0f5a5d` `fece2d6e` `369d0165` `8207a127` | Passed after fixes; real e-mail invites not tried |
| Sales with page presses (old Stats page gone) | `305f392b` | Passed |
| Page editor: first screen, hours, name/logo/cover, photos | `c03cfc3c` `996e4d65` `62d2af16` | Passed |
| Services, reviews, locations, questions; card button; two-phone "Keep my change" | `5eec0aa9` `e70109cb` `84d1a244` `ae910627` `52b46462` | Passed except phone Back (section 7): `reports/lists-test.md` |
| Phone and links, saved contact, footer, payments | `a02119bd` `f79d2a2a` `c5770764` | Passed; Orange Cash not tried on a real line |
| Page style, words, WhatsApp messages | `1e146f6c` | Passed with small items: `reports/page-style-test.md` |
| Ordering, tax and service, About, Wi-Fi | `dd2ed011` `81fdc2dc` | Passed: same guest totals as `24da8a90` for table, delivery and pickup |
| Offers at checkout, with "Make your own" | `5ef9f912` `495bff18` | Money and layout passed at `9922e183`; the fixes in `495bff18` not rechecked: `reports/checkout-offers-test.md` |
| Move and hide parts on the real page | `1a8516be` `b78f0caf` | Passed at `83987b5a`, both ways with two phones; the fixes in `b78f0caf` (clash message width, Wi-Fi "Keep my change") not retested: `reports/move-hide-build.md` |
| Keep typed text when signed out, sign-in messages | `6f55315d` | Passed |
| Account page, sign out other phones, staff phone picker, lesson after a failed save, sign-out clears the phone | `291d3fb5` `a7f6afdf` `b0e7775b` `3001e511` | Passed up to `f18ecc3b`; `3001e511` not retested: `reports/account-build.md` |
| Loyalty: three tabs, stamp card, staff, move a card, free item from the menu, last 14 days | `da10752a` `73a278b8` `92af1308` `6716e5ad` | Passed with one gap: phone number (section 7) |
| Cashier: PIN typing, camera refused, sold out today, waiter page link and QR | `86fd0bf5` `34792110` `9c130146` `325583b4` `d7218a73` | Mostly passed at `44aa3b69`, two problems (section 7). `d7218a73` (waiter link, "Done" words) not tested: `reports/cashier-test.md` |
| NexTap staff app: plain bugs, confirm before every one-press action, add a missing main page | `24bb8144` `e7aa4b5b` `8b4e1ab0` `53199e46` `6a01980c` `7594ce11` | Passed with three bugs (section 7): `reports/staff-app-test.md` |

Reports say what was not checked. Read that part before calling anything done. "Passed" rows with no report in `reports/` are reported by the earlier sessions and were not re-run for this file.

## 7. What is open, in order

Nothing below was started unless it says so.

### A. Bugs (no new design needed)

1. **Page editor, typed text can be lost on the phone's own Back.** Type in a box, then press the phone or browser Back at once: the last value can be lost (lists, name, About, delivery price). In-app Back and Done keep it. One builder could not reproduce it and blamed the test setup, but with the sign-in proxy it still lost the last box in some English runs at `5935e9d9` (`reports/lists-test.md`, round 5). Reproduce it first.
2. **Cashier, sold out while offline** (`reports/cashier-test.md`, P1): pressing "Sold out" with no connection showed no "No internet. It was not saved" message and the item looked sold out. It is not known whether the change reached the server. Find that out first.
3. **Cashier API, hidden items:** a signed-in cashier can mark an item the owner has hidden (200). The screen cannot reach it; the API should refuse (`domain/catalog-sold-out.ts`, `setProductSoldOut`).
4. **Staff app** (`reports/staff-app-test.md`): a double press on "Archive the colours" or "Assign the card" sends two requests, and Assign then shows a false error; a second person deciding an address request reads "This address request is no longer there"; "Create the page" is grey with no reason shown.
5. **Loyalty:** an 11-digit number that starts with `20` and has no `+` (for example `20115002003`) starts its own stamp card. Refuse it like the `01` rule (`domain/loyalty-keys.ts`, `cardPhone`). Also the default reward reads "free coffee" without "a".
6. **Order history:** "Older orders on this phone" still compares by day, so a phone-only order from a day the account lists is not shown there (`olderOnPhone` in `apps/owner/order-history/server.ts`). Sign-out already compares by id. Days load in pages: mark an order phone-only only once its day is loaded.
7. **Sold out after it is in the cart:** pressing Confirm leaves the sold-out line out of the order with no words, and Confirm stays enabled when everything is sold out. By reading the code, `24da8a90` did the same.
8. **Owner app offline just after opening:** "This screen stopped working. Orders may be waiting" can show above the page (`MadeOrders` in `workspace.tsx` not loaded yet).
9. **Lines for other orders:** dine-in, table note and service lines are never sent to anyone (table orders send no WhatsApp message). Decided: hide those three on the owner's screen, keep the saved text.
10. **Small:** the Arabic pickup line uses a Latin comma ("استلام, السبت"); one round of testing saw the Publish sheet on the style screen leave changes unpublished and it did not happen again (`reports/page-style-test.md`).
11. **Helpers, reported earlier, not rechecked:** a helper without the orders switch sees "Couldn't load your orders" instead of "You need edit access"; a helper with only Offers sees "New schedule" on Planned changes.
12. **Two tests fail** (`tests/unit/help-pictures.test.ts`) until the Help pictures are remade ("Then", item 3 below). Do not change the test.

### B. NexTap staff app (needs drawings and picks, except S-9)

Order: S-4 (failed publish has no repair button), S-9 (grey buttons say why; no pick needed), S-2 (ask before a plan change), S-6 (business list and create form apart), S-5 (Overview repeats Settings), then S-7, S-10, the rest of S-8. Ideas and file paths: `reports/staff-app-build.md`. Draw two or three together so the owner picks in one sitting. Left out for cost, new data or risk (tell the owner): S-13, S-14 undo, S-15, N-8.

### C. Page editor and team

- **Move and hide, not tried:** a brand-new empty business, its help lesson, a helper without publish access; at 320 px the "See my page" top bar title is cut to about one letter.
- **Today's news:** drawn (`PICTURES.md`, "Still open"), proposed, not approved. Ask, then build it last among the page editor.
- **T-4** (access removed while working): still to draw.
- **K-3:** move the older everyday-Arabic words (mostly Help) to formal Arabic.

### D. Cashier and waiter leftovers

The "can still arrive until" line after stopping delivery sits inside the closed "Stop orders" row on Pager devices: decide with the owner if it should show without opening it. O-51 (no new-order alert on a phone that only has the waiter page: needs a design and a yes), O-53 (cancelled or changed orders not shown to the waiter), O-54 search, O-55 (a new waiter phone starts empty), O-57 (call the waiter or bill). O-57 and O-55 are new features and need a yes. The owner chose to add only the waiter link among the missing screens (X-1 to X-14).

Rows in `TASKS.md` sections 1 to 7 that are not marked "Done" were not all rechecked one by one against the new screens. Check them before going live.

### E. Then

1. **Onboarding**, "the clean way", from `ONBOARDING.md`. Paused until everything above is done. Its old drawings are not available.
2. **Lessons and Help**, last. They only teach how to use features that already exist. New things missing from them: "Sold out today", the waiter link, the new page editor steps.
3. **Help pictures**, once, after the last design change: `node scripts/help-shots.mjs` (over 30 minutes in the cloud; `--topic <id>` for one lesson).
4. The final full test (section 12).

## 8. Picks and where they are recorded

| Pick | Recorded in |
|---|---|
| Every page editor screen; offers at checkout (and offers on whole menu, categories or items) | `PAGE_EDITOR_SCREEN.md` |
| Loyalty: three tabs, "Staff" tab, one press saves with Undo, move a card in the owner app only, free item picked from the menu with the catalog's categories, last 14 days as a Staff / Days switch | `LOYALTY_SCREEN.md` |
| Team page and roles; keep typed text; account as its own page; picker with search, grouped by type; lesson goes to the red box; formal Arabic | `TEAM_SIGNIN_SCREEN.md` |
| Camera refused: photo button and very simple steps; any cashier may mark sold out; only the waiter link among missing screens | `CASHIER.md`, `TASKS.md`, `WAITER_SCREEN.md` |
| Staff app: keep three buttons and ask before closing a page; button to add a missing main page; Approve and Reject on each address request; ask before the last three one-press actions | `TASKS.md` section 8 |
| Analytics inside Sales | `ANALYTICS_SCREEN.md` (comparing with the previous 30 days is not approved) |
| Landing page direction (paused) | section 14 |

## 9. Decided for the owner, and they may still change it

- Signing out clears the owner's and guests' data from the phone, after a warning and a download (`TEAM_SIGNIN_SCREEN.md`). Order alerts continue after sign-out, as before.
- A waiter's "Done" stays on that waiter's phone, and the page says so.
- Without "Publish changes", a helper can only prepare an offer that starts now and waits for Publish; they cannot set a later start, move a published change's end or re-date what guests see.
- "On orders from" counts the total after free or cheaper items, as the cart did already; the card now says so. A new free delivery offer starts at 200.
- The "English | Arabic" switch was extended from About to the name, location and list cards.
- A picked time zone moves both the opening-hours zone and the page's clock at publish.
- The dine-in, table note and service message lines will be hidden (section 7, "Lines for other orders").
- A warning when the loyalty free item leaves the menu was not built: it needs a database change. Ask if they want it.

## 10. Tests

Run for this file in a cloud container:

| Check | Commit | Result |
|---|---|---|
| Types, architecture, docs, file budget, encoding, stories, customer view, lint | `7594ce11` | Pass |
| Full `vitest run` (4,301 tests, in four parts) | `7594ce11` | 2 fail, both in `tests/unit/help-pictures.test.ts` (Help pictures not remade); 2 skipped |
| Types, file budget, customer view, lint of the owner app, screen tests | `b78f0caf` | Same 2 fail. One public order journey failed once under load and passed alone |

The browser set (`test:e2e`) was not run for this file.

**Known gaps in testing of the newest work:** `b78f0caf`, `495bff18`, `3001e511` and `d7218a73` had no separate tester.

**Failed already on the start commit `24da8a90`, so not caused by this work:** `journey-edge` E7, E8 at 320 px and F1; `leads-inbox`; `site-templates-guest-page` "Arabic prices stay on one line" (320, 390); `journey-j10-templates-across` (receipt contrast); staff e2e `staff-directory` (language switch) and `staff-full-journey` (timeout). Check any other failure against that commit before blaming new work.

**Never done:** real phones (ring, alerts, camera, photo of a code, QR scan, share sheet, a real keyboard over the Confirm button), iPhone or Safari, screen readers, real e-mails, real WhatsApp, a real Orange Cash line, a hosted or deployed copy, live AI. The full browser test set was not run after the last builds.

## 11. Running and checking

- `npm ci`. Full gate: `npm run check:all` (`npm test` alone takes 20 to 30 minutes in a cloud container: run it in the background).
- Browser tests: `npm run test:e2e -- <file> --workers=1 --trace off`, one run at a time (ports 8787, 4193, 4194). Set `NEXTAP_EVIDENCE_DIR` to a folder outside the repo and restore `tests/e2e/.playwright-mcp/` after.
- In a cloud container never run `playwright install`. If Playwright asks for a newer browser build than the one in `/opt/pw-browsers`, make a folder of links under the asked names to the installed ones and set `PLAYWRIGHT_BROWSERS_PATH` to it (`help-shots.mjs` wants `/opt/pw-browsers` itself). A test that fails only while saving its video is not a product bug.
- Local app: Worker `PLAYWRIGHT_RUN_ID=<name> node tests/e2e/start-local-worker.mjs` (8787, fresh data); owner app `node node_modules/vite/bin/vite.js --config apps/owner/vite.config.ts --host 127.0.0.1 --port 4194 --strictPort`; staff app the same with `apps/staff/vite.config.ts`, port 4193 and `NEXTAP_LOCAL_BROWSER_IDENTITY=staff`.
- Owner test sign-in: headers `x-local-test-owner: phase2-owner`, `x-local-test-owner-email: owner@example.test`; business `biz-test-001`, page `page-test-001`. Staff: `x-local-test-staff: test-admin`. Extra headers are missing on saves sent while a page closes: use `tools/testing/sign-in-proxy.mjs.txt` (copy without `.txt`, port 4295) or a real sign-in.
- Real e-mailed-code sign-in locally: after seeding, restart `wrangler dev` on the same `--persist-to` with `--var LOCAL_TEST_AUTH:false`; the code is prefilled.
- A helper for tests: insert rows into `owner_business_grant_state` (biz-test-001), `owner_identities` (issuer `https://nextap.cloudflareaccess.com`) and `owner_memberships` (kind `staff`) with `wrangler d1 execute --local`. Invites cannot be redeemed locally.
- Real screens in English and Arabic: `buildApp` and `startApp(root, {build, locale})` from `scripts/help-shots/app.mjs`. Its browser freezes the clock and bundles reads into `POST /owner/batch`; `setOffline` does not cut requests there, abort them with `page.route`. Orders need the pager `ratelimits` bindings and a push subscription, or the order route answers 503.
- The demo page's business type is `general`; set `business_pages.business_type_preset_id='restaurant'` to see table service. Scheduled jobs locally: `GET /cdn-cgi/local/scheduled?cron=*%2F5+*+*+*+*`. Publishing a planned change through the owner API needs header `x-owner-schedule-page-publish-module-revision: 1`.
- Every page is checked in the running app in English and Arabic, at 320 and 390 px and on a big screen, with unsaved changes, a lost connection and two browsers open.
- Dated offers start and end on a job that runs every 5 minutes. A product photo has two crop steps, so Confirm is pressed twice.
- Drawing new pictures: `tools/drawing/` (copy without `.txt`; `parts.mjs` is the shared look; needs `npm i @fontsource/ibm-plex-sans @fontsource/ibm-plex-sans-arabic lucide-static` in a scratch folder given as `DRAW_DEPS`). In Arabic pictures wrap numbers with spaces or ranges in `<bdi dir="ltr">`.

## 12. The final full test, before going live

- Everything together, compared with the start commit `24da8a90`: nothing the product did may be lost.
- The full gate and the whole browser set. Remake the Help pictures first.
- Sign-out with a real cookie session; "Stop the ring" with a test order.
- Move and hide: a helper without publish access, a new empty business, an Arabic guest page with Arabic text.
- A timed browser run of the customer page's animations.
- Then real phones: ring, alerts, camera, photo of a code, iPhone.

## 13. Going live, only when the owner says so

Order: database migration `0058_order_history`, then the staff Worker, then the owner Worker and app together (the Worker before the app). Then publish every live cafe page again, because older published pages keep the old scripts and the old offer price rule, and ask for item choices only after their next publish. No other migration was added on this branch. `release/staging` takes changes only by a pull request that the owner merges; an old pull request from a work branch to `main` (#46) must not be merged.

## 14. The landing page (paused)

Paused by the owner; do not continue until they ask. Its files are not in this repository: the owner has them. Real plan prices and the WhatsApp number are needed from the owner first.

## 15. What only the owner can do

- Try the Orange Cash code (`*7115*7*number*amount#`) once on an Orange line, and scan one printed pale gold QR code.
- Try the cashier camera screen on a real iPhone and a real Android phone.
- Give real plan names, prices and the WhatsApp number (landing page).
- Say yes or no to: Today's news, the loyalty free-item warning (database change), the choices in section 9.

## Start

Read section 1, check what was pushed since this file, and send the owner one short message: what is finished, what you do next, and anything that waits for them. Then continue from section 7.
