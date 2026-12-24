# Area A: Analytics and numbers — audit report

Scope: owner Stats page (apps/owner/screens/analytics.tsx, analytics-report.tsx, order-hours.tsx, tracking/), the numbers in order-history, loyalty and leads, staff Analytics (apps/staff/features/screens/operations.tsx analytics leaf, analytics-export.ts), and the Worker side (domain/taps.ts, order-hours.ts, profile-tracking.ts, routes/owner-order-hours.ts, owner.ts tracking routes, staff-tracking.ts, domain/analytics.ts, routes/taps.ts, the guest beacon).

Evidence: screenshots in `audit/analytics/shots/` (phone 390 AR and EN, 320 AR, desktop 1280 EN); page text dumps and results in `audit/analytics/data/`; specs `a1`..`a7` in the same folder.

Time zone facts: owner Stats, busiest hours and loyalty use the café's own zone (`page.timezone`, default Africa/Cairo, set when the page is made). Staff Analytics and the Leads date filter use UTC. Order history "Today" uses the phone's own midnight. So "today" means three different things.

---

## Live check summary

- Created cafés on the local Worker (tier 4 with menu, tier 1, tier 2, tier 3, branch). Tapped every tracked button and menu item on the guest page (24 elements). Sent one dine-in, one delivery and one pickup order (all 202). Captured the beacon body. Seeded 29 days of tap totals, 6 days of order totals, legacy staff rows and loyalty rows with the same tables the nightly jobs write.
- States seen in the browser: no data (new café), seeded data, tier 1, tier 2, tier 3 empty, moved 3 to 2 (and back), branch page (own numbers), loyalty numbers, staff empty and seeded, loading, failed (500), forbidden (403, forced), offline while open (dropped request), offline reload (browser error page).
- Not seen in browser: a real collaborator with no "See analytics" permission (forced 403 instead); a tap that reaches the report (see BUG A1 — taps never reach D1 locally); today's orders in busiest hours (needs the nightly run); owner CSV (none exists); the phone Order history with kept orders (needs a push device and a service worker).

Local limit that matters: the local Worker has no Analytics Engine binding (`TAPS` is only set by the staging build; root wrangler.jsonc has none). So guest taps are sent (beacon checked) and dropped. The owner counts stay at 0 locally unless rows are seeded. This is a local limit, not a product bug, but it means the live demo cannot show real tap counts.

---

## Screens

### A1 Stats page — route `/owner/businesses/:b/pages/:p/analytics`, apps/owner/screens/analytics.tsx (+ analytics-report.tsx, tracking/tracking-model.ts)

1. **For**: the owner or manager with "See analytics" (tracking:manage), to see how often guests pressed each button and menu item in the last 30 days, and the busiest order hours.

2. **Everything on it**
| Item | What it does | Saves / leads to | Shown when | Main / second / rare |
|---|---|---|---|---|
| Header "Stats" / "الإحصائيات" | page title | — | always | main |
| Description "How many people tap your buttons and menu items." | text | — | always | second |
| "Show me this page" / "وريني الصفحة دي" (help tour `tour.stats.*`) | opens the tour | — | when not loading and tier 3+ (`counted` help key) | second |
| Card "Last 30 days" / "آخر 30 يوماً" | list of rows: buttons (all buttons on the page, even at 0) and menu items (only items with a count) | reads GET `/tracking/report?lastDays=30` | tier 3, 4 | main |
| Row per button: Phone, WhatsApp, Directions, Instagram/Facebook etc., Reviews, Catalog, Wi-Fi, Save contact, Book now, branch names, payment methods | count | D1 `page_tap_days` | tier 3+ | main |
| Row per menu item | count, named from the page's visible products | D1 `page_tap_days` kind p | tier 3+, item had a tap | main |
| Line under the list "Counted through <date>. Today's taps show tomorrow morning." / "محسوبة حتى … تظهر ضغطات اليوم صباح الغد." | zone-wide last rolled-up day | — | tier 3+ with data | main |
| Empty line "No taps yet…" | only when page has no buttons | — | rare | rare |
| Lock card "Tap counts come with tier 3" / "عدّ الضغطات متاح من الباقة 3" + body "Tier 3 and 4 count every button… Ask NexTap to change your plan." | text only, no button | — | tier 1 and 2 | main for tier 1–2 |
| Card "Busiest hours for orders" | see A2 | — | — | main |
| Floating "+" Quick actions (phone) | menu: Share & QR, Open leads | — | always | second |
| Top bar Arabic/English, Actions | app-wide | — | always | — |
| "Not connected" card (`owner-analytics-not-connected`) | "Numbers aren't connected yet… once reporting is turned on for your page." | — | only when the report has no status "available" (see A1-F3); not reachable in normal use | rare |

