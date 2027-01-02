# Audit W: Waiter page and Pager devices (owner app)

Read-only audit. Code read from `uiux` (not edited). Browser checks run on the local demo stack (Worker 127.0.0.1:8787, staff 4193, owner 4194). Specs and pictures are in `audit/waiter/` and `audit/pager/`.

Status key: **Browser** = seen in a real run. **Code** = read in code only, not run. **Unsure** = I could not confirm.

Labels used: PURPOSE, COMPETING, CROWDED, SPEED, FEEDBACK, MOTION, WORDS, LAYOUT, DUPLICATE, BUG, MISLEADING, MISSING.

---

## Summary of what ran

- Browser specs that passed: `waiter-a-scan` (W1–W3), `waiter-b-list` (W4–W8), `waiter-c-cashier-help` (W9–W11), `pager-a-devices` (P1, P2, P3, P5–P11 except P4), `pager-b-order` (OA1–OA12, see Part 2 P-E). P4 (connect with permission granted) did not complete: the connect button stayed disabled.
- Pictures are at `audit/waiter/shots/` and `audit/pager/shots/pager-devices/`.

---

## Part 1: Waiter page

Route `/b/<slug>/waiter`. Files: `workers/phase1-foundation/src/routes/waiter-page.ts`, `workers/phase1-foundation/src/profile-ui/site/waiter-page.ts`, `workers/phase1-foundation/public/profile-assets/waiter.js`, `workers/phase1-foundation/public/profile-assets/waiter-help.js`.

Important facts first:
- There is no login. The page is open to anyone who has the link. It says "For staff." only.
- The page shows only the order codes that someone scanned or pasted on **this phone**. The list is stored in the browser (`localStorage`, key `nextap:waiter:<slug>`). Nothing is sent to the server. Another phone sees an empty list.
- "Done" only changes this phone's list.
- Prices come from the menu on the page, not from the server.

### W-A Waiter page (main screen)

1. **For:** a waiter (no login, staff phone) who scans or pastes a guest's order code, reads the order, hands it to the cashier, and marks it done.

2. **Everything on it** (table: item | what it does | where it leads/saves | shown when | main/second/rare)

| Item | What it does | Leads / saves | Shown when | Level |
|---|---|---|---|---|
| Header: café name + logo | Shows which café | none | always | main |
| Title "Table orders" / "طلبات الطاولات" | Heading | none | always | main |
| Text "For staff. Scan the order code on a guest's phone to see the order and its total." | Explains the page | none | always | second |
| Help button | Starts the page tour, with the Help window (W-E) behind "Read the steps instead" | fetches `waiter-help.js` on tap | always | second |
| "Scan order code" button | Opens the scan window (W-B) | none | always | main |
| Status line `[data-w-status]` | Says "Order added.", "Order is already in your list." etc. | none | after an action | second |
| "Open" list | Open orders, newest on top | localStorage | always (shows empty line if none) | main |
| "No orders yet today." | Empty line in Open list | none | no open orders | second |
| Order card: "Table N" + time | Table number and the minute the guest made the order | none | per order | main |
| Order card: name · phone | Guest name and phone | none | per order (if given) | main |
| Order card: "Note: …" | Guest note | none | if note given | main |
| Order card: lines "name × qty" + options + price | Items | none | per order | main |
| Order card: "—" or "Sold out" on a line | Price unknown or sold out | none | per line | second |
| Order card: Deals / Service (%) / Tax (%) rows | Totals breakdown | none | per order | second |
| Order card: Total | Total | none | per order | main |
| Warning "Some items are not on the menu now, so the total is incomplete." | Warning | none | item not on menu now | second |
| Warning "Some items are sold out now, so they are left out of the total. Check with the guest." | Warning | none | sold out now | second |
| "Done" / "Reopen" button | Moves the card to the Done list (or back) | localStorage on this phone only | per order | main |
| "Show to cashier" button | Opens a QR of the same code (W-C) | none | per order | main |
| "WhatsApp cashier" button | Asks for the cashier number if not saved (W-D), then opens WhatsApp with the order text | opens `wa.me` link; number saved in localStorage `nextap:waiter:cashier` | per order | main |
| "Done" list (h2 "Done" / "تمت") | Finished orders | localStorage | always | second |
| "Change cashier number" button | Opens the number window (W-D) | saves number | always | second |

Note: a card has **no remove button**. There is no "wrong order" or "delete" action on the page. (Verified in browser: W9 card has only Done, Show to cashier, WhatsApp cashier.)
Note: "Ring me" is **not** on this page. It exists only on the guest's order-ready card (`public/profile-assets/site/order-ready.js`). (Code.)

3. **States table** (state | how | what the person sees | what they can do | picture)