3. **States**
| State | How | What the person sees (EN; AR where it matters) | Can do | Picture |
|---|---|---|---|---|
| New café, no taps | tier 4, nothing tapped | rows all 0: Phone 0, WhatsApp 0, … ; note "Taps are added up each night. The first numbers show the morning after your first taps." / AR "تُجمع الضغطات كل ليلة. تظهر أول الأرقام في الصباح التالي لأول ضغطات." | read | shots/01-new-cafe-en-phone.png, 01-new-cafe-ar-phone.png |
| Seeded 29 days | seeded rows | totals e.g. WhatsApp 82, Phone 69, Espresso 55, Pistachio cloud 55, Directions 27, Instagram 14, Catalog 12, Wi-Fi 6, Reviews 0; "Counted through December 23…" | read | shots/10-seeded-en-phone.png, 10-seeded-ar-phone.png (sums checked equal to seeded) |
| Tier 1 / 2 | plan | lock card, no numbers | read | shots/20-tier1-en-phone.png, 21-tier2-en-phone.png |
| Tier 3 empty | plan 3 | rows at 0 | read | text only (23-tier3-en-empty) |
| Loading | report held 8 s | "Loading analytics" / "جارٍ تحميل التحليلات" in the card | wait | shots/30-loading-en-phone.png |
| Failed (500) | forced | "Something went wrong. Try again." / "حدث خطأ. حاول مرة أخرى." + Retry | Retry | shots/32-failed-*-phone.png |
| Forbidden (403, forced) | forced | "You don't have access to this. Ask the business owner." + Retry | — | shots/33-forbidden-en-phone.png |
| Offline while open | batch request dropped | "Couldn't reach NexTap. Check your internet connection and try again." + Retry | Retry | shots/36-dropped-en-phone.png |
| Offline reload | network off, reload | browser's own "ERR_INTERNET_DISCONNECTED" page (no app) | — | shots/34-offline-reload-en-phone.png |
| Many items | 12 menu items, 7 buttons | up to 19 rows; no limit, no sort control | scroll | code only (rows sorted by count) |
| Branch page | branch created | its own zeros, main keeps its own numbers | switch page | text only (40-branch-stats) |
| Long names | product name long | cut with truncate | — | code only |

4. **What happens by itself**: nothing live. The numbers change only after the nightly roll-up (hourly cron, first run after 00:15 local). Taps and orders from today appear the next morning. No sound, no notification. The page loads once; it does not refresh while open.

5. **Findings**
- **A1-F1 MISLEADING (high)**: "Phone", "WhatsApp", "Directions" count taps on the button, not calls, messages or directions opened. A person reads "WhatsApp 82" as 82 chats. (analytics-report.tsx `reportRows`; beacon in profile-ui/site/site-tap-beacon.ts.)
- **A1-F2 MISLEADING (high)**: menu item counts are the number of times the item card was opened, not orders or sales. "Espresso 55" can be read as 55 sold. Offer cards are counted under the product's id too (public/profile-assets/site/catalog.js:100, :123), so an offer tap is added to the product's number. The offer itself is not counted.
- **A1-F3 MISLEADING (medium)**: the description says "How many people tap your buttons and menu items" on tier 1 and 2 pages too, where nothing is counted. The page shows no hint next to the header.
- **A1-F4 MISLEADING (medium)**: "Last 30 days" includes today's date, but today's taps are not in the numbers until tomorrow. So the window is really 29 finished days. The tour says this, the card does not.
- **A1-F5 MISLEADING (low, dead text)**: "Numbers aren't connected yet … once reporting is turned on for your page" (analytics-report.tsx:50) says reporting can be turned on by the owner. No such setting exists; the path is unreachable with the current server (every answer is "available", "not_in_plan", or an error).
- **A1-F6 FEEDBACK/MISSING (medium)**: no visitor or page-view count anywhere. Data is not collected (no page-view counter; grep finds none).
- **A1-F7 WORDS (low)**: the owner calls this page "Stats" (menu, title), the staff app calls it "Analytics", the tour calls the card "Busy hours" and the card says "Busiest hours for orders". Four names for one thing.
- **A1-F8 LAYOUT (medium)**: the floating "+" Quick actions button covers the right/left end of the last rows and the busiest-hours text on a 390 phone (shots/01-new-cafe-en-phone.png: "tomorrow" cut; 02-new-cafe-ar-320.png: the Wi-Fi count hidden). Both 320 and 390 wide.
- **A1-F9 LAYOUT (medium)**: Arabic zero is "٠" (U+0660). In this font it looks like a small dot, so empty rows look blank (shots/01-new-cafe-ar-phone.png). Arabic readers see a list with dots and no numbers.
- **A1-F11 (desktop, low)**: on 1280 the Stats cards are full width with short numbers at the far right edge, so the eye travels across empty space (shots/03-new-cafe-en-desktop-1280.png). Layout note only.
- **A1-F12 MISLEADING (medium)**: the zone-wide "Counted through" line. It uses the latest rolled-up day of the whole time zone (domain/taps.ts `tapReport`, MAX(day) by zone), so a new café shows a date even though its own taps were never counted. If one day failed and a later day worked, the line shows the later day.
- **A1-F13 MISSING (medium)**: the lock card has no way to ask NexTap (no button, no WhatsApp). Only the words "Ask NexTap to change your plan."
- **A1-F14 LAYOUT (low)**: raw technical text can show. A malformed (empty) report answer shows "Cannot read properties of null (reading 'status')" in the card (seen in a4 with a fake empty 200 answer; not a normal server answer, so low).
- **A1-F15 MISLEADING (medium)**: a tapped menu item that was later hidden or deleted shows as "Menu item" / "صنف من القائمة" (analytics-report.tsx:31-32). The owner cannot tell which item it was.
- **A1-F16 MISLEADING (low)**: the menu items with 0 taps are not listed at all, but buttons with 0 are. A new café with 12 items sees 7 button rows and no item rows.
- **A1-F17 BUG (medium, data)**: a tap counter count is capped at 20 per button or item per visit (domain/taps.ts MAX_TAPS_PER_KEY = 20, beacon sends the total but the Worker caps each summary). A guest who taps Phone 25 times in one visit counts 20. Low impact.
- **A1-F18 BUG (local, not prod)**: locally the tap summary is accepted (204) but dropped, because the `TAPS` binding is not set in the root wrangler config. The owner Stats stays at 0 in the local demo. Staging build sets it (scripts/build-staging-hosted.mjs:144). Production binding: unsure, root config has none.
- **A1-F19 MISSING**: nothing tells the owner which time zone the "days" use. Owner sees Stats in café time; staff and Leads use UTC.
- **A1-F20 MISSING**: the owner cannot download the Stats numbers (no CSV on the owner page). Only the staff screen has an export, and it is the wrong data (see A3).
- **A1-F21 MISLEADING (low)**: taps are only counted while the guest page is hidden or closed (beacon on pagehide/visibilitychange). If the phone is offline at that moment, the browser's sendBeacon fails and the taps are lost without retry. The owner is not told counts can miss taps.

### A2 Busiest hours for orders card — apps/owner/screens/order-hours.tsx (inside A1)