| State | How | What person sees (EN / AR) | What they can do | Picture |
|---|---|---|---|---|
| Tier 1 (no waiter page) | café on plan 1 | Browser: 404 page "No waiter page" / "This café's plan doesn't include the waiter page, or its menu isn't published yet. Ask the café owner." / AR "لا توجد صفحة للنادل" + "باقة هذا المقهى لا تشمل صفحة النادل، أو قائمته لم تُنشر بعد. اسأل صاحب المقهى." | nothing; ask owner | `waiter-scan/w1-tier1-en-390.png` |
| First time / empty | no orders on this phone | Open: "No orders yet today." / AR "لا توجد طلبات اليوم بعد."; Done list empty; button "Change cashier number" still shown | scan | `waiter-scan/w2-empty-en-390.png`, `waiter-cashier/w10-empty-ar-390.png` (Browser) |
| Camera refused | camera permission denied or no camera | Scan window: "The camera cannot open here. Allow the camera for this page and try again." / AR "لا يمكن فتح الكاميرا هنا. اسمح بالكاميرا لهذه الصفحة وحاول مرة أخرى." + paste box + "Take a photo of the code" | paste text, photo, close | `waiter-scan/w2-camera-refused-en-390.png` (Browser) |
| No camera API at all | browser without camera API | Same window shown at once; "Take a photo of the code" is there | photo or paste | `waiter-scan/w2-no-camera-api-en-390.png` (Browser) |
| Order added | pasted valid code | "Order added." (AR "أُضيف الطلب.") and the card | — | `waiter-scan/w3-added-en-390.png`, `…-1280.png`, `waiter-cashier/w10-scanned-ar-390.png` (Browser) |
| Already in list | same code twice | "This order is already in your list." | — | `waiter-scan/w3-refusals-en-390.png` (Browser) |
| Too old | code older than 3 h | "This order code is more than 3 hours old, so it was not added. Ask the guest to order again." | ask guest | refusals picture (Browser) |
| Clock ahead | code time > 15 min ahead of this phone | "This order code's time is ahead of this phone's clock, so it was not added. Check the date and time on the guest's phone and on this one." | fix clock | Browser (W3 clock check) |
| No time / not a code / unknown item / unknown option | bad code | "This is not an order code." / "This order has items that are not on the menu, so it was not added." / noTime text | — | refusals picture (Browser) |
| Too many items | more than 40 items | "This code has {n} items; only 40 can be sent. Ask the guest to send a second order." | — | Code only |
| Many orders (13) | 13 open orders | list grows; page 4753 px tall (5.6 screens at 844 px) | scroll | `waiter-list/w4-thirteen-open-en-390.png`, `…-full.png` (Browser) |
| One done | one card tapped Done | card moves to "Done" list; button "Reopen" | Reopen | `waiter-list/w4-one-done-en-390.png` (Browser) |
| All done | all 13 Done | Open shows "No orders yet today."; Done list has 13 cards | Reopen | `waiter-list/w4-all-done-en-390.png` (Browser) |
| Reload after a day | reload with old data | kept: done from today; open from last 12 h unless done. Removed: yesterday's done, open older than 12 h | — | `waiter-list/w5-after-reload-en-390.png` (Browser) |
| Offline reload | no network, reload | banner "You're offline — showing the last saved version." then the saved list | use saved cards | `waiter-list/w7-offline-reload-en-390.png` (Browser) |
| Offline scan | no network, scan | Not tested (Unsure) | — | — |
| Narrow phone 320 px, long name and note | long text | no horizontal scroll (checked) | — | `waiter-list/w8-320-long-en.png`, `…-full.png` (Browser) |
| Typed code, then camera refused | type in paste box while camera is still starting; camera refused 3 s later | **Typed text is gone** (the box is empty) — see finding W-F3 | retype | `waiter-list/w6-typed-then-camera-failed-en-390.png` (Browser) |
| Loading | page loading | Not seen (Unsure) | — | — |
| Saving / saved / failed | none on this page (all local) | — | — | — |
| Locked by plan | tier 1 only (page 404) | see Tier 1 | — | — |
| No permission | no login exists | — | — | — |
| Conflict / stale | two phones | each phone has its own list; no conflict shown (see MISLEADING) | — | — |

4. **What happens by itself:**
- On load: old cards are dropped (rules in W5). Nothing is sent to the server.
- When a card is marked Done, nothing else happens (no sound, no message to anyone).
- At the day change (local midnight), Done cards from yesterday are dropped on next load.
- No sound, no vibration, no notification.

5. **Findings**

- **W-F1 (MISSING, high).** A waiter with only this page gets no alert when a guest sends a new order. The page shows only codes someone scanned. New orders reach the owner's **pager devices** (push), not this page. Nothing on this page says that. Browser: not run (code read: `routes/pager.ts`, `public/profile-assets/waiter.js`).
- **W-F2 (MISLEADING, high).** "Done" looks like "the order is finished for the café". It only hides the card on **this phone**. The cashier, the owner, the guest and another waiter's phone do not see it. (Browser-verified that it is local: list rebuilt from storage; code: `waiter.js`.)
- **W-F3 (BUG, medium).** Typed text in the paste box is lost when the camera attempt fails after typing. Browser W6 (this run): typed `NXO1:jtyped` at 0 s, camera refused at 3 s → box is empty (`""`). An earlier run of W3 lost text the same way. A first W6 run (earlier session) kept the text, so this is not every time. Label BUG.
- **W-F4 (MISSING, high).** No way to remove a wrong or duplicate card. The only removal is the 12 h / midnight rule on reload. Browser-verified: card has no remove control (W9 card).
- **W-F5 (CROWDED, medium).** No limit on open cards, no count, no search or filter. 13 open cards = 5.6 screens. Browser W4.
- **W-F6 (MISSING, medium).** No way to say an order is served, changed, or cancelled by the guest. A guest cancel after scan does not show on this page. Guest cancel is only possible while the order waits (10 min, `pager-order-guard.ts`), and it goes to pager phones, not to this page. Code.
- **W-F7 (MISSING, medium).** No "call the guest" or "bill" action on the waiter page. Code: none in `waiter.js`.
- **W-F8 (MISSING, medium).** A new phone, a lost phone or a changed browser starts with an empty list. Nothing is synced. Browser: the list is per browser storage (W4–W5 use localStorage). Code.
- **W-F9 (MISSING, medium).** Two waiters on one order: each phone has its own Done. No shared status. Code.
- **W-F10 (MISSING, unsure, medium).** First-time setup: no owner screen was found that links to `/b/<slug>/waiter`, shows a QR or explains how to open it on a staff phone (grep of `apps/owner` for "waiter" links found none). Unsure: may exist under a different name. Owner help topic "Add a cashier or waiter" exists (`apps/owner/help/topics/cashiers.ts`).
- **W-F11 (DUPLICATE, low, unsure).** A waiter's tables are set in two places: the cashier list "Tables" button (`apps/owner/screens/loyalty.tsx`, tier 4) and the pager device "Edit" (`apps/owner/screens/pager-sections.tsx`). Unsure whether they are the same setting.
- **W-F12 (WORDS, low).** The Done list title "Done" and the button "Done" look the same but do different things (see W-F2).

### W-B Scan window (camera + paste)