1. **For**: the owner planning staff by hour.
2. **Everything on it**: headline "Yesterday, your busiest hour was 1 PM (4 orders)." (or a weekday name when the newest counted day is not yesterday; "أمس" in Arabic); "Last 7 days" list of the top 3 hours with order counts; a bar chart of 24 hours (LTR, labels 12 AM, 6 AM, 12 PM, 6 PM); note "Orders are added up each night, so today's show tomorrow morning." Data: GET `/orders/hours?lastDays=7` → D1 `page_order_days` (domain/order-hours.ts). Not in plan: "Busiest hours come with tier 3." No controls.
3. **States**: none seeded ➝ "No orders counted in the last 7 days…" (shots/01-new-cafe-*). Seeded: shots/10-seeded-ar-phone.png (headline "أمس، كانت أكثر ساعة ازدحامًا ١ م (٤ طلبات)", top 3 "١ م ٣٣ طلبًا", "٩ م ١٨ طلبًا", "٦ م ٥ طلبات"; sums checked). Loading "Loading busiest hours" (shot 30). Failed/forbidden (32, 33). Tier 1/2 lock (20, 21). Offline (36).
4. **By itself**: nothing; nightly update only.
5. **Findings**
- **A2-F1 MISLEADING (high)**: "orders" counts every order except blocked ones: ignored, guest-cancelled, staff-cancelled and still-waiting orders all count as orders (domain/order-book.ts nightly: `totals.orders += 1` for every non-blocked row). An owner reads "33 orders" as 33 real orders.
- **A2-F2 MISLEADING (medium)**: "Last 7 days" includes today (domain/order-hours.ts `fromDay`…`today`), but today has no row until the night. So the window is six finished days. Same for the tap report (A1-F4).
- **A2-F3 MISLEADING (medium)**: on a main page of a business with branches the orders belong to the branch (the workspace shows "This is set up for each branch" on Loyalty and Order history; see A5). The main page's busiest-hours card still says "No orders counted in the last 7 days" with no reason. Unsure whether the server refuses orders on a main page with branches (I only saw the UI note).
- **A2-F4 WORDS (low)**: "busiest hour" headline vs tour "Busy hours" vs card title. Three names.
- **A2-F5 LAYOUT (medium)**: bar chart has 24 bars and only 4 labels (12 AM, 6 AM, 12 PM, 6 PM); no value on hover on a phone (title attribute only). A person cannot read exact counts per hour except the top 3.
- **A2-F6 FEEDBACK (low)**: no per-day view. The data per day exists (one row per day) but only the 7-day sum is shown. Busiest day of week is not shown.
- **A2-F7 CROWDED/layout (low)**: the floating "+" covers the card title on 390 and 320 (shots/10-seeded-ar-phone.png top-left of the card).

### A3 Staff Analytics screen — staff app `/business/:id/analytics`, apps/staff/features/screens/operations.tsx (analytics leaf), staff-api.ts `analytics`, Worker domain/analytics.ts via routes/domain.ts `/admin/businesses/:id/analytics`

1. **For**: NexTap staff reviewing a business's button taps by day.
2. **Everything on it**: H1 "Analytics"; subtitle "Daily taps on the page buttons."; card "Analytics" (second H1-like title) with "You only see what your access allows."; "From" date (default 7 days back, UTC) with help "Days are counted in UTC."; "To" date with "This day is included."; "Load report" button (disabled if range reversed); status line "Visitor taps on the page buttons in the chosen days." and "Page view counts are not available here yet."; "Export CSV" (only when rows exist; file `profile-actions-<from>-<to>.csv`); rows per UTC day: WhatsApp n, Phone n, Directions n.
3. **States**: first view "Choose the days" (EN/AR text, "Choose dates" button); loaded empty "No profile actions — No actions were recorded in the chosen date range." (shot 51, text in data/a7-staff-empty.json); loaded with rows (shot 13-staff-analytics-en-desktop.png: Dec 22 WhatsApp 2, Dec 23 WhatsApp 4, Phone 0, Directions 0). Reversed range (code and existing spec): empty state "Pick the days"/"Choose dates". Failed/retry: code and existing spec only.
4. **By itself**: nothing.
5. **Findings**
- **A3-F1 BUG (high)**: the screen reads `profile_analytics_daily`, a legacy table that nothing writes. `recordProfileAction` (workers/phase1-foundation/src/domain/analytics.ts:9) has no caller anywhere in the repo. So in every café the staff screen is empty ("No profile actions"), while the owner Stats shows real numbers for the same café. Verified: after 82 WhatsApp taps on the owner page, staff still showed only the two legacy rows I seeded (WhatsApp 2 and 4) and Phone 0, Directions 0.
- **A3-F2 MISLEADING (high)**: subtitle "Daily taps on the page buttons" and "Visitor taps on the page buttons in the chosen days" describe the owner's tap counter, but the numbers come from the legacy table. A staff member would believe the café had few taps.
- **A3-F3 MISLEADING (medium)**: the screen is per business, not per page. A business with branches gets one total, which does not match any owner Stats screen.
- **A3-F4 MISLEADING (medium)**: "Days are counted in UTC" while the owner's numbers are in café time (Africa/Cairo by default). Same café, different "days".
- **A3-F5 DUPLICATE (low)**: "Analytics" appears as the page title and as the card title; the card description repeats the subtitle.
- **A3-F6 WORDS (low)**: "Visitor taps" and "Page view counts are not available here yet" use two different ideas. "Visitor" is not what is counted.
- **A3-F7 BUG (low)**: the CSV holds only WhatsApp, Phone and Directions per UTC day (analytics-export.ts). It has no buttons other than these three, no items, no branch, no time zone. Tested: file `profile-actions-2026-12-18-2026-12-24.csv`, rows "2026-12-22","2","0","0" and "2026-12-23","4","0","0".
- **A3-F8 LAYOUT (low)**: the date inputs and "Export CSV" sit beside each other on 1280; on 320 wide the staff screen is not checked by me (unsure).

### A4 Staff CSV export — apps/staff/features/analytics-export.ts (inside A3)
- Columns: UTC day, WhatsApp, Phone, Directions. Quoted cells, CRLF. Rows only for days the legacy table holds. See A3-F7.
- Helper `lastDaysRange` gives the default 7 UTC days. `formatUtcDay` shows the UTC day without shifting.

### A5 Tracking model and counted items — apps/owner/screens/tracking/tracking-model.ts (no screen)
- Types only: option ids, kinds (action / product), labels. Its names feed A1. The list of counted buttons is decided by the Worker (domain/profile-tracking.ts `pageActionGroups`): contact phone, WhatsApp, Save contact, directions, each branch link, each social platform (one per platform), each payment method (one per method), Vodafone Cash, Book now (email or link), Reviews, Catalog, Wi-Fi, and every visible menu item.

### A6 Numbers in other screens (numbers only; others describe the screens)
- **Order history (apps/owner/screens/order-history.tsx)**: chips Today / Last 7 days / Last 30 days / All kept; summary "N orders · M items" (orders = kept orders in range, items = sum of quantities). Data is the phone's own IndexedDB (order-history/store.ts), 60 days, max 5,000. "Today" = the phone's midnight (`since`, setHours(0,0,0,0)), not the café's day. No money total on the list (each order card shows its own "Total"). Counts include Done, Ignored, Stamped and Cancelled orders. Code only (needs a push device and the service worker; not run in browser; the empty page was seen: "Saved only on this phone … You opened this in a Safari tab…").
  - **A6-F1 MISLEADING (medium)**: "orders" includes ignored and cancelled orders.
  - **A6-F2 MISLEADING (medium)**: "Today" is the phone's day; a phone set to another zone or a travelling staff member gets other numbers.