1. **For:** the waiter, to read a guest's code by camera, or paste its text, or take a photo of it.
2. **Everything on it:** camera view (video, when it opens); scan line "Point the camera at the order code." (AR "وجّه الكاميرا…"); paste box "Or paste the code's text (from the phone's camera app, for example)" + "Add order"; "Take a photo of the code" (file input, camera capture); "Close".
3. **States:** camera opens (Browser: not captured; code: `waiter.js` scan path, BarcodeDetector or QR worker fallback); camera refused (Browser W2 picture); no camera API (Browser); typed then refused (W-F3).
4. **By itself:** when a code is read from the camera, it is added and the window closes (Code).
5. **Findings:** see W-F3. The window's wording "The camera cannot open here." does not say why (permission or no camera). (WORDS, low, Browser W2 text.)

### W-C "Show to cashier" window

1. **For:** the waiter, to show the order to the cashier on this phone (the cashier scans the QR on the same page).
2. **Everything on it:** title "Table N"; QR code; line "Let the cashier scan this code on this same page."; "Close".
3. **States:** shown (Browser: `waiter-cashier/w9-show-to-cashier-en-390.png`). Other states: Code only.
4. **By itself:** nothing.
5. **Findings:**
- **W-F13 (WORDS, low, Unsure).** "on this same page" means the cashier must scan from this phone's screen; it does not say the cashier scans from a cashier phone. Wording is unclear (Unsure).

### W-D Cashier WhatsApp number window (asked first, and "Change cashier number")

1. **For:** set the cashier's WhatsApp number once, so "WhatsApp cashier" works.
2. **Everything on it:** label "Cashier's WhatsApp number"; input (tel); "Save"; "Close"; on error "Type a valid number." (Browser: `data-w-bad` visible on invalid save).
3. **States:**
- First ask (Browser: `waiter-cashier/w9-ask-cashier-number-en-390.png`).
- Invalid number (Browser: `w9-ask-cashier-number-invalid-en-390.png`; message "Type a valid number." asserted visible).
- Change (Browser: `w9-change-cashier-number-en-390.png`). The number was saved as **201012345678** when typed as 01012345678 (country code added).
4. **By itself:** on Save, `wa.me` opens in a new tab. In the sandbox the tab showed a Chrome error page because `api.whatsapp.com` is blocked by the sandbox proxy (not a product issue). Real phone behaviour: Unsure.
5. **Findings:**
- **W-F14 (FEEDBACK, low).** Typed "01012345678" is stored as "201012345678" and shown that way. The user is not told that the number was changed to the international form (Browser).
- **W-F15 (MISLEADING, low, Unsure).** "WhatsApp cashier" sends the order text to the saved number; the card does not show which number it will use (only in the number window).

### W-E Help window

1. **For:** a waiter who does not know how to scan, read, hand over, mark done, or whose camera does not open.
2. **Everything on it:** title "Help"; topics "Scan an order code", "Read the order", "Hand it to the cashier", "Mark it done", "The camera does not open"; "Close". Steps have "Next step" and "All topics". Phone picker: "Which phone is this?" with "iPhone (Safari) · this phone", "Android (Chrome)", "Samsung (Samsung Internet)", "All topics", "Close".
3. **States:** topics (Browser W11); step pages (Browser: step 1, step 3, last step); phone picker (Browser); Arabic topics (Browser W10: "مساعدة", "امسح كود الطلب", "اقرا الطلب", "سلّم الطلب للكاشير", "علّم إن الطلب خلص", "الكاميرا مش بتفتح"). Help did not open (network error): text "Help did not open. Check the connection and try again." (Code only).
4. **By itself:** the Help script loads only on tap.
5. **Findings:**
- **W-F16 (WORDS, low).** The Arabic topic "اقرا الطلب" and "علّم إن الطلب خلص" use casual Egyptian Arabic while the page uses formal Arabic elsewhere ("أُضيف الطلب."). (WORDS, Browser W10.)
- **W-F17 (MISSING, low, Code).** Help does not say what happens to a card the waiter removed or moved to Done on another phone. Code only.

### W-F Tier 1 and missing waiter page

Covered under W-A states (Browser W1 and W10 in Arabic: 404 page with title and a note for the owner).

---

## Part 2: Pager devices (owner app)

Route `/owner/businesses/<b>/pages/<p>/pager-devices`. Files: `apps/owner/screens/pager-devices.tsx`, `apps/owner/screens/pager-sections.tsx`, `apps/owner/pager-devices.ts`, `apps/owner/counter-ring/*`, `apps/owner/screens/pager-order.tsx`, `apps/owner/screens/order-made.tsx`, `apps/owner/screens/order-lines.tsx`, `apps/owner/screens/order-stamp.ts`, `apps/owner/public/pager-sw.js`, `workers/phase1-foundation/src/routes/owner-pager.ts`, `workers/phase1-foundation/src/domain/pager-subscriptions.ts`, `workers/phase1-foundation/src/domain/pager-push.ts`, `workers/phase1-foundation/src/domain/pager-tables.ts`.

### P-A Pager devices screen

1. **For:** the owner (or a manager) to connect each waiter's or cashier's phone once, name it, set its tables, test-ring it, remove it, and set counter mode and order limits.

2. **Everything on it** (in order on the page): Title "Pager devices"; text "Waiters have no login. Connect each waiter's phone once; it keeps ringing after they log out."; "How to do this"; "Show me this page"; **Orders now** card (On-site / Delivery / Pickup — each "Open"; "Stop orders" button); **This browser** card (instructions, "Connect this device" button, lock text when tier too low); **Counter mode** card (see P-B); **Late orders** (P-C); **Order limits** (P-C); **Tables** ("Number of tables", "Save", help line); **Connected devices** (list, "Send test ring", Edit, Remove); header buttons "العربية" (language), "Actions".

Browser-verified text (P1, tier 4, no phones): "Connect a waiter's phone with the button above." and "No devices connected"; "Guests can order for tables 1 to 8."

3. **States** (state | how | person sees | can do | picture)

| State | How | Person sees | Can do | Picture |
|---|---|---|---|---|
| No phone connected, tier 4 | P1 | "Connected devices: No devices connected. Connect a waiter's phone with the button above." | connect, test ring (0 devices) | `p1-no-phone-en-390.png`, `…-full.png` (Browser) |
| Test ring with no phone | P2 | "No devices connected." | — | `p2-test-ring-no-phone-en-390.png` (Browser) |
| iPhone, not added to Home Screen | P3 (iPhone UA) | "On iPhone or iPad, tap Share, then Add to Home Screen. Open the added app and connect it there." "Connect this device" greyed | add to Home Screen | `p3-iphone-not-installed-en-390.png` (Browser) |
| Notifications blocked | P3 (Android UA, permission denied) | "Notifications are blocked for this site. Allow notifications in the browser's site settings, then reload this page." Connect greyed | allow in browser | `p3-notifications-blocked-en-390.png` (Browser) |
| Browser cannot do push | P3 (PushManager removed) | **Not reached**: the headless browser's permission is already "denied", so the blocked text showed instead. Unsure what the unsupported text looks like on screen. | — | `p3-unsupported-en-390.png` (shows blocked text, not unsupported) |
| Default test browser (no UA set) | P1 | Shows the **iPhone** text and Connect greyed | — | `p1-no-phone…` (Browser; cause unsure) |
| Connect with permission default (Notification.permission set by init script) | P11 | Connect button **enabled** (checked: `true`). Arabic page | connect | `p11-ar-four-phones-390.png` (Browser) |
| Connect with permission granted (Android UA) | P4 | Connect stayed **disabled** in the run; cause not confirmed (unsure) | — | — |
| Tier 3, one phone | P10 | Tables section: "Staff tools (…): included from tier 4 / Ask NexTap to change your plan." (locked). Counter mode card shown. Phone row has Edit and Remove | — | `p10-tier3-one-phone-en-390.png` (Browser) |
| Tier 2 | P10 | "This browser": lock text "Live orders with the cashier ring, on one cashier phone with a cashier PIN: included from tier 3 / Ask NexTap to change your plan." (Connect replaced by the lock). Counter mode card hidden. Phone row has no Edit, no Send test ring, Remove shown | — | `p10-tier2-en-390.png` (Browser) |
| Four phones: names, sections, shared table | P5 | Rows: "Ahmed · Tables 1-3", "Mona · Tables 3, 5", "E2E counter phone · All tables", long name row. Section note shown (count 1). Page 4.0 screens tall. D1 count 4 | Edit, Remove, Send test ring | `pager-devices/p5-four-phones-en-390.png`, `…-full.png` (Browser) |
| Four phones, Arabic | P11 | Arabic list: "الطاولات 1-3", "تعديل", "إزالة"; the long Arabic name is cut by the label limit (see P-F23) | — | `p11-ar-four-phones-390.png` (Browser) |
| Edit a phone: out of range, bad text, then saved | P6 | Out of range: "Use tables from 1 to 8" (alert). Bad text: "Write table numbers and ranges, such as 1-5, 8.". Saved: row shows "Tables 1-3, 5" and name "Ahmed K" | Save, Cancel | `pager-devices/p6-edit-open-en-390.png`, `p6-edit-out-of-range-en-390.png`, `p6-edit-saved-en-390.png` (Browser) |
| Table count: 0 and 501 | P7 | Both show "Enter a whole number from 1 to 500, or leave it empty." (red field, `p7-table-count-invalid-en-390.png`) | — | `p7-table-count-invalid-en-390.png` (Browser) |
| Table count saved as 5 (9 clips a section) | P7 | "Tables set to 5. One phone's tables were trimmed to fit." Then blank saves "Table limit removed." | — | `p7-table-count-5-en-390.png` (Browser) |
| Counter mode on | P9 | "Counter mode is on. Keep this app open on screen." + a sound line starting "You heard one ri…" (rest cut in the log) | Turn off | `p9-counter-on-en-390.png` (Browser) |
| Counter mode off | P9 | "Counter mode is off." | Turn on | — |
| Late, ready, order-limit values and saves | P8 | Defaults: late 5, ready buffer 5, default ready 15 (checkbox on), order limits 3 and 2. Late 0 and 241: the card text captured after Save shows no error line (unsure whether one shows). Late 10 saves: "Saved" shown. Ready buffer 61: no error line captured (unsure). | Save / Save limits | `p8-counter-card-en-390.png`, `p8-late-saved-en-390.png`, `p8-ready-default-en-390.png`, `p8-order-limits-en-390.png`, `p8-counter-orders-en-390.png` (Browser) |
| Loading (plan not read) | "planLoading" hides controls | Code only | — | — |
| Branches | not run | Code: "This business has branches, so the pager runs on each branch page. Open a branch to connect devices." | — | — |

4. **By itself:** nothing (the page does not refresh by itself; needs reload). Unsure.

5. **Findings**