- **Loyalty stamps (apps/owner/screens/loyalty.tsx, block "Last 14 days")**: "N guest cards in total." (all-time, business-wide count of loyalty_cards), a table per local day: Stamps, Free items, Undone (only days with rows; zero days are missing), line per cashier "Name: n stamps, n free items", and "Check: … gave … stamps in 7 days" flags (loyalty-history.ts FLAG_WINDOW_DAYS = 7). Seeded and checked: 6/1/0 and 7/0/1 days; Counter Sara 10 stamps, 1 free item; Omar Manager 3 stamps (shot 41-loyalty-last-14-en-phone.png).
  - **A6-F3 MISLEADING (medium)**: the heading says "Last 14 days" but the "guest cards in total" line is all-time (domain/loyalty-history.ts historySummary `COUNT(*) loyalty_cards`).
  - **A6-F4 MISLEADING (low)**: days without stamps are not in the table (no zero rows), so a quiet day looks like a missing day.
  - **A6-F5 LAYOUT (low)**: the table has no unit words in the header; cashier line is one long line with " · " separators.
- **Leads (apps/owner/screens/leads.tsx)**: no totals or counts; list only. Date filter "Pick up to seven days (dates are in UTC)" (leads.tsx ~216). **A6-F6 MISLEADING (low)**: UTC dates in a café-time app.

### A7 Guest-side counting (the beacon behind the Stats numbers; no owner screen)
- Sent only on tier 3 and 4 published pages (`tapBeaconScript`, index.ts). Counts clicks on `[data-analytics-action]` and `[data-i]`. Checked: 24 elements matched the selector; one summary was sent with 6 action keys and 12 product ids (body sample in data/a1-new-cafe.json). Sent on pagehide or hidden page; after 20 distinct keys. Tier 1 page: 0 tracked elements and 0 beacon requests (data/a3-tiers.json).
- Server: POST /api/taps (routes/taps.ts) always 204, no check that the page exists, writes to Analytics Engine (`TAPS`). Roll-up hourly (cron "0 * * * *") to D1 `page_tap_days`, `tap_rollup_days`.
- **A7-F1 MISSING (medium)**: no check that a page id in the beacon exists or belongs to a tier 3+ page at write time (the roll-up checks the tier later). Spam can fill the dataset. Low for owners, medium for cost.

---

## Questions an owner asks

Legend: answered (where) / partly / not shown. "Stored?" = data collected and kept (table, retention). I checked code; "unsure" where I could not.

| Question | Answer today | Stored? |
|---|---|---|
| How much did I sell today / this week? | Not shown. Order history per phone shows counts only; each order card has a total (phone only). | Money totals: not in D1; order lines and prices in the order book (order_book, **kept 2 days**, domain/pager-order-guard.ts guardRetentionMs). Unsure whether prices are in order_book for longer. |
| Compared with last week? | Not shown. | Per-day order rows (page_order_days) kept forever: yes; so it can be added without new data. |
| How many orders? | Partly: Busiest hours "orders" (7 days), includes cancelled/ignored (A2-F1). | Yes, page_order_days.orders, kept forever (no delete in code). |
| Average order? | Not shown. | Not stored (no money total per day). |
| Best and worst items? | Partly: item card opens (A1-F2), not sales. | Item sales: order lines in order_book only (2 days). Item taps: page_tap_days forever. |
| Busiest hours | Answered (A2), last 7 days, top 3 + bars. | Yes, page_order_days.by_hour, forever. |
| Busiest days | Not shown. | Yes, one row per day. Can be added without new data. |
| How many visitors? | Not shown; not collected. | No page-view count exists. |
| How many visitors ordered? | Not shown. | Not collected as a count (no customer id in D1 totals). |
| Cancelled orders and why | Not shown. | Cancelled count: page_order_days.cancelled (guest cancels only; staff cancels are counted as "confirmed", see below). "Why": not collected. |
| Ignored orders | Not shown. | page_order_days.ignored, forever. |
| On-site vs delivery vs pickup | Not shown. | page_order_days.dine_in / delivery / pickup, forever. Can be added without new data. |
| New vs returning customers | Not shown. | Loyalty cards (loyalty_cards) for members only; no order-level customer history in D1. Partly/unsure. |
| Which offer worked | Not shown; offer taps add to the product's number (A1-F2). | Offer start/end in schedules; offer taps not separate. Not collected per offer. |
| Loyalty results | Answered partly (A6: stamps, free items, undone per day and cashier, cards total). | loyalty_daily kept 400 days; loyalty_cards forever. |
| How fast staff answer | Not shown. | page_order_days.median_confirm_seconds (median from order to Done, kept forever). Unsure what "Done" means for ignored orders. |
| Which cashier / waiter | Partly: loyalty per cashier name (stamps only). Orders: not shown. | Loyalty: loyalty_daily.cashier_name, 400 days. Order who-closed: order_book.closed_by, 2 days only. |
| Which table or QR | Not shown. | Table per order: order_book.table_key, 2 days; not in totals. QR source: not collected (no source param found). |
| Which branch | Partly: switch page; each branch has its own Stats; no all-branch total. | Per page_id, forever. |
| Taps per button (WhatsApp, Phone…) | Answered (A1), with the wording issue A1-F1. | page_tap_days, forever (Analytics Engine raw points 92 days per code comment). |
| Staff answer per cashier and per order | Not shown. | see above. |