- **P-F1 (MISLEADING, medium).** In the default test browser the "This browser" card shows the **iPhone** text (P1, `p1-no-phone-en-390.png`), while with the permission set to "default" (P11) the same browser's Connect button is enabled. So the iPhone text in P1 is a test-browser detection issue, not the page's behaviour for a permission default. Still unsure why P1 shows iPhone text ("On iPhone or iPad, tap Share…") and a greyed "Connect this device". Cause is not confirmed (the test browser UA is not an iPhone). A real user on an Android phone who sees this would believe they must install the app. Browser P1 and P3 (Android UA run shows the blocked text instead). Unsure which check runs first.
- **P-F2 (MISLEADING, medium).** Blocked browser shows "Connect this device" greyed with no reason next to the button (reason is a line above). Low/medium. Browser P3.
- **P-F3 (LAYOUT, low).** At tier 3 the Staff-tools lock box sits inside the "This browser" card, so it looks like the phone is locked. Browser P10 picture.
- **P-F4 (BUG, medium, code).** Tables: UI locks the Tables form to tier 4 (`Staff tools … included from tier 4`), but the server route `PUT /pager/settings` requires `cashierRing` (tier 3) (`workers/phase1-foundation/src/routes/owner-pager.ts`). A tier 3 café is blocked in the UI but would be allowed by the server. Code only. (Browser P10 shows the lock.)
- **P-F6 (MISSING, medium).** No page in the owner app explains that a phone that is blocked later stops ringing without any message on the owner's own phone. Code only; Unsure.
- **P-F7 (WORDS, low).** "Orders now" card has "Stop orders" with no explanation of what it stops. Browser P1 text.
- **P-F23 (LAYOUT/WORDS, low, Browser P5/P11).** A phone label is stored up to 40 letters (database check; the owner screen limit is 40). The long test name was rejected at the database level, so the test used a 40-letter name. The UI does not show that the name is cut.
- **P-F24 (MISLEADING, medium, Browser P5).** "Mona · Tables 3, 5" and "Ahmed · Tables 1-3" share table 3. The section note says so ("Tables X ring more than one waiter."), but the row itself does not warn.
- **P-F8 (DUPLICATE, low).** "Waiter tables" are in two screens (see W-F11).

### P-B Counter mode card

1. **For:** the cashier phone that rings on a loop for every new order (or table orders only).
2. **Everything on it:** Title "Counter mode"; text "Keep the owner app open on the counter phone. A new order rings on a loop until someone taps it, and the screen stays on."; "Connect this device above first. Counter mode rings for the orders this phone receives."; "Counter mode is off." / on state; "Turn on counter mode" / "Turn off"; note "If the app is closed, in the background or the phone is locked, you get the normal pager notification instead, which sounds once."; "On this branch, counter mode rings for" with "Every order" (the default) / "Table orders only"; "Extra minutes for the ready countdown" (P-C).
3. **States:** off (Browser P10 text); on, no sound allowed ("The phone did not allow sound. Tap anywhere on the screen to try again." — Code); not connected (needs device line — Code); tier 2 locked (Browser P10 tier 2).
4. **By itself:** when on, the page screen stays on and the order rings on a loop (Code; not run).
5. **Findings:**
- **P-F9 (FEEDBACK, medium, code).** Counter mode on a phone that the app cannot play sound on shows only a short line; the owner may not see it until they scroll. Code only (`counter-ring-card.tsx`).
- **P-F10 (WORDS, low).** "Every order" / "Table orders only" with "Delivery and pickup orders come as a normal notification and stay in order history…" — the wording is long. (Browser P1 text.)

### P-C Late orders, Ready countdown, Order limits

Browser P1 text confirms the controls and words. Values and rules (Code and P1 text):

| Control | Default | Range | Words | Where saved |
|---|---|---|---|---|
| Late orders (minutes) | 5 | 1–240 | "An order that nobody confirms or ignores within this many minutes shows a red Late badge on the counter screen." | `PUT /late-orders` (tier 4 staffExtras) |
| Extra minutes for the ready countdown | 5 | 0–60 | "Added to the longest 'Ready in' time in the order. The guest sees the minutes left after you confirm." | `/ready-buffer` (tier 3) |
| Time when no item has a 'Ready in' | 15 | 1–120; 0 = off | "Used when nothing in the order has a 'Ready in' time. It is the whole time: the extra minutes are not added." | same |
| Show a countdown for these orders | on (checkbox) | off saves 0 | "Off: guests and staff see no countdown for these orders." | same |
| Waiting orders per table | 3 | 1–20 | "How many orders one table can have waiting at once. Stops one table flooding staff." | `/order-limits` (tier 4) |
| Wait between orders from one phone | 2 | 0–30 (0 = no wait) | "Minutes before the same phone can send another order. 0 means no wait." | same |

Findings:
- **P-F11 (WORDS, medium).** The "Ready in" countdown has two different minute settings that read alike ("Extra minutes…" and "Time when no item has a 'Ready in'"). Owner can misread which one adds to which (Browser P1 text).
- **P-F12 (MISLEADING, medium, code).** The Late orders card says "shows a red Late badge on the counter screen". The late badge also appears on the order card on phones (Code: `pager-order.tsx` late flag). Unsure.
- **P-F13 (BUG, low, doc).** `apps/owner/counter-ring/INDEX.md` says late minutes are "1 to 60, default 5". The code and the screen say 1–240. Doc is stale.

### P-D Tables (number of tables) and Connected devices

- Table count: "Number of tables" (input, placeholder "No limit"), "Save", help "Guests can order for tables 1 to N." / "No limit yet: guests can type any table number." Range 1–500 (Code). Saved messages "Tables set to N." and "Table limit removed." (Code). Not run (P7).
- Connected devices rows: name (or "Phone N"), "All tables" or "Tables 1-3, 5", "Edit", "Added <date>", "This device" badge (own phone), "Remove". Browser P10 shows "Ahmed | All tables | Edit | Added 24 Dec 2026 | Remove".
- Remove dialog (Code): "Remove this device?" / "It will stop ringing for pager alerts. The waiter can connect it again later." / "Keep device" / "Remove device". Not run.
- Section notes (Code, `pager-sections.tsx`): "Each phone rings only for its tables. A table no phone has, or whose phones can't be reached, rings every phone." / "No waiter has tables X, so they ring every phone." / "Tables X ring more than one waiter."

Findings:
- **P-F14 (WORDS, low).** The "Remove this device" dialog says "The waiter can connect it again later" — the owner app has no sign of this. Code.
- **P-F15 (MISSING, medium, code).** No way for the owner to see which phone rang for an order. Order history is on the phone that got it. Unsure whether an owner-wide log exists.

### P-E Pager ORDER card (opened from a notification)