Stored-data bugs found while checking:
- **S1 BUG (high, stored data)**: a staff cancel keeps state "done" with guest_cancelled = 0 (domain/order-book-made.ts staffCancel). The nightly total counts it as **confirmed**, not cancelled (domain/order-book.ts nightly, `else if (row.state === "done")`). Stored confirmed and median are wrong for staff cancels. Not shown on screen today, so no visible wrong number yet.
- **S2 MISLEADING (medium)**: the nightly "orders" total is what the owner sees as "orders" (A2-F1).

Retention (what is kept):
- page_tap_days, tap_rollup_days, page_order_days: no delete in code → kept.
- Analytics Engine raw tap points: 92 days (per comment in domain/taps.ts); roll-up catches up only 3 days, so a missed cron longer than 3 days loses days for good.
- order_book (per-order rows, items, table, closed_by): 2 days (guardRetentionMs).
- loyalty_daily and loyalty_flags: 400 days; loyalty_events 14 days; loyalty_cards forever.
- profile_analytics_daily: never written; the staff screen reads it.
- Phone order history: 60 days, max 5,000 orders (apps/owner/order-history/store.ts).

---

## Missing screens and moments (Analytics area)

- **M1 Owner asks "how did today go?"** No screen shows today at all (numbers come next morning). Who: owner, end of day. Today: "Today's taps show tomorrow morning" text only. Frequent (every day). MISSING/PURPOSE.
- **M2 Owner wants a sales figure.** No money total anywhere on owner screens. Who: owner, end of week. Frequent. MISSING.
- **M3 Owner compares weeks or months.** No comparison, no range pick on owner Stats (fixed 30 and 7 days). MISSING.
- **M4 Owner wants to export their numbers.** Owner Stats has no export. Only staff has a (wrong) CSV. MISSING.
- **M5 Tier 1–2 owner wants tap counts.** The lock says "Ask NexTap" with no way to ask (A1-F13). MISSING (medium).
- **M6 Staff checks a café's numbers.** Staff screen shows different numbers from the owner (A3-F1). PURPOSE/MISLEADING, every café.
- **M7 Main page of a chain.** Orders belong to branches; main Stats shows nothing for orders; no all-branch view. MISSING.
- **M8 Owner has no data yet (new café).** The empty state says numbers appear tomorrow, but nothing tells the owner whether the page is counting at all, or what to do. Medium.
- **M9 Taps missing (offline guest, or local demo).** No note on the owner side that counts can miss taps. Low.
- **M10 Something breaks overnight (cron missed).** No alarm to staff; counts just stay at yesterday. Staff has no screen showing last roll-up time per business. Unsure how often this happens.

---

## Not seen

- Real no-permission owner (used forced 403 instead).
- Tap counts reaching D1 (local Worker drops taps; roll-up needs the Analytics Engine binding).
- Today's orders in busiest hours (needs nightly run).
- Owner Order history with kept orders, its CSV and "Today" in a non-Cairo zone (code only).
- Staff analytics failed-retry and reversed range in browser (existing spec only, code read).
- Owner Stats on a branch with its own orders.
- 320 wide staff screen.
- Lots-of-data (24 tapped items, 90-day ranges) beyond the seeded set.