Browser (spec `audit/pager/pager-b-order.spec.ts`, Arabic unless marked; pictures in `audit/pager/shots/pager-order/`). The link is built the way `apps/owner/public/pager-sw.js` builds it: the order object from the real push payload the pager phone received (`createLiveCafe` sink), base64url in `#order=`, opened with `openOwner`. Files: `apps/owner/screens/pager-order.tsx`, `order-made.tsx`, `order-lines.tsx`, `order-stamp.ts`. The card is mounted for **any** owner screen with `#order=` (`apps/owner/workspace.tsx` ~line 309).

1. **For:** the owner or cashier who taps a notification and acts on the order.
2. **Everything on it:** heading "طاولة N · name" / "توصيل · name" / "استلام · name" (EN "Table 4 · Hana"); "وصل الساعة …" / "Received at 12:52"; "متأخر" late badge; "إغلاق" / "Close"; lines "2× Flat white"; "ملاحظة: …" / "Note: Extra hot"; guest number with "واتساب" and "اتصال" (delivery/pickup); delivery address and building; pickup time; buttons "تأكيد الطلب" / "Confirm order", "تجاهل (طلب وهمي)" / "Ignore (fake order)"; loyalty stamp "تم الختم: 1 من 5", "إلغاء الختم", WhatsApp thank-you button; "جاهز، نبّه العميل" / "Ready, tell the guest"; "إلغاء الطلب" / "Cancel order" (red).
3. **States (browser):**

| State | Scenario | What the person sees (AR, quoted) | Picture |
|---|---|---|---|
| On-site (dine-in), note, phone | OA1 | Card with lines, note, phone, Confirm + Ignore | `oa1-onsite-initial-ar-390.png` (+ `-full`) |
| On-site after Confirm, loyalty on | OA1 | Confirm adds the stamp by itself: "تم الختم: 1 من 5", "تم تأكيد الطلب"-style line, "إرسال على واتساب 01012345678", ready button stays, "إلغاء الطلب" stays | `oa1-after-confirm-ar-390.png`, `oa1-after-stamp-ar-390.png` |
| After Ready (loyalty) | OA1 | Ready button used; see picture | `oa1-after-ready-ar-390.png` |
| Delivery: address, building, instructions, note | OA2 | "عنوان التوصيل: شارع التحرير، المعادي", "ملاحظة: اتصل قبل الوصول", phone, WhatsApp/Call | `oa2-delivery-initial-ar-390.png` (+ `-full`) |
| Delivery after Confirm (no loyalty) | OA2 | Card closed; the page is shown with the tour offer card ("أول مرة هنا؟…") over the "This browser" card | `oa2-delivery-after-confirm-ar-390.png` |
| Pickup | OA3 | Pickup time line; Confirm + Ignore | `oa3-pickup-initial-ar-390.png` |
| Ignore | OA3 | Card closed; the page is shown with the same tour offer card over the "This browser" card | `oa3-pickup-after-ignore-ar-390.png` |
| Cancel after confirm | OA4 | **No Cancel button**: on a café with no loyalty, Confirm closes the card at once, so the Cancel/Ready steps are not reachable from the card (observed) | `oa4-after-confirm-no-stamp-ar-390.png` |
| Already confirmed on another phone (answered via API first) | OA5 | **Before a tap: Confirm and Ignore are still shown.** After tapping Confirm: "تم التأكيد بالفعل من هاتف آخر." and Ready, Cancel shown | `oa5-already-answered-ar-390.png`, `oa5-after-confirm-tap-ar-390.png` |
| Guest cancelled before confirm (guest cancel HTTP 200) | OA6 | **Before a tap: Confirm and Ignore still shown, no message.** After tapping Confirm: "ألغى العميل هذا الطلب قبل تأكيده. لا تحضّره." | `oa6-guest-cancelled-before-confirm-ar-390.png`, `oa6-after-confirm-tap-ar-390.png` |
| Guest tries to cancel after confirm | OA7 | Guest cancel answers 409 `{"state":"confirmed"}`. Card shows Confirm and Ignore again, no message (same as OA5) | `oa7-guest-cancel-after-confirm-ar-390.png` |
| Late (received 10 min ago, late minutes 5) | OA8 | Red "متأخر" badge next to the heading | `oa8-late-ar-390.png` |
| Expired (received 25 h ago, answered) | OA8 | Ready and Cancel are **hidden**. Confirm still shown on the page (not checked whether it works) | `oa8-expired-after-ready-window-ar-390.png` |
| Confirm request failed (server 500) | OA9 | "لم يُحفظ. حاول مرة أخرى." (Not saved. Try again.) in red, card stays | `oa9-confirm-failed-ar-390.png` |
| Offline, Confirm tapped | OA9 | Card is no longer on screen in the picture. Unsure whether the tap went through or the card closed first | `oa9-offline-confirm-ar-390.png` |
| Very long order: 12 lines, long name, long note | OA10 | All 12 lines listed (duplicated names are shown as separate lines), note in one box, card grows. Order had **no totals** shown (no price in payload) | `oa10-twelve-lines-ar-390.png` (+ `-full`) |
| English card (one picture) | OA11 | "Table 4 · Hana", "Received at 12:52", "Note: Extra hot", "Confirm order", "Ignore (fake order)", "Close" | `oa11-english-390.png` |
| Desktop 1280 | OA11 | Taken, not reviewed | `oa11-desktop-1280-en.png` |
| Signed out | OA12 | Sign-in screen ("تسجيل الدخول إلى NexTap", email field, "أرسل لي رمزًا") | `oa12-signed-out-ar-390.png` |
| No edit access (view-only account) | OA12 | **Not reached**: the view-only account also lands on the sign-in screen (unsure why; the test sets the identity headers) | `oa12-no-edit-access-ar-390.png` |
| Stamps (on) | OA1 | "تم الختم: 1 من 5", "إلغاء الختم", "إرسال على واتساب 01012345678", thank-you text | `oa1-after-stamp-ar-390.png` |
| Totals, offers, discounts | — | Not seen: no price shown in these orders (the test items were not priced); no offer/discount was sent | — |
| Options | — | Not seen (the test helper sends no options) | — |
| Confirm and Ready in the same session | OA1 | Ready appears after Confirm when the card stays open (loyalty on) | `oa1-after-ready-ar-390.png` |

4. **By itself:** nothing; the card reads the order from the link and checks nothing on the server when it opens.

5. **Findings**

- **P-F25 (MISLEADING, high, Browser OA5/OA6/OA7).** When the card opens from a notification, it shows **Confirm order** and **Ignore** even when another phone has already confirmed the order, or the guest cancelled it. The "already" or "cancelled" line appears only after a tap on Confirm. A person would believe they can still act; the server knows it is already answered.
- **P-F26 (MISSING, high, Browser OA4).** On a café without loyalty, tapping Confirm closes the card at once. The Ready and Cancel steps are then not on screen. (With loyalty on, the card stays open because Confirm adds the stamp.) The owner has no screen to say "ready" for those orders from this card (unsure whether another screen, such as order history, has it.)
- **P-F27 (FEEDBACK, medium, Browser OA1).** With loyalty on, Confirm stamps the guest's card by itself. The card then shows the stamp line. The owner is not asked. Expected by design (code: "Confirm also adds this number's loyalty stamp"); the person may not expect it.
- **P-F28 (MISSING, medium, Browser OA8).** Expired orders (over 24 h) still show Confirm and Ignore but hide Ready and Cancel. No explanation line appears.
- **P-F29 (FEEDBACK, medium, Browser OA2/OA3).** The card closes after Confirm or Ignore when there is no loyalty stamp, with no line saying what happened (picture shows only the page). Unsure whether a confirm toast appears briefly.
- **P-F30 (COMPETING, medium, Browser OA2/OA3/OA9/P11).** A first-visit tour card ("أول مرة هنا؟ شوف الصفحة دي في 6 خطوات" with "ورّيني" and "لا، شكرًا") is shown on top of the pager page in several pictures, covering the "This browser" card. The test dismisses it only in P11.
- **P-F31 (MISSING, unsure, Browser OA2/OA10).** The card shows no totals in these orders (the test payload has no price). Priced totals were not tested.

### P-F Notifications (pager-sw.js) and guest-side pushes

Code only (no live service worker run). Exact texts in both languages (the phone language decides: Arabic phones get Arabic, others English; the owner app texts follow the owner app language):

| Push kind | Title EN | Title AR | Body EN | Body AR | Tap opens | Source |
|---|---|---|---|---|---|---|
| Test ring | Test ring | اختبار الرنين | Test ring | اختبار الرنين | owner pager page | `pager-sw.js` push handler (`words.test`) |
| New order, table | Table N · name (⚠ before it if flagged) | طاولة N · الاسم | Check: possible spam / Possible repeat / Total: X EGP / "q × name (options)" lines / offers / "Note: …" | تحقق: قد يكون طلبًا مزعجًا / قد يكون طلبًا مكررًا / الإجمالي: X / سطور "q × الاسم" / ملاحظة: … | `/owner/businesses/<b>/pages/<p>/pager-devices` with `#order=` | `pager-sw.js` push handler |
| New order, delivery | Delivery · name | توصيل · الاسم | address and building, then total and lines | العنوان والمبنى، ثم الإجمالي والسطور | same, with `#order=` | `pager-sw.js` |
| New order, pickup | Pickup · name | استلام · الاسم | pickup time, total and lines | وقت الاستلام، الإجمالي والسطور | same, with `#order=` | `pager-sw.js` |
| Guest cancelled before confirm | <Table N \| Delivery \| Pickup>: guest cancelled | <طاولة N \| توصيل \| استلام>: ألغى العميل الطلب | The guest cancelled this order before it was confirmed. Don't make it. | ألغى العميل هذا الطلب قبل تأكيده. لا تحضّره. | **`/owner/`** (home, not the order) | `pager-sw.js` cancel path (`sayCancelled`) |
| Guest page: order ready | Your order is ready | طلبك جاهز | Tap to open your order. | اضغط لفتح طلبك. | guest's order page | `domain/guest-pager.ts` (guest push) |
| Guest page: restaurant cancelled | The restaurant cancelled your order | ألغى المطعم طلبك | If this is a mistake, call or message them. | لو هذا خطأ، اتصل بالمطعم أو راسله. | guest's page | `domain/guest-pager.ts` (guest push) |

Owner push texts in the table are words from code; the Arabic words for flag, repeat, total and note are the ones in `pager-sw.js` (`words`). The title with "⚠" is shown only for flagged orders.


- **Test ring**: title "Test ring" (AR "اختبار الرنين"), body "Test ring / اختبار الرنين".
- **Order**: title = [⚠ ]+ ("Table N" / "Delivery" / "Pickup") + " · name". Body lines: "Check: possible spam" (flagged), "Possible repeat", address/building or pickup time, "Total: X EGP", item lines "q × name (options)", "⚠ …" warnings, offers, "Note: …". `requireInteraction: true`, `renotify`, vibrate `[250,100,250,100,500]` unless silenced because an open app already rings. Tap: focuses an open owner window and posts `nextap-pager-open` (no re-sign-in), else opens `/owner/businesses/<b>/pages/<p>/pager-devices` with `#order=`.
- **Cancel (guest cancelled before confirm)**: title "<Table N | Delivery | Pickup>: guest cancelled" (AR "…: ألغى العميل الطلب"); body "The guest cancelled this order before it was confirmed. Don't make it." Tag `nextap-cancel-<id>`. Tap opens **`/owner/`** (the app home), not the order.
- Guest-side (`workers/phase1-foundation/src/domain/guest-pager.ts`): ready "Your order is ready" / "Tap to open your order."; cancelled "The restaurant cancelled your order" / "If this is a mistake, call or message them." (AR texts in the file). Guest tap opens page path.

Findings:
- **P-F20 (BUG, medium, code).** Tapping the guest-cancel notification opens the owner home, not the order it is about. `apps/owner/public/pager-sw.js:123` sets `data: { url: "/owner/" }`. The owner must then find the order again (and it is no longer on screen).
- **P-F21 (MISLEADING, low, code).** Guest-cancel notification title says "guest cancelled" (the guest word), body "Don't make it." If a waiter already started making it, the body still reads as instruction. Low.

---

## Not seen (not checked, or checked only in code)

- **Browser not run or not finished:**
  - P4: connect with permission "granted" (Android UA): Connect stayed disabled; cause not confirmed.
  - Unsupported browser: not reached; the headless permission is already "denied", so the blocked text shows instead (`p3-unsupported-en-390.png` shows blocked text, not unsupported text).
  - View-only account (no edit access): lands on the sign-in screen, so "You need edit access…" was not seen (OA12).
  - Offline Confirm (OA9): the picture shows the card gone; the result is not confirmed.
  - Priced orders, offers, discounts, options: not tested (test payloads had no prices or options).
  - Push notifications themselves (the service worker's notification list): not run; the texts in P-F are from code only.
  - Branches: not run.
  - Arabic pager normal state: shot taken (`p11-ar-four-phones-390.png`); tour card covers part of it.
- **Waiter:** offline scan; loading state; WhatsApp `wa.me` real target (sandbox blocks api.whatsapp.com); Help "did not open" error; Arabic scan window; 1280 pictures for every waiter screen (only one, W3).
- **Screenshots missing or misleading:**
  - No picture of the notification list itself (code texts only).
  - The tour offer card covers the pager page in several pictures (P-F30); only P11 dismisses it.
  - `p1-no-phone` and `p3-iphone-not-installed` show the iPhone install text in the default test browser; the iPhone text is not the real state of an Android phone. Re-shoot with a real Android UA and an iPhone UA.
  - `p3-unsupported-en-390.png` shows the blocked text, not the unsupported text.
  - OA9 offline and OA11 desktop pictures were taken but not reviewed.
  - No picture of a long Arabic waiter name on the waiter card.

## Missing screens (walk through a real day)

Waiter (staff phone, no login):

| # | Who | When | What happens today | How likely |
|---|---|---|---|---|
| 1 | new waiter | first day, gets the page | no owner screen found that gives the link or a QR for the waiter phone (W-F10); no written steps on the page for "save to home screen" | high |
| 2 | waiter | first hour: a guest's code | must scan or paste; camera refusal explained; typed text can be lost (W-F3) | high |
| 3 | waiter | busy hour: a new order arrives | no alert on this page (W-F1); must rely on pager phone or guest showing code | high |
| 4 | waiter | busy hour: 13+ orders | page grows, no count, no filter (W-F5) | medium |
| 5 | waiter | scanned the wrong or duplicate code | no remove (W-F4) | medium |
| 6 | waiter | changes tables mid-shift | waiter cannot change own tables; owner must change in cashier list or pager device (W-F11); no screen for the waiter to ask | medium |
| 7 | waiter | order served | taps "Done", which only hides it on this phone (W-F2); no way to tell the kitchen/cashier | high |
| 8 | waiter | order changed by guest | no change signal on this page (W-F6) | medium |
| 9 | waiter | guest cancels after scan | no signal on this page (W-F6) | medium |
| 10 | waiter | guest calls or wants the bill | no call or bill action on this page (W-F7); the guest uses the café's WhatsApp/Call links on the guest side | medium |
| 11 | two waiters, same order | any time | each phone has its own Done (W-F9) | medium |
| 12 | waiter | phone lost or new phone | list gone (W-F8); must re-scan codes that are still valid (3 h) | medium |
| 13 | waiter | end of shift | no end-of-shift summary; cards drop by midnight rule (W-A) | low |
| 14 | waiter | scanning with no network | Unsure (not tested) | medium |

Owner / manager / cashier (pager):

| # | Who | When | What happens today | How likely |
|---|---|---|---|---|
| 15 | owner | first day, no phones | empty state works; iPhone steps shown; but the wrong text may show in some browsers (P-F1) | high |
| 16 | owner | phone gets blocked | the phone's page says blocked; the owner gets no message at the desk (P-F6) | medium |
| 17 | owner | tries to find who rang an order | no owner-wide log of which phone got it (P-F15) | medium |
| 18 | owner | wants tables 9+ for one waiter, tier 3 | UI locks it (P-F4) | low |
| 19 | cashier | notification tapped for cancelled order | opens home, not the order (P-F20) | medium |
| 20 | cashier | two phones confirm the same order | "Already confirmed on another phone." only; no way to see who (P-F19) | low |
| 21 | cashier | order ready, guest's page closed | card says "no alert reached them" and gives WhatsApp/Call; OK | low |
| 22 | owner | phone lost, want to remove it | Remove exists in Connected devices (verified P10 row) | — (exists) |

Items 1, 2, 7, 10 are the most important for the waiter.

---

## Eight most important findings

1. W-F1 (MISSING, high): a waiter-only phone gets no new-order alert; the page only shows scanned codes.
2. W-F2 (MISLEADING, high): "Done" hides the card on one phone only; looks like the order is finished for everyone.
3. W-F4 (MISSING, high): a wrong or duplicate card cannot be removed.
4. W-F3 (BUG, medium): typed code is lost when the camera attempt fails after typing (reproduced).
5. W-F6/W-F7 (MISSING): no order-changed, cancelled-by-guest, or call/bill signal on the waiter page.
6. P-F20 (BUG, medium): guest-cancel notification opens the owner home, not the order.
7. P-F4 (BUG, medium, code): tables lock says tier 4, server accepts tier 3.
8. P-F25 (MISLEADING, high, browser): the order card opened from a notification shows Confirm and Ignore even after another phone confirmed or the guest cancelled; the message appears only after a tap.

---

Report written by the waiter audit (W). No files in uiux were changed. Git not used. Processes: I stopped my own waiting runner (pid 11304). Note: an earlier `pkill -f "playwright test"` I ran may have stopped other agents' Playwright runs in the shared audit folder; this was a mistake on my side.
