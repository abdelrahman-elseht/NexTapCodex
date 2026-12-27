# Area F: Feedback and state of the NexTap apps (owner app, cashier phone, waiter page, staff app)

Read-only audit. Code read in `uiux` (not edited). Browser checks ran against the already-running local stack (Worker 127.0.0.1:8787, owner 4194, staff 4193) with local demo data, through Playwright specs in `audit/feedback/`. `apps/owner/screens/onboarding` is excluded, as the brief asks.

**Conventions used below**

- "Seen" = I loaded it in the browser at 390×844 (iPhone 13 emulation) and looked at the picture. "Code only" = read in the code, not reached in the browser. Nothing is marked seen from code alone.
- Route passes ran with Playwright `reducedMotion: "reduce"` (set in `base.config.ts`). Motion is therefore described from code, not watched. This is listed again under "Not seen".
- The tour card ("New here? See this page in 5 steps") was dismissed with "No thanks" in each route pass. In two routes (Pages, Order history) the dismiss step found no card, so those pictures may show it or not; the picture is the reference.
- Heights are document height ÷ 844 ("screens").
- Pictures: `feedback/shots/routes/` (routes, cashier, waiter), `feedback/shots/actions/` (action samples at 100 ms, 1 s and end), `feedback/probe/`. Paths are in each table.
- Measurement rows: `feedback/measure/*.jsonl`. Helper scripts: `feedback/gen-part1.py`, `feedback/summ-actions.py`.

## Coverage at a glance

> **Correction (this version):** the first version reported a 401 JSON block in the Pages preview frames. That came from our local server setup, which was fixed at 13:25 UTC. The finding is removed, and the Pages pictures and measurements were retaken after the fix (`shots/routes/pages-frames-*.png`, `shots/routes/extra-390-*-pages*.png`, `measure/pages-frames.jsonl`).

| Area | Screens / states | Seen in browser | Code only |
|---|---|---|---|
| Owner app (EN and AR) | 16 sidebar routes (Home, Share & QR code, Pages, Products, Planned changes, Media, Stats, Wi-Fi sign-ups, Wi-Fi setup, Pager devices, Order history, Loyalty stamps, Change page link, People & access, Plan & usage, Help) | 16 routes × 2 languages; 21 distinct actions sampled (see Part 1) | Sign-in / session-ended screen, unknown route redirect, error screens, plan-locked screens (not reached in this data) |
| Cashier phone (counter mode in owner app) | Ring gate, sign-in list (measured only; its picture is the ring gate), PIN pad, wrong PIN, stamp panel (empty), order-arrived takeover, cashier actions C01–C05 | 5 states seen in picture, sign-in list measured by DOM | Multi-order list view with Confirm / Ignore / Open rows and swipe; Ignore; Counter-ring banners ("told", 8 s); cooldown label |
| Waiter page (public, `/b/<slug>/waiter`) | Empty, scan window (no camera), refused old code, 12 orders, Done toggle, Arabic, actions W02 (paste), W01/W03 | Empty, scan window, refused old code, 12 orders, one card Done (still pictures), Arabic normal | Offline reload copy, tier-1 "No waiter page", camera scan, "Show to cashier" QR |
| Staff app | 17 sidebar routes (EN and AR) and the directory; actions S01–S03 | 17 routes in EN and AR (`measure/staff.jsonl`) and S01–S03 | Per-route error states, 401 sign-in text, NotAvailable page |

Totals: **16 owner routes + 17 staff routes = 33 routes, plus 5 cashier states and 4 waiter states (plus the Pages and ring overlays) = about 42 distinct screens or states. Staff directory is counted in the 17.** Owner sheets and dialogs are listed inside their screens.

---

## Part 1: Actions that save, send, delete, publish, confirm, cancel, copy, upload or sign in

**Method.** Each measured action was pressed on its own screen (390×844, English, normal motion unless noted). For each one, the first matching request was held for 2.5 s (delay) or answered with HTTP 500 (fail). The page was sampled at 100 ms, 1 s and at the end. Pictures are in `shots/actions/`; raw rows are in `measure/actions.jsonl`. Times are not reliable where the row says "no sample".

**Counts (compare these with the inventory below).**
- Raw grep lines for mutation calls, in `apps/owner`, `apps/staff`, `apps/shared` (for `ownerPut/ownerPost/ownerDelete/ownerRequest`, `staffApi`, `api.request`, `fetch(...)` with a write method, counter calls, and clipboard use): **235 lines**.
- Removed from those 235: onboarding files (**2**), the shared data-grid component's own clipboard and cell code (**24**, a generic component, not a screen action), API helper definitions in `*-api.ts`, `api.ts` and `api-client` files (**40**, the helpers themselves, not screen calls), and import/export lines (**1**). What is left: **168 call sites**.
- Waiter page handlers, read by hand from `workers/phase1-foundation/public/profile-assets/waiter.js`: **9 rows**.
- Inventory table rows: **177** (168 + 9). Of the 168 grep call sites, a button label was found within 12 lines of the call for **106**; the rest are marked "not found" and were not read by hand. A message string was found for **57**. These two columns are incomplete, and the report says so in each row.
- Actions sampled in the browser: **42** distinct IDs (124 rows, delay and fail where the run finished).

**Known gaps in the measured rows.**
- Waiter W02/W03 read the stale "Order added." line, so their results are not reliable. K15 (waiter Done) was checked from the picture `shots/routes/waiter-en-one-done.png` (the card moves to Done and reads "Reopen"); the action sample read the stale line.
- K12 (product Save changes): the title field could not be edited in the run (`fill` timed out), so the Save press was not measured. M8 (Save pressed, motion) is not measured for the same reason.
- Some rows show "no sample" because the press waited for its button up to the 12 s action timeout; those timings are not reliable.
- The owner pager order card (K06–K09) and the two-order list Confirm (K04): in the final run their buttons were not found (`waiting for Confirm order`). In the counter-phone context the page shows the cashier app, which needs a PIN sign-in first, so these four rows are **not measured**; their error rows are kept as they are.
- A cashier order can be sent only once per device per interval ("You can send another in N min"). The message is a real guest-side limit (`pager.ts`, `order-limit`), not a bug.
- K13 invitation in this local setup shows "The invitation was made, but the email couldn't be sent." because no mail provider is reachable from the local server; this is the local setup, not a product bug.

### 1a. Measured actions (delay and fail)

| ID | Mode | Screen | Button | Request seen | At 100 ms | At 1 s | At end | Spec |
|---|---|---|---|---|---|---|---|---|
| A01 | delay | Loyalty stamps | Save program | yes | button "Save program" disabled | button "Save program" disabled | button "Save program" enabled; "Saved. It works now." | act-owner-a |
| A01 | fail | Loyalty stamps | Save program | yes | button "Save program" enabled; "Something went wrong. Try again." | button "Save program" enabled; "Something went wrong. Try again." | button "Save program" enabled; "Something went wrong. Try again." | act-owner-a |
| A02 | delay | Loyalty stamps | Turn on cashier mode on this phone | yes | button "Turn on cashier mode on this phone" disabled | button "Turn on cashier mode on this phone" disabled | button not on screen; "Loading" | act-owner-a |
| A02 | fail | Loyalty stamps | Turn on cashier mode on this phone | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| A03 | delay | Wi-Fi sign-ups | Export CSV | yes | button "Export CSV" enabled | button "Export CSV" enabled | button "Export CSV" enabled | act-owner-a |
| A03 | fail | Wi-Fi sign-ups | Export CSV | yes | button "Export CSV" enabled; "Export unavailable (500)." | button "Export CSV" enabled; "Export unavailable (500)." | button "Export CSV" enabled; "Export unavailable (500)." | act-owner-a |
| A04 | delay | Share & QR code | Copy link | no | button "Copy link" enabled; "Link copied." | button "Copy link" enabled; "Link copied." | button "Copy link" enabled; "Link copied." | act-owner-a |
| A04 | fail | Share & QR code | Copy link | no | button "Copy link" enabled; "Link copied." | button "Copy link" enabled; "Link copied." | button "Copy link" enabled; "Link copied." | act-owner-a |
| A05 | delay | Home | Copy the editing link | no | button "Copied" enabled | button "Copied" enabled | button "Copied" enabled | act-owner-a |
| A05 | fail | Home | Copy the editing link | no | button "Copied" enabled | button "Copied" enabled | button "Copied" enabled | act-owner-a |
| A06 | delay | Pages | /Publish/ | no | button "Publish" enabled; "Saved privately"; 1 dialog(s) | button "Publish" enabled; "Saved privately"; 1 dialog(s) | button "Publish" enabled; "Saved privately"; 1 dialog(s) | act-owner-a |
| A06 | fail | Pages | /Publish/ | no | button "Publish" enabled; "Saved privately"; 1 dialog(s) | button "Publish" enabled; "Saved privately"; 1 dialog(s) | button "Publish" enabled; "Saved privately"; 1 dialog(s) | act-owner-a |
| A07 | delay | Products | /Publish products/ | yes | button "Publish products" enabled; "Published. Your customers see it now." | button "Publish products" enabled; "Published. Your customers see it now." | button "Publish products" enabled; "Published. Your customers see it now." | act-owner-a |
| A07 | fail | Products | /Publish products/ | yes | button "Publish products" enabled; "We couldn't confirm that it was published; it may have worked. Check y" | button "Publish products" enabled; "We couldn't confirm that it was published; it may have worked. Check y" | button "Publish products" enabled; "We couldn't confirm that it was published; it may have worked. Check y" | act-owner-a |
| A08 | delay | Media | /^Delete$/ | yes | button not on screen; "Photo deleted." | button not on screen; "Photo deleted." | button not on screen; "Photo deleted." | act-owner-b |
| A08 | fail | Media | /^Delete$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| A09 | delay | People & access | /Send invitation/ | ERROR: TimeoutError: locator.fill: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for locato | | | | |
| A09 | fail | People & access | /Send invitation/ | ERROR: TimeoutError: locator.fill: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for locato | | | | |
| A10 | delay | People & access | /^Revoke$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| A10 | fail | People & access | /^Revoke$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| A11 | delay | Pager devices | /Send test ring/ | yes | button "Send test ring" enabled; "Rang 1 device."; "Counter mode is off." | button "Send test ring" enabled; "Rang 1 device."; "Counter mode is off." | button "Send test ring" enabled; "Rang 1 device."; "Counter mode is off." | act-owner-b |
| A11 | fail | Pager devices | /Send test ring/ | yes | button "Send test ring" enabled; "Something went wrong. Try again."; "Counter mode is off." | button "Send test ring" enabled; "Something went wrong. Try again."; "Counter mode is off." | button "Send test ring" enabled; "Something went wrong. Try again."; "Counter mode is off." | act-owner-b |
| C01 | delay | Stamp | Add stamp | yes | button "Add stamp" disabled | button "Add stamp" disabled | button "Add stamp" disabled; "New guest"; "Stamp added." | act-cashier |
| C01 | fail | Stamp | Add stamp | yes | button "Add stamp" enabled; "Something went wrong. Try again." | button "Add stamp" enabled; "Something went wrong. Try again." | button "Add stamp" enabled; "Something went wrong. Try again." | act-cashier |
| C02 | delay | Stamp (after a stamp) | Undo last stamp | yes | button "Undo last stamp" disabled; "New guest" | button "Undo last stamp" disabled; "New guest" | button "Undo last stamp" enabled; "New guest"; "Last stamp undone." | act-cashier |
| C02 | fail | Stamp (after a stamp) | Undo last stamp | yes | button "Undo last stamp" enabled; "New guest"; "Something went wrong. Try again." | button "Undo last stamp" enabled; "New guest"; "Something went wrong. Try again." | button "Undo last stamp" enabled; "New guest"; "Something went wrong. Try again." | act-cashier |
| C03 | delay | Stamp | Find card | yes | button "Find card" disabled | button "Find card" disabled | button "Find card" disabled; "New guest" | act-cashier |
| C03 | fail | Stamp | Find card | yes | button "Find card" enabled; "Something went wrong. Try again." | button "Find card" enabled; "Something went wrong. Try again." | button "Find card" enabled; "Something went wrong. Try again." | act-cashier |
| C04 | delay | Sign-in PIN pad | OK | yes | button "OK" disabled | button "OK" disabled | button "OK" disabled | act-cashier |
| C04 | fail | Sign-in PIN pad | OK | yes | button "OK" disabled; "Something went wrong. Try again." | button "OK" disabled; "Something went wrong. Try again." | button "OK" disabled; "Something went wrong. Try again." | act-cashier |
| C05 | delay | Stamp (sign out) | Sign out | yes | button "Sign out" enabled | button "Sign out" enabled | button "Sign out" enabled | act-cashier |
| C05 | fail | Stamp (sign out) | Sign out | yes | button "Sign out" enabled | button "Sign out" enabled | button "Sign out" enabled | act-cashier |
| K01 | delay | New order takeover | /^Got it$/ | no | no sample (press took 12171 ms) | no sample (press took 13114 ms) | no sample (press took 13546 ms) | ord-cashier |
| K01 | fail | New order takeover | /^Got it$/ | no | no sample (press took 12179 ms) | no sample (press took 13123 ms) | no sample (press took 13559 ms) | ord-cashier |
| K02 | delay | Order card | Confirm order | yes | button "Confirm order" disabled | button "Confirm order" disabled | button "Confirm order" disabled | ord-cashier |
| K02 | fail | Order card | Confirm order | yes | button "Confirm order" enabled; "Not saved. Try again." | button "Confirm order" enabled; "Not saved. Try again." | button "Confirm order" enabled; "Not saved. Try again." | ord-cashier |
| K03 | delay | Order card | /Ignore \(fake order\)/ | yes | button "Ignore (fake order)" disabled | button "Ignore (fake order)" disabled | button "Ignore (fake order)" disabled | ord-cashier |
| K03 | fail | Order card | /Ignore \(fake order\)/ | yes | button "Ignore (fake order)" enabled; "Not saved. Try again." | button "Ignore (fake order)" enabled; "Not saved. Try again." | button "Ignore (fake order)" enabled; "Not saved. Try again." | ord-cashier |
| K04 | delay | New orders list | /^Confirm$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K04 | fail | New orders list | /^Confirm$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K05 | delay | New orders list | /^Ignore$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K05 | fail | New orders list | /^Ignore$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K06 | delay | Pager order card | /^Confirm order$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K06 | fail | Pager order card | /^Confirm order$/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K07 | delay | Order made (after confirm) | /Ready, tell the guest/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K07 | fail | Order made (after confirm) | /Ready, tell the guest/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K08 | delay | Pager order card | /Ignore \(fake order\)/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K08 | fail | Pager order card | /Ignore \(fake order\)/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K09 | delay | Order made (cancel) | /Yes, cancel order/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K09 | fail | Order made (cancel) | /Yes, cancel order/ | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| K10 | delay | Home (Stop orders sheet) | /^Stop orders$/ | yes | button "Stop orders" enabled; "All orders: stopped." | button "Stop orders" enabled; "All orders: stopped." | button "Stop orders" enabled; "All orders: stopped." | misc-actions |
| K10 | fail | Home (Stop orders sheet) | /^Stop orders$/ | yes | button not on screen; "Not saved. Try again."; 1 dialog(s) | button not on screen; "Not saved. Try again."; 1 dialog(s) | button not on screen; "Not saved. Try again."; 1 dialog(s) | misc-actions |
| K11 | delay | Home (stop card) | /^Turn on/ | yes | button "Turn on" disabled | button "Turn on" disabled | button "Turn on" disabled; "On-site: turned on." | misc-actions |
| K11 | fail | Home (stop card) | /^Turn on/ | yes | button "Turn on" enabled; "Not saved. Try again." | button "Turn on" enabled; "Not saved. Try again." | button "Turn on" enabled; "Not saved. Try again." | misc-actions |
| K12 | delay | Products | /^Save changes$/ | ERROR: TimeoutError: locator.fill: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for locato | | | | |
| K12 | fail | Products | /^Save changes$/ | ERROR: TimeoutError: locator.fill: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for locato | | | | |
| K13 | delay | People & access | /^Send invitation$/ | yes | button "Send invitation" disabled; "Access stays explicit" | button "Send invitation" disabled; "Access stays explicit" | button "Send invitation" enabled; "The invitation was made, but the email couldn't be sent. Try Resend la"; "Access stays explicit" | misc-actions |
| K13 | fail | People & access | /^Send invitation$/ | yes | button "Send invitation" enabled; "Something went wrong. Try again."; "Access stays explicit" | button "Send invitation" enabled; "Something went wrong. Try again."; "Access stays explicit" | button "Send invitation" enabled; "Something went wrong. Try again."; "Access stays explicit" | misc-actions |
| K14 | delay | Media | /^Delete$/ | yes | button not on screen; "Photo deleted." | button not on screen; "Photo deleted." | button not on screen; "Photo deleted." | misc-actions |
| K14 | fail | Media | /^Delete$/ | yes | button "Delete" enabled; "Something went wrong. Try again." | button "Delete" enabled; "Something went wrong. Try again." | button "Delete" enabled; "Something went wrong. Try again." | misc-actions |
| K15 | delay | Table orders (order card) | /^Done$/ | no | button not on screen; "Order added." | button not on screen; "Order added." | button not on screen; "Order added." | misc-actions |
| K15 | fail | Table orders (order card) | /^Done$/ | no | button not on screen; "Order added." | button not on screen; "Order added." | button not on screen; "Order added." | misc-actions |
| O01 | delay | Pager devices | Save limits | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| O01 | fail | Pager devices | Save limits | ERROR: TimeoutError: locator.click: Timeout 12000ms exceeded.
Call log:
[2m  - waiting for getBy | | | | |
| O02 | delay | Products | Save categories | yes | button "Save categories" disabled | button "Save categories" disabled | button "Save categories" enabled; "Catalog draft saved." | act-owner-c |
| O02 | fail | Products | Save categories | yes | button "Save categories" enabled; "Something went wrong. Try again." | button "Save categories" enabled; "Something went wrong. Try again." | button "Save categories" enabled; "Something went wrong. Try again." | act-owner-c |
| O03 | delay | Wi-Fi setup | Done | yes | button "Done" enabled; "Wi-Fi saved. Publish the page to show the change to customers." | button "Done" enabled; "Wi-Fi saved. Publish the page to show the change to customers." | button "Done" enabled; "Wi-Fi saved. Publish the page to show the change to customers." | act-owner-c |
| O03 | fail | Wi-Fi setup | Done | yes | button not on screen; "Wi-Fi saved. Publish the page to show the change to customers."; "Something went wrong. Try again." | button not on screen; "Wi-Fi saved. Publish the page to show the change to customers."; "Something went wrong. Try again." | button not on screen; "Wi-Fi saved. Publish the page to show the change to customers."; "Something went wrong. Try again." | act-owner-c |
| O04 | delay | Home | Stop orders | no | no sample (press took 12166 ms) | no sample (press took 13119 ms) | no sample (press took 13575 ms) | act-owner-c |
| O04 | fail | Home | Stop orders | no | no sample (press took 12156 ms) | no sample (press took 13097 ms) | no sample (press took 13552 ms) | act-owner-c |
| S01 | delay | Business settings (plan) | /Update plan/ | yes | button "Update plan" disabled | button "Update plan" disabled | button "Update plan" disabled | act-staff |
| S01 | fail | Business settings (plan) | /Update plan/ | yes | button "Update plan" enabled; "internal_error" | button "Update plan" enabled; "internal_error" | button "Update plan" enabled; "internal_error" | act-staff |
| S02 | delay | Owner grants | /Invite owner/ | yes | button "Invite owner" enabled; "The invitation is saved, but the email was not sent. Use Send again in" | button "Invite owner" enabled; "The invitation is saved, but the email was not sent. Use Send again in" | button "Invite owner" enabled; "The invitation is saved, but the email was not sent. Use Send again in" | act-staff |
| S02 | fail | Owner grants | /Invite owner/ | yes | button "Invite owner" enabled; "internal_error" | button "Invite owner" enabled; "internal_error" | button "Invite owner" enabled; "internal_error" | act-staff |
| S03 | delay | Manufacturing | /Create batch/ | yes | button "Create batch" enabled; "BATCH-3EAC2E84659F4C9ABA576B990FB38F47 created with 25 cards."; "Retry" | button "Create batch" enabled; "BATCH-3EAC2E84659F4C9ABA576B990FB38F47 created with 25 cards."; "Retry" | button "Create batch" enabled; "BATCH-3EAC2E84659F4C9ABA576B990FB38F47 created with 25 cards."; "Retry" | act-staff |
| S03 | fail | Manufacturing | /Create batch/ | yes | button "Create batch" enabled; "internal_error"; "Retry" | button "Create batch" enabled; "internal_error"; "Retry" | button "Create batch" enabled; "internal_error"; "Retry" | act-staff |
| W01 | delay | Table orders | Done | no | button not on screen; "Order added." | button not on screen; "Order added." | button not on screen; "Order added." | waiter-states |
| W02 | delay | Scan window | Add order | no | button not on screen; "Order added." | button not on screen; "Order added." | button not on screen; "Order added." | waiter-states |
| W03 | delay | Table orders | Show to cashier | no | button "Show to cashier" enabled; "Order added." | button "Show to cashier" enabled; "Order added." | button "Show to cashier" enabled; "Order added." | waiter-states |
<!-- rows: 79; actions: 41 -->

### 1b. Motion, normal motion (not reduced)

Each check uses `test.use({ reducedMotion: "no-preference" })`. Results: sheets, dialogs and the side menu fade and slide over 9–13 frames (they move, they do not jump); tab change jumps (one frame, M6); the Add button in Products changes over four frames (M7a, moves); the order card leaves in one frame after Confirm order (M2, jumps). The item removal and Save motion are not measured (M7c, M8). The page was sampled on every animation frame for 600 ms, from the trigger, or from the first frame the element appears. "Moves gradually" means the element changed over three or more frames; "jumps" means it changed in one or two frames. Raw rows: `measure/motion.jsonl` (last row per ID). Spec: `motion.spec.ts`, sampler: `motion-frames.ts`.

| ID | Moment (normal motion, 600 ms window) | Result | Frames |
|---|---|---|---|
| M1 | order arrives (ring takeover) | not captured: the ring was already on screen when the 600 ms window started, so the arrival itself is not in the frames | 37 |
| M2 | order confirmed: the Confirm order button leaves (card changes) | jumps (changes in one or two frames); frames that changed: 1; first change at 68 ms; presence flips: 1; opacity values seen: 1 | 38 |
| M3a | Stop orders sheet opens | moves gradually; frames that changed: 13; first change at 61 ms; presence flips: 1; opacity values seen: 0, 0.0174132, 0.0850847, 0.236947, 0.45677, 0.646215 | 42 |
| M3b | Stop orders sheet closes (Cancel) | moves gradually; frames that changed: 13; first change at 84 ms; presence flips: 1; opacity values seen: 1, 0.982678, 0.915165, 0.763532, 0.542442, 0.353221 | 37 |
| M4a | publish dialog/sheet opens | moves gradually; frames that changed: 12; first change at 99 ms; presence flips: 1; opacity values seen: 0, 0.0172424, 0.0852407, 0.237246, 0.45841, 0.64645 | 42 |
| M4b | publish dialog/sheet closes (Cancel) | moves gradually; frames that changed: 13; first change at 81 ms; presence flips: 1; opacity values seen: 1, 0.982699, 0.914597, 0.762442, 0.54256, 0.354247 | 37 |
| M5a | side menu opens | moves gradually; frames that changed: 13; first change at 70 ms; presence flips: 1; opacity values seen: 0, 0.0172265, 0.085197, 0.235965, 0.458319, 0.646384 | 42 |
| M5b | side menu closes (Escape) | moves gradually; frames that changed: 11; first change at 34 ms; presence flips: 1; opacity values seen: 1, 0.982869, 0.915065, 0.763341, 0.354011, 0.224401 | 37 |
| M6 | tab change (Page view: second option) | jumps (changes in one or two frames); frames that changed: 1; first change at 56 ms; presence flips: 0; opacity values seen: 1 | 37 |
| M7a | item added: Add button (label changes to Adding… and back) | moves gradually; frames that changed: 4; first change at 38 ms; presence flips: 0; opacity values seen: 1, 0.944139 | 30 |
| M7b | delete: confirm dialog opens (Delete button) | no change in 20008 ms | 1201 |
| M7c | not run | | |
| M7b-c | delete: confirm dialog and removal | not measured: the Delete button did not open its confirm dialog in the run (sampler saw no dialog for 20 s) |  |
| M8 | Save pressed on a product | not measured: the product title field could not be edited in the run (see Part 1a, K12) | 0 |

### 1c. Inventory of every call site (grep, plus waiter handlers)

Columns that could not be read for a row are marked "not found" (see the counts above). "Measured or code" links a row to its measured ID when there is one.

| App / screen | Button words (en / ar) | File:line | Call (grep line, trimmed) | What changes on the button at once | Success shows (and for how long) | Failure shows | Undo | Asks first | Sound or vibration | Measured or code |
|---|---|---|---|---|---|---|---|---|---|---|
| Owner: plan-usage | Plan details could not be loaded. | owner/plan-usage.tsx:66 | ownerRequest<PlanUsage>(ownerBusinessPath(businessId, "/plan-usage")) | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/order-limits-choice.tsx:25 | void ownerRequest<OrderLimits>(path).then((answer) => { | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/order-limits-choice.tsx:42 | await ownerRequest<OrderLimits>(path, { method: "PUT", body: JSON.stri | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/counter-ring-host.tsx:47 | : await ownerRequest<ConfirmReply \| undefined>(`${page[0]}pager/order | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/late.ts:71 | : await ownerRequest<LateAnswer>(ownerPath(place.businessId, place.pag | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/ready-buffer-choice.tsx:32 | void ownerRequest<{ minutes?: number; defaultMinutes?: number }>(path) | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/ready-buffer-choice.tsx:41 | ownerRequest(path, { method: "PUT", body: JSON.stringify(body), header | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/late-minutes-choice.tsx:21 | void ownerRequest<{ minutes: number }>(path).then((answer) => { | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/late-minutes-choice.tsx:33 | await ownerRequest<{ minutes: number }>(path, { method: "PUT", body: J | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: workspace | not found within 12 lines (read by hand) | owner/workspace.tsx:212 | const result = await ownerRequest<{ | not found | not found in window (error text: see error-text.ts) | no | no | none found | K06/K08 (pager card) |
| Owner: workspace | General | owner/workspace.tsx:242 | const orderCalls = useMemo(() => madeCalls(ownerPath(businessId, pageI | not found | not found in window (error text: see error-text.ts) | no | no | none found | K06/K08 (pager card) |
| Owner: workspace | General | owner/workspace.tsx:243 | .then((data) => ({ data }), (error: unknown) => ({ error: ownerRequest | not found | not found in window (error text: see error-text.ts) | no | no | none found | K06/K08 (pager card) |
| Owner: workspace | not found within 12 lines (read by hand) | owner/workspace.tsx:309 | {activePage && <PagerOrderCard locale={locale} onMark={(orderId, actio | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | K06/K08 (pager card) |
| Owner: workspace | not found within 12 lines (read by hand) | owner/workspace.tsx:313 | onStamp={(orderId, idempotencyKey, guest) => ownerRequest<OrderStampAn | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | K06/K08 (pager card) |
| Owner: workspace | Show me in the app | owner/workspace.tsx:316 | (error: unknown) => ({ ok: false as const, error: ownerRequestErrorCod | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | K06/K08 (pager card) |
| Owner: workspace | Show me in the app | owner/workspace.tsx:317 | onStep={(orderId, step, body) => ownerRequest<{ groupStamped?: number  | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | K06/K08 (pager card) |
| Owner: workspace | Show me in the app | owner/workspace.tsx:319 | (error: unknown) => ({ ok: false as const, error: ownerRequestErrorCod | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | K06/K08 (pager card) |
| Owner: plan-palette | not found within 12 lines (read by hand) | owner/plan-palette.tsx:60 | return ownerBusinessRequest<Brand>(businessId, "/palette", { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: plan-palette | not found within 12 lines (read by hand) | owner/plan-palette.tsx:178 | ownerBusinessRequest<PaletteOptions>(businessId, "/profile-palettes",  | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: plan-features | not found within 12 lines (read by hand) | owner/plan-features.tsx:32 | read = ownerRequest<{ tier: number \| null; entitlements: { features?: | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: schedule-labels | Choose Open or Closed, then save. / With All day on, set both times to 00:00. | owner/schedule-labels.ts:119 | return refusals[ownerRequestErrorCode(error)]?.[locale] ?? (error inst | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: Stop orders sheet | not found within 12 lines (read by hand) | owner/order-stops/sources.ts:14 | const code = ownerRequestErrorCode(error); | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: Stop orders sheet | not found within 12 lines (read by hand) | owner/order-stops/sources.ts:20 | const send = (init?: RequestInit): Promise<StopsReply> => ownerRequest | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pager-devices | not found within 12 lines (read by hand) | owner/pager-devices.ts:79 | return withPagerApiErrors(() => ownerRequest<{ clipped: number }>(owne | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pager-devices | not found within 12 lines (read by hand) | owner/pager-devices.ts:85 | await withPagerApiErrors(() => ownerRequest<{ counterRingRemote: boole | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pager-devices | not found within 12 lines (read by hand) | owner/pager-devices.ts:91 | await withPagerApiErrors(() => ownerRequest<unknown>(ownerPath(busines | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pager-devices | Notification permission is denied. / Web Push is unavailable in this browser. | owner/pager-devices.ts:112 | const result = await withPagerApiErrors(() => ownerPost<{ id: string } | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pager-devices | Notification permission was not granted. / Web Push is not configured. | owner/pager-devices.ts:119 | await withPagerApiErrors(() => ownerRequest<void>(ownerPath(businessId | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: keep-within-plan | not found within 12 lines (read by hand) | owner/keep-within-plan.tsx:78 | await ownerPost(businessId, pageId, "/loyalty/keep-staff", keep); | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (window.confirm) | none found | code |
| Owner: keep-within-plan | not found within 12 lines (read by hand) | owner/keep-within-plan.tsx:81 | setError(t.errors[ownerRequestErrorCode(caught)] ?? asError(caught).me | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (window.confirm) | none found | code |
| Owner: plan-template | not found within 12 lines (read by hand) | owner/plan-template.tsx:82 | ownerBusinessRequest<Options>(businessId, "/profile-palettes", { signa | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: catalog/index | not found within 12 lines (read by hand) | owner/screens/catalog/index.tsx:79 | ownerBusinessRequest<{ presets: Array<{ id: string; fieldSuggestions:  | not found | not found in window (error text: see error-text.ts) | no | no | none found | A07 (Publish products), O02 (Save categories) |
| Owner: catalog/index | not found within 12 lines (read by hand) | owner/screens/catalog/index.tsx:99 | const outcome = await catalogPublishOutcome(() => ownerPost<CatalogPub | not found | not found in window (error text: see error-text.ts) | no | no | none found | A07 (Publish products), O02 (Save categories) |
| Owner: catalog/index | Catalog draft saved. | owner/screens/catalog/index.tsx:131 | put: (revision) => saveCatalogDraftRequest<CatalogResponse>((path, bod | not found | "Catalog draft saved." | no | no | none found | A07 (Publish products), O02 (Save categories) |
| Owner: catalog/index | Product added to the catalog draft / Field added. | owner/screens/catalog/index.tsx:173 | const field = await addSuggestedFieldRequest((path, body) => ownerPut( | button disabled while request runs | "Product added to the catalog draft"; "Field added." | no | no | none found | A07 (Publish products), O02 (Save categories) |
| Owner: access | not found within 12 lines (read by hand) | owner/screens/access.tsx:43 | const result = await ownerRequest<{ | not found | "loading" | no | no | none found | code |
| Owner: schedules | Fix the offer fields before saving. | owner/screens/schedules.tsx:119 | const saved = await ownerPut<Schedule>( | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: schedules | not found within 12 lines (read by hand) | owner/screens/schedules.tsx:158 | const result = await ownerPost<{ publication?: unknown; state?: string | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: schedules | not found within 12 lines (read by hand) | owner/screens/schedules.tsx:196 | const result = await ownerPost<{ publication?: unknown }>( | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: share/share-screen | not found within 12 lines (read by hand) | owner/screens/share/share-screen.tsx:51 | image = await ownerRaw(businessId, pageId, `/preview/media/${encodeURI | not found | not found in window (error text: see error-text.ts) | no | no | none found | A04 (Copy link) |
| Owner: leads | not found within 12 lines (read by hand) | owner/screens/leads.tsx:83 | const blob = await ownerRaw( | not found | not found in window (error text: see error-text.ts) | no | no | none found | A03 (Export CSV) |
| Owner: leads | Delete this sign-up for good? | owner/screens/leads.tsx:302 | await ownerRequest( | not found | not found in window (error text: see error-text.ts) | no | no | none found | A03 (Export CSV) |
| Owner: media | Photo deleted. | owner/screens/media.tsx:49 | await ownerRequest<void>(ownerPath(businessId, pageId, `/media/${encod | not found | "Photo deleted." | yes (undo) | yes (window.confirm) | none found | A08 (Delete photo), K14 |
| Owner: collaborators | not found within 12 lines (read by hand) | owner/screens/collaborators.tsx:48 | setData(await ownerBusinessRequest(businessId, "/collaborators")); | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | A09/A10 (not sampled), K13 (invite) |
| Owner: collaborators | not found within 12 lines (read by hand) | owner/screens/collaborators.tsx:64 | const response = await ownerBusinessRequest<{ deliveryStatus: string } | not found | "sent" | no | no | none found | A09/A10 (not sampled), K13 (invite) |
| Owner: collaborators | Invitation revoked. | owner/screens/collaborators.tsx:92 | await ownerBusinessRequest( | not found | not found in window (error text: see error-text.ts) | no | no | none found | A09/A10 (not sampled), K13 (invite) |
| Owner: collaborators | Invitation sent again. | owner/screens/collaborators.tsx:112 | const result = await ownerBusinessRequest<{ deliveryStatus: string }>( | not found | "sent" | no | no | none found | A09/A10 (not sampled), K13 (invite) |
| Owner: collaborators | not found within 12 lines (read by hand) | owner/screens/collaborators.tsx:151 | await ownerBusinessRequest( | not found | not found in window (error text: see error-text.ts) | no | no | none found | A09/A10 (not sampled), K13 (invite) |
| Owner: pages-editor | not found within 12 lines (read by hand) | owner/screens/pages-editor.tsx:54 | const result = await ownerPut<{ revision: number }>( | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pages-editor | Draft saved. / Publication request accepted. | owner/screens/pages-editor.tsx:79 | await ownerPost(businessId, pageId, "/publish", { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: pages-editor | Hide / Show | owner/screens/pages-editor.tsx:175 | const result = await ownerRequest<{ revision: number }>( | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: url-requests | URL change request sent. | owner/screens/url-requests.tsx:53 | await ownerPost(businessId, pageId, "/slug-change-requests", { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: counter/staff-setup | Staff phone | owner/screens/counter/staff-setup.tsx:53 | await ownerPost(place.businessId, place.pageId, "/loyalty/counter-phon | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: counter/staff-setup | not found within 12 lines (read by hand) | owner/screens/counter/staff-setup.tsx:66 | const { businesses } = await ownerRequest<{ businesses: DiscoveryBusin | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (photo-picker.tsx) | Try a smaller photo / Choose a photo for the gallery. | owner/screens/live-editor/editors/photo-picker.tsx:63 | const code = ownerRequestErrorCode(error); | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (photo-picker.tsx) | Uploading photo… | owner/screens/live-editor/editors/photo-picker.tsx:171 | const created = await ownerRequest<LibraryAsset>(ownerPath(ctx.busines | not found | "Uploading photo…" | no | no | none found | code |
| Owner: live editor (sold-out-switch.tsx) | not found within 12 lines (read by hand) | owner/screens/live-editor/editors/sold-out-switch.tsx:18 | return ownerPut<SoldOutResult>(businessId, pageId, `/catalog/products/ | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (catalog-import-editor.tsx) | not found within 12 lines (read by hand) | owner/screens/live-editor/editors/catalog-import-editor.tsx:183 | const asset = await ownerRequest<{ id: string }>(ownerPath(ctx.busines | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (wifi-form-editor.tsx) | Enter a network name from 1 to 32 characters. / Each visitor field needs a label. | owner/screens/live-editor/editors/wifi-form-editor.tsx:107 | const saved = await ownerPut<{ draftRevision: number }>(ctx.businessId | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (wifi-form-editor.tsx) | not found within 12 lines (read by hand) | owner/screens/live-editor/editors/wifi-form-editor.tsx:118 | await ownerPut(ctx.businessId, ctx.pageId, "/wifi-form", { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (order-modes-editor.tsx) | not found within 12 lines (read by hand) | owner/screens/live-editor/editors/order-modes-editor.tsx:78 | const result = await ownerPut<{ draftRevision: number; orderModes: Ord | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: live editor (publish.ts) | not found within 12 lines (read by hand) | owner/screens/live-editor/publish.ts:28 | return ownerPost<{ publicUrl?: string \| null }>(businessId, pageId, " | not found | not found in window (error text: see error-text.ts) | no | no | none found | A06 (Publish whole page) |
| Owner: live editor (publish.ts) | not found within 12 lines (read by hand) | owner/screens/live-editor/publish.ts:96 | await ownerPost(businessId, pageId, "/catalog/publish", { expectedRevi | not found | not found in window (error text: see error-text.ts) | no | no | none found | A06 (Publish whole page) |
| Owner: live editor (use-profile-draft.ts) | not found within 12 lines (read by hand) | owner/screens/live-editor/use-profile-draft.ts:104 | const result = await ownerPut<{ revision: number }>(businessId, pageId | not found | "saved" | no | no | none found | code |
| Owner: live editor (fresh-uploads.ts) | not found within 12 lines (read by hand) | owner/screens/live-editor/fresh-uploads.ts:21 | await ownerRequest<void>(ownerPath(businessId, pageId, `/media/${encod | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: loyalty | Fix the boxes marked in red above. / Saved. It works now. | owner/screens/loyalty.tsx:189 | void report("save", act(() => ownerPut(businessId, pageId, "/loyalty/s | not found | "save"; "program" | no | no | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Cashier turned off. / Cashier turned on. | owner/screens/loyalty.tsx:210 | const turnOnOff = (cashier: Cashier) => { setConfirmOff(null); void re | not found | "active" | no | yes (confirm step) | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Turn off / Turn on | owner/screens/loyalty.tsx:346 | <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.pr | button disabled while request runs | "tables" | no | yes (confirm step) | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Tables saved. / Tables | owner/screens/loyalty.tsx:355 | <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.pr | button disabled while request runs | "tables" | no | no | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | PIN changed. / New PIN | owner/screens/loyalty.tsx:368 | void report("add", act(() => ownerPost(businessId, pageId, "/loyalty/c | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Add / The PIN is 4 to 6 digits. | owner/screens/loyalty.tsx:389 | ownerPost(businessId, pageId, "/loyalty/counter-phones", { label: phon | button disabled while request runs | "phone" | no | no | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Phone name, e.g. Front counter / Turn on cashier mode on this phone | owner/screens/loyalty.tsx:400 | <Button type="button" size="sm" variant="outline" disabled={busy} onCl | button disabled while request runs | "phone" | no | no | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Stamps to check / Remove a guest | owner/screens/loyalty.tsx:431 | <Button type="button" data-help="loyalty.remove-confirm" variant="dest | button disabled while request runs | "remove" | yes (undo) | yes (confirm step) | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Fix a guest's stamps / Guest's phone number | owner/screens/loyalty.tsx:447 | try { const card = await ownerPost<GuestCard>(businessId, pageId, "/lo | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | A01 (Save program), A02 (cashier mode) |
| Owner: loyalty | Remove one stamp / Add one stamp | owner/screens/loyalty.tsx:463 | {confirmFix ? <Button type="button" data-help="loyalty.fix-confirm" va | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | A01 (Save program), A02 (cashier mode) |
| Staff: palette-creator | Palette saved. / Edit palette | staff/features/palette-creator.tsx:119 | if (palette) await staffApi.updatePalette(palette.id, { ...input, expe | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | General business / Restaurant / café | staff/features/presentation.tsx:29 | const palettes = useRequest((signal) => staffApi.palettes(signal), "pa | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | Primary / Secondary | staff/features/presentation.tsx:64 | <Button type="button" size="sm" variant="ghost" onClick={() => run(()  | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | Primary / Secondary | staff/features/presentation.tsx:65 | {palette.status === "active" && palette.id !== "default" && <Button ty | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | Edit / Palette cloned. | staff/features/presentation.tsx:75 | const palettes = useRequest((signal) => staffApi.palettes(signal), "pa | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | Business type / No business types | staff/features/presentation.tsx:96 | const presets = useRequest((signal) => staffApi.businessTypePresets(si | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | Business type / No business types | staff/features/presentation.tsx:102 | try { await staffApi.assignBusinessTypePreset(businessId, page.id, { p | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: presentation | not found within 12 lines (read by hand) | staff/features/presentation.tsx:132 | await staffApi.saveQuickActions(businessId, page.id, { quickActionsPer | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: order-charges-control | Saving… | staff/features/order-charges-control.tsx:152 | const data = useRequest((signal) => staffApi.orderCharges(businessId,  | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: order-charges-control | not found within 12 lines (read by hand) | staff/features/order-charges-control.tsx:156 | return <StaffOrderChargesEditor key={`${pageId}:${revision}`} locale={ | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-directory | Africa/Cairo | staff/features/business-directory.tsx:40 | const presets = useRequest((signal) => staffApi.businessTypePresets(si | not found | not found in window (error text: see error-text.ts) | yes (undo) | no | none found | code |
| Staff: business-directory | Enter a valid owner email address. | staff/features/business-directory.tsx:77 | const result = await staffApi.createBusiness({ businessId: createdBusi | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-directory | not found within 12 lines (read by hand) | staff/features/business-directory.tsx:82 | await staffApi.createMainPage(createdBusinessId, { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-directory | Business and main page created. / Business setup failed. | staff/features/business-directory.tsx:94 | const invitation = await staffApi.issueOwnerInvitation(createdBusiness | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: plan-tier | Home page only / Menu, cart, offers, group orders, waiter scan | staff/features/plan-tier.tsx:21 | const plan = useRequest((signal) => staffApi.planTier(businessId, sign | not found | not found in window (error text: see error-text.ts) | no | no | none found | S01 (Update plan) |
| Staff: plan-tier | Current: / Not assigned | staff/features/plan-tier.tsx:58 | const saved = await staffApi.savePlanTier(businessId, { tier, reason:  | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | S01 (Update plan) |
| Staff: business-lifecycle | Business details updated. / Business archived. | staff/features/screens/business-lifecycle.tsx:21 | if (action === "edit") await staffApi.updateBusiness(businessId, { nam | button disabled while request runs | "edit" | yes (undo) | yes (window.confirm) | none found | code |
| Staff: business-lifecycle | Business details updated. / Business archived. | staff/features/screens/business-lifecycle.tsx:22 | else await staffApi.setBusinessArchived(businessId, action, { expected | button disabled while request runs | "edit" | yes (undo) | yes (window.confirm) | none found | code |
| Staff: qr-style-card | QR settings unavailable / No QR settings were returned. | staff/features/screens/qr-style-card.tsx:20 | const share = useRequest((signal) => staffApi.qr(businessId, signal),  | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: qr-style-card | not found within 12 lines (read by hand) | staff/features/screens/qr-style-card.tsx:36 | staffApi.brandLogo(businessId).then((file) => (file ? logoForQr(file)  | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: qr-style-card | QR look saved. | staff/features/screens/qr-style-card.tsx:55 | await staffApi.saveQrStyle(businessId, { expectedRevision: value.revis | not found | "تم حفظ شكل رمز QR." | no | no | none found | code |
| Staff: profile-factory | Profile factory / Select a page | staff/features/screens/profile-factory.tsx:22 | const page = useRequest((signal) => pageId ? staffApi.page(businessId, | button disabled while request runs | "قُبل طلب النشر. تحقّق من حالة الصفحة الحالية قبل مشاركتها."; "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار." | no | no | none found | code |
| Staff: profile-factory | Profile factory / Select a page | staff/features/screens/profile-factory.tsx:23 | async function publish() { if (page.state.status !== "success" \|\| !p | button disabled while request runs | "قُبل طلب النشر. تحقّق من حالة الصفحة الحالية قبل مشاركتها."; "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار." | no | no | none found | code |
| Staff: profile-factory | Profile factory / Select a page | staff/features/screens/profile-factory.tsx:28 | <div className="flex flex-wrap gap-2"><Button variant="outline" native | button disabled while request runs | "قُبل طلب النشر. تحقّق من حالة الصفحة الحالية قبل مشاركتها."; "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار." | no | no | none found | code |
| Staff: profile-factory | Publish needs attention / Request accepted | staff/features/screens/profile-factory.tsx:42 | const data = useRequest((signal) => staffApi.vodafoneCash(businessId,  | button disabled while request runs | "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار."; "تم حفظ رقم فودافون كاش في المسودة." | no | no | none found | code |
| Staff: profile-factory | Page unavailable / Vodafone Cash number saved to the draft. | staff/features/screens/profile-factory.tsx:45 | async function save(event: FormEvent) { event.preventDefault(); setPen | button disabled while request runs | "تم حفظ التخطيط. أعد نشر الصفحة لإظهاره للزوار."; "تم حفظ رقم فودافون كاش في المسودة." | no | no | none found | code |
| Staff: profile-factory | Vodafone Cash number saved to the draft. / Vodafone Cash settings | staff/features/screens/profile-factory.tsx:50 | async function change(state: "available" \| "unavailable" \| "takedown | button disabled while request runs | "تم حفظ رقم فودافون كاش في المسودة."; "Availability set to ${pageAvailabilityLabel(state, locale)}. Reload the page to check it." | no | no | none found | code |
| Staff: operations | Enter a whole number from 1 to 1000. | staff/features/screens/operations.tsx:34 | if (leaf === "audit") return staffApi.auditSearch(businessId, auditSea | not found | "أدخل عدداً صحيحاً بين 1 و1000." | no | no | none found | S03 (Create batch) |
| Staff: operations | Enter a whole number from 1 to 1000. / Operation not available | staff/features/screens/operations.tsx:35 | if (leaf === "analytics" && loadedRange) return { data: await staffApi | not found | "أدخل عدداً صحيحاً بين 1 و1000." | no | no | none found | S03 (Create batch) |
| Staff: operations | Enter a whole number from 1 to 1000. / Operation not available | staff/features/screens/operations.tsx:37 | if (leaf === "recovery") return staffApi.recovery(businessId, signal); | button disabled while request runs | "أدخل عدداً صحيحاً بين 1 و1000."; "تنزيل الدفعة" | no | no | none found | S03 (Create batch) |
| Staff: operations | Enter a whole number from 1 to 1000. / Operation not available | staff/features/screens/operations.tsx:44 | const batches = useRequest((signal) => staffApi.manufacturingBatches(b | button disabled while request runs | "أدخل عدداً صحيحاً بين 1 و1000."; "تنزيل الدفعة" | no | no | none found | S03 (Create batch) |
| Staff: operations | Enter a whole number from 1 to 1000. / Operation not available | staff/features/screens/operations.tsx:45 | async function createBatch(event: FormEvent) { event.preventDefault(); | button disabled while request runs | "أدخل عدداً صحيحاً بين 1 و1000."; "تنزيل الدفعة" | no | no | none found | S03 (Create batch) |
| Staff: operations | Enter a whole number from 1 to 1000. / Operation not available | staff/features/screens/operations.tsx:48 | {leaf === "manufacturing" && <><Card><CardHeader><CardTitle>{ar ? "إنش | button disabled while request runs | "أدخل عدداً صحيحاً بين 1 و1000."; "تنزيل الدفعة" | no | no | none found | S03 (Create batch) |
| Staff: shared | No pages available / Select a page | staff/features/screens/shared.tsx:45 | const overview = useRequest((signal) => staffApi.overview(businessId,  | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: staff-access | Staff access updated. | staff/features/screens/staff-access.tsx:23 | const access = useRequest((signal) => staffApi.staffAccess(signal), "s | button disabled while request runs | "تم تحديث صلاحية الموظف." | no | yes (window.confirm) | none found | code |
| Staff: staff-access | Staff access updated. / Staff access | staff/features/screens/staff-access.tsx:34 | await staffApi.updateStaffAccess(record.subject, { role, active, expec | button disabled while request runs | "تم تحديث صلاحية الموظف." | no | yes (window.confirm) | none found | code |
| Staff: business-settings | Brand settings unavailable / No current brand settings were returned. | staff/features/screens/business-settings.tsx:24 | const brand = useRequest((signal) => staffApi.brand(businessId, signal | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-settings | Brand settings unavailable / No current brand settings were returned. | staff/features/screens/business-settings.tsx:35 | const media = useRequest((signal) => staffApi.businessMedia(businessId | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-settings | Brand settings unavailable / No current brand settings were returned. | staff/features/screens/business-settings.tsx:37 | async function save(event: FormEvent) { event.preventDefault(); setPen | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: business-settings | The template's colours are used / Logo | staff/features/screens/business-settings.tsx:57 | const overview = useRequest((signal) => staffApi.overview(businessId,  | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: workspace-overview | Show archived pages / Publication, schedule and available activity. | staff/features/screens/workspace-overview.tsx:22 | const overview = useRequest((signal) => staffApi.overview(businessId,  | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Staff: page-lifecycle | Page restored. / Page archived. | staff/features/screens/page-lifecycle.tsx:18 | await staffApi.setPageArchived(businessId, page.pageId, archived ? "re | button disabled while request runs | "تمت استعادة الصفحة." | yes (undo) | yes (window.confirm) | none found | code |
| Staff: schedules | Africa/Cairo / Fix the offer fields before saving. | staff/features/screens/operations/schedules.tsx:26 | const schedules = useRequest((signal) => selectedPageId ? staffApi.sch | button disabled while request runs | "أصلح حقول العرض قبل الحفظ."; "تم حفظ المسودة." | no | no | none found | code |
| Staff: schedules | Africa/Cairo / Fix the offer fields before saving. | staff/features/screens/operations/schedules.tsx:29 | const catalogProducts = useRequest((signal) => (selectedPageId ? staff | button disabled while request runs | "أصلح حقول العرض قبل الحفظ."; "تم حفظ المسودة." | no | no | none found | code |
| Staff: schedules | Africa/Cairo / Fix the offer fields before saving. | staff/features/screens/operations/schedules.tsx:34 | async function save(event: FormEvent) { event.preventDefault(); if (!s | button disabled while request runs | "أصلح حقول العرض قبل الحفظ."; "تم حفظ المسودة." | no | no | none found | code |
| Staff: schedules | Fix the offer fields before saving. / Schedule draft saved. | staff/features/screens/operations/schedules.tsx:46 | async function publish(record: StaffSchedule) { setPending(true); setS | button disabled while request runs | "أصلح حقول العرض قبل الحفظ."; "تم حفظ المسودة." | yes (undo) | yes (confirm step) | none found | code |
| Staff: schedules | Africa/Cairo / Schedule sent for publishing. | staff/features/screens/operations/schedules.tsx:47 | async function cancel(record: StaffSchedule) { setPending(true); setSc | button disabled while request runs | "تم الحفظ. الصفحة لم تُنشر بعد، فيظهر للعملاء بعد نشرها."; "تم إلغاء الجدول." | yes (undo) | yes (confirm step) | none found | code |
| Staff: slug-review | Waiting for a decision / Approved | staff/features/screens/operations/slug-review.tsx:18 | const query = useRequest((signal) => staffApi.slugRequests(businessId, | button disabled while request runs | "approved" | no | no | none found | code |
| Staff: slug-review | Request approved. / Request rejected. | staff/features/screens/operations/slug-review.tsx:25 | try { await staffApi.decideSlugRequest(businessId, selected.id, decisi | button disabled while request runs | "approved" | no | no | none found | code |
| Staff: leads | Lead export downloaded. / Lead deleted. | staff/features/screens/operations/leads.tsx:15 | const leads = useRequest((signal) => selectedPageId ? staffApi.leads(b | button disabled while request runs | "تم تنزيل ملف العملاء."; "تم حذف السجل." | no | yes (confirm step) | none found | code |
| Staff: leads | Lead export downloaded. / Lead deleted. | staff/features/screens/operations/leads.tsx:18 | async function exportCsv() { setExporting(true); setStatus(""); try {  | button disabled while request runs | "تم تنزيل ملف العملاء."; "تم حذف السجل." | no | yes (confirm step) | none found | code |
| Staff: leads | Lead export downloaded. / Lead deleted. | staff/features/screens/operations/leads.tsx:19 | async function remove(leadId: string) { setPendingDelete(true); setSta | button disabled while request runs | "تم تنزيل ملف العملاء."; "تم حذف السجل." | no | yes (confirm step) | none found | code |
| Staff: media | Compressing image\u2026 / Uploading\u2026 | staff/features/screens/operations/media.tsx:22 | const assets = useRequest((signal) => staffApi.businessMedia(businessI | button disabled while request runs | "\u062c\u0627\u0631\u064d \u0636\u063a\u0637 \u0627\u0644\u0635\u0648\u0631\u0629\u2026"; "\u062c\u0627\u0631\u064d \u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" | no | yes (confirm step) | none found | code |
| Staff: media | Compressing image\u2026 / Uploading\u2026 | staff/features/screens/operations/media.tsx:33 | const asset = await staffApi.uploadMedia(businessId, uploadPageId, upl | not found | "\u062c\u0627\u0631\u064d \u0636\u063a\u0637 \u0627\u0644\u0635\u0648\u0631\u0629\u2026"; "\u062c\u0627\u0631\u064d \u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u0631\u0629\u2026" | no | no | none found | code |
| Staff: media | Photo deleted. / Upload target page | staff/features/screens/operations/media.tsx:52 | async function remove(target: { id: string; pageId: string }) { setPen | button disabled while request runs | "too_large"; "تم حذف الصورة." | no | yes (confirm step) | none found | code |
| Staff: cards | not found within 12 lines (read by hand) | staff/features/screens/operations/cards.tsx:17 | const cards = useRequest((signal) => staffApi.staffCards(businessId, { | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | code |
| Staff: cards | not found within 12 lines (read by hand) | staff/features/screens/operations/cards.tsx:18 | const replacements = useRequest((signal) => staffApi.staffCards(busine | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | code |
| Staff: cards | Card change recorded. | staff/features/screens/operations/cards.tsx:35 | await staffApi.mutateStaffCard(businessId, cardId, mode, { ...(mode == | button disabled while request runs | "تم تسجيل التغيير." | no | yes (confirm step) | none found | code |
| Staff: cards | Card change recorded. / Card replaced. | staff/features/screens/operations/cards.tsx:47 | await staffApi.replaceStaffCard(businessId, selected.cardId, { replace | not found | "تم تسجيل التغيير."; "تم استبدال البطاقة." | no | yes (confirm step) | none found | code |
| Staff: invitations | Invitation sent again. / Invitation sent. | staff/features/screens/operations/invitations.tsx:47 | const invitations = useRequest((signal) => staffApi.ownerInvitations(b | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | S02 (Invite owner) |
| Staff: invitations | Enter a valid email address. | staff/features/screens/operations/invitations.tsx:74 | const result = await staffApi.issueOwnerInvitation(businessId, { email | not found | not found in window (error text: see error-text.ts) | no | no | none found | S02 (Invite owner) |
| Staff: invitations | not found within 12 lines (read by hand) | staff/features/screens/operations/invitations.tsx:83 | const result = await staffApi.resendOwnerInvitation(businessId, item.i | not found | "أُلغيت الدعوة. لم يعد الرابط يعمل." | no | no | none found | S02 (Invite owner) |
| Staff: invitations | No owner invitations / Owner email | staff/features/screens/operations/invitations.tsx:92 | await staffApi.revokeOwnerInvitation(businessId, item.invitationId, {  | button disabled while request runs | "أُلغيت الدعوة. لم يعد الرابط يعمل." | no | no | none found | S02 (Invite owner) |
| Staff: branches | Branches & pages / Show archived | staff/features/screens/branches.tsx:19 | const overview = useRequest((signal) => staffApi.overview(businessId,  | button disabled while request runs | "تم إنشاء الفرع «${title.trim()}»." | no | no | none found | code |
| Staff: branches | Branches & pages / Show archived | staff/features/screens/branches.tsx:20 | const branches = useRequest((signal) => staffApi.branches(businessId,  | button disabled while request runs | "تم إنشاء الفرع «${title.trim()}»." | no | no | none found | code |
| Staff: branches | Branches & pages / Show archived | staff/features/screens/branches.tsx:22 | async function createBranch(event: FormEvent) { event.preventDefault() | button disabled while request runs | "تم إنشاء الفرع «${title.trim()}»." | no | no | none found | code |
| Staff: branches | Parent page / Select a main page | staff/features/screens/branches.tsx:42 | async function save() { setPending(true); setMessage(""); try { await  | button disabled while request runs | "تم حفظ المنطقة الزمنية." | no | no | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/counter-ring-host.tsx:46 | ? await counterCall<ConfirmReply>(`${page[0]}counter/orders/${encodeUR | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | code |
| Cashier ring / list | not found within 12 lines (read by hand) | owner/counter-ring/late.ts:70 | ? await counterCall<LateAnswer>(`${counterBase(place)}${path}`) | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: Stop orders sheet | not found within 12 lines (read by hand) | owner/order-stops/sources.ts:37 | return { key: path, read: () => counterCall<OrderStopsAnswer>(path).th | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: Stop orders sheet | not found within 12 lines (read by hand) | owner/order-stops/sources.ts:38 | change: (change) => counterCall<OrderStopsAnswer>(path, change, "PUT") | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: counter/order-code-scan | not found within 12 lines (read by hand) | owner/screens/counter/order-code-scan.tsx:111 | const answer = await counterCall<ScanPrices>(`${base}/orders/scan`, {  | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: counter/order-code-scan | Already received. Nothing was sent twice. / Sent to the staff phones. | owner/screens/counter/order-code-scan.tsx:122 | const answer = await counterCall<{ sent?: true; already?: true; cancel | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:6 | // domain/counter.ts); requests in counter-api.ts. Loaded only on a ph | not found | not found in window (error text: see error-text.ts) | yes (undo) | yes (confirm step) | vibration (tap) | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:85 | const found = await counterCall<Lock>("/owner/counter"); | not found | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:90 | const answer = await counterCall<CounterState>(counterBase(found.data) | not found | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:106 | const answer = await counterCall(counterBase(lock) + "/pager-device",  | not found | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Leave cashier mode | owner/screens/counter/cashier-app.tsx:203 | const answer = await counterCall(base + "/sign-in", { cashierId: picke | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Which manager? / Back | owner/screens/counter/cashier-app.tsx:230 | const answer = await counterCall(base + "/unlock", { cashierId: picked | button disabled while request runs | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:269 | // so its time (counter-api.ts newKey) is when the press happened. | not found | not found in window (error text: see error-text.ts) | no | no | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:279 | const answer = await counterCall<T>(base + path, payload); | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | not found within 12 lines (read by hand) | owner/screens/counter/cashier-app.tsx:299 | void counterCall<{ token: string; url: string \| null }>(base + "/card | not found | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Stamp added. | owner/screens/counter/cashier-app.tsx:316 | const orderCalls = madeCalls(`${base}/orders`, (path, body) => counter | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Stamp added. | owner/screens/counter/cashier-app.tsx:321 | <PagerOrderCard locale={ar ? "ar" : "en"} pageUrl={base} onMark={async | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Stamp added. | owner/screens/counter/cashier-app.tsx:324 | const answer = await counterCall<OrderStampAnswer>(`${base}/orders/${e | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Stamp added. | owner/screens/counter/cashier-app.tsx:331 | const answer = await counterCall<{ groupStamped?: number }>(`${base}/o | button disabled while request runs | not found in window (error text: see error-text.ts) | no | yes (confirm step) | none found | C01–C05, K01–K05 |
| Owner: counter/cashier-app | Change name / Add name | owner/screens/counter/cashier-app.tsx:448 | <Button type="button" variant="ghost" size="sm" onClick={() => void co | not found | not found in window (error text: see error-text.ts) | yes (undo) | no | none found | C01–C05, K01–K05 |
| Owner: Order history | not found within 12 lines (read by hand) | owner/order-history/safety.ts:76 | try { await navigator.share({ files: [file] }); return true; } catch { | not found | not found in window (error text: see error-text.ts) | no | no | none found | code |
| Owner: overview | Edit your page / Copied | owner/screens/overview.tsx:60 | void navigator.clipboard?.writeText(window.location.origin + pathFor(b | not found | not found in window (error text: see error-text.ts) | no | no | none found | A05 (Copy editing link), K10/K11 (Stop orders, Turn on) |
| Owner: share/share-screen | AbortError | owner/screens/share/share-screen.tsx:86 | if (!navigator.share) { | not found | not found in window (error text: see error-text.ts) | no | no | none found | A04 (Copy link) |
| Owner: share/share-screen | AbortError / Link copied. | owner/screens/share/share-screen.tsx:92 | await navigator.share(sharePng ? { title, text: `${title}\n${address}` | not found | "Link copied."; "Copy didn't work here. Press and hold the link to copy it." | no | no | none found | A04 (Copy link) |
| Owner: share/share-screen | AbortError / Link copied. | owner/screens/share/share-screen.tsx:95 | if (sharePng && (reason as Error)?.name !== "AbortError") await naviga | not found | "Link copied."; "Copy didn't work here. Press and hold the link to copy it." | no | no | none found | A04 (Copy link) |
| Owner: share/share-screen | AbortError / Link copied. | owner/screens/share/share-screen.tsx:101 | await navigator.clipboard.writeText(address); | not found | "Link copied."; "Copy didn't work here. Press and hold the link to copy it." | no | no | none found | A04 (Copy link) |
| Waiter page: table orders | Scan order code (English seen; Arabic string in the W table of waiter.js, not read) | waiter.js:349-352 (scan) | opens the scan dialog | none (local) | camera message (no camera) in the dialog | no | no | none | code |
| Waiter page: scan dialog | Add order / Add (W.add) | waiter.js:267 and :353 (typed → paste) | reads the pasted code; no request | none (local) | dialog text: not an order code / more than 3 hours old / not on the menu | no | no | none | measured: W02 (Add order) |
| Waiter page: scan dialog | Take a photo of the code (W.photo) | waiter.js:267, :362 (file input → photo) | decodes the photo; no request | none (local) | dialog text (code) | no | no | none | code |
| Waiter page: scan dialog | Close (W.close) | waiter.js:354 (close) | closes the dialog | none | none | no | no | none | measured in waiter-states (Close) |
| Waiter page: order card | Done / Reopen (W.done, W.reopen) | waiter.js:198, :358 (toggle: entry.done = !entry.done; save()) | card moves between Open and Done at once (localStorage only) | none (local) | none | yes (Reopen) | no | none | measured: W01 (stale status, see Part 1 note); still picture of result: waiter-en-one-done.png |
| Waiter page: order card | Show to cashier (W.show) | waiter.js:198, :359 (showCode) | opens the code as a QR for the cashier to scan | none (local) | none | no | no | none | measured: W03 (stale status, not reliable) |
| Waiter page: order card | WhatsApp cashier (W.whatsapp) | waiter.js:199, :360 (whatsapp) | opens WhatsApp to the saved cashier number (needs a number) | none | dialog text for missing number (code) | no | no | none | code |
| Waiter page: cashier number | Change cashier number / Save (W.change, W.save) | waiter.js:316-322, :363 | saves the cashier number on this phone (localStorage); invalid number shows a hint | none | hint text (W.badNumber) | no | no | none | code |
| Waiter page: help | Help (W.help) | waiter.js:367-368 | opens help text dialog | none | none | no | no | none | code |

## Screens: owner app (F1–F17)

Screen IDs: **F1–F16** owner routes (sidebar order), **F17** owner sign-in / session ended (code only), **F18–F23** cashier phone, **F24–F27** waiter page, **F28–F44** staff routes, **F45** staff unknown route (code only).

Each owner route was loaded at 390×844 in English and in Arabic (`owner-routes-*` specs). Numbers are from `measure/owner-en.jsonl` and `measure/owner-ar.jsonl`. "Dark" = a filled dark button (the main style). The "Stats" and "Wi-Fi sign-ups" labels are the sidebar names; the page heading in the app is sometimes different (see WORDS on F3 and F8).

### Owner routes: first look (English, 390×844)

| ID | Route (sidebar name) | Heading in app | Visible buttons (first view) | Dark buttons | Height | Picture |
|---|---|---|---|---|---|---|
| F1 | Home (`/owner/`) | Home | 10 buttons, 12 interactive | "Edit your page" (y≈257–296) | 2.06 screens | `owner-en-overview.png` |
| F2 | Share & QR code | Share & QR code | 12 | "Share" | 1.14 | `owner-en-share.png` |
| F3 | Pages | business name (not "Pages") | 22 | "Publish" (top bar) | 1.00 | `owner-en-pages.png` |
| F4 | Products | Products | 11 buttons (31 interactive) | "Publish products" | 4.52 | `owner-en-catalog.png` |
| F5 | Planned changes | Planned changes | 8 | "New schedule" ×2 | 1.00 | `owner-en-schedules.png` |
| F6 | Media | Media | 6 | none | 1.49 | `owner-en-media.png` |
| F7 | Stats (analytics) | Stats | 6 | none | 1.17 | `owner-en-analytics.png` |
| F8 | Wi-Fi sign-ups (leads) | Wi-Fi sign-ups | 9 | none | 1.37 | `owner-en-leads.png` |
| F9 | Wi-Fi setup (wifi) | Wi-Fi setup | 10 | "Done" | 1.36 | `owner-en-wifi.png` |
| F10 | Pager devices | Pager devices | 8 | "Connect this device" | 3.37 | `owner-en-pager-devices.png` |
| F11 | Order history | Order history | 6 | none | 1.15 | `owner-en-order-history.png` |
| F12 | Loyalty stamps | Loyalty stamps | 6 (13 interactive) | none ("Save program" is grey until something changes) | 3.88 | `owner-en-loyalty.png` |
| F13 | Change page link (requests) | Change page link | 7 | "Send request" | 1.19 | `owner-en-requests.png` |
| F14 | People & access (collaborators) | People & access | 7 | "Send invitation" | 1.48 | `owner-en-collaborators.png` |
| F15 | Plan & usage (usage) | Plan & usage | 7 | none | 1.88 | `owner-en-usage.png` |
| F16 | Help | How can we help? | 10 | none | 2.10 | `owner-en-help.png` |

Arabic heights are close (for example Products 4.43 screens, Loyalty 3.67, Help 2.10). Full Arabic numbers: `measure/owner-ar.jsonl`.

Staff note on the same screens: the staff app does not have the owner's press effect (`phone.css` is loaded only by the owner app).

### F1 Home — `/owner/` — `apps/owner/screens/overview.tsx`

1. **For**: the café owner (or manager) on their phone, opened after sign-in. For: checking that orders are open, editing the page, sharing the link, finishing set-up.
2. **Everything on it** (seen): top bar with sidebar toggle, "العربية" (language), "Actions" menu; breadcrumb (business / page name); title "Home" and subtitle "Pick what you want to do."; "Show me this page" (tour); dark "Edit your page"; outline "Copy the editing link" (changes to "Copied"); "Orders now" card with On-site / Delivery / Pickup rows each with an "Open" badge and a "Stop orders" button; "Get your page ready for customers" checklist (3 of 4 done, with "Hide"); round "+" button bottom right with no label.
3. **States**
| State | How | What they see | Can do | Picture |
|---|---|---|---|---|
| Normal, checklist 3 of 4 | fresh café | checklist with three struck-through items | open each item, hide the list | seen, `owner-en-overview.png` |
| Tour card open | first visit | "New here? See this page in 5 steps" with "Show me" / "No thanks" at the bottom | dismiss or start tour | seen (picture shows it at the bottom) |
| Stop orders sheet | "Stop orders" | sheet "Stop orders — What stops? All orders / On-site / Delivery / Pickup — Until when? 30 minutes / Rest of today / Until …" | choose and confirm, or close | seen (action O04, `shots/actions/O04-delay-1s.png`) |
| Copy ok | "Copy the editing link" | label changes to "Copied" in place (measured in A05: "Copied" at 100 ms and at end) | — | measured, `measure/actions.jsonl` A05 |
| Loading, offline, error, session ended | — | — | — | code only |
4. **What happens by itself**: the "Open" badges can change when a guest order type is switched on or off by the owner elsewhere; no live update was checked. Not seen.
5. **Findings**
- **FEEDBACK, low**: "Copy the editing link" changes its own label to "Copied" (`overview.tsx:67`, measured in A05). This is in the right place. The result is only a label; the screen does not say what was copied.
- **WORDS, low**: the "Open" badge next to On-site, Delivery and Pickup is a status, but it sits in the same row style as an action. A new person cannot tell whether tapping the row does something (seen `owner-en-overview.png`).
- **COMPETING, low**: on the first view the dark button is "Edit your page"; "Copy the editing link" and "Stop orders" are outlined but full-width-looking, so three choices compete in one screen.
- **LAYOUT, medium**: the round "+" button (no label) sits over the bottom-right of the content on every owner route at 390 px. On this screen it covers the right end of the checklist rows (seen `owner-en-overview.png`).
- **CROWDED, low**: the page is 2.06 screens tall; the checklist is below the fold.
- **PURPOSE, low**: the title "Home" and the subtitle "Pick what you want to do." do not say what the café owner's page is or where orders go.

### F2 Share & QR code — `apps/owner/screens/share/share-screen.tsx`

1. **For**: the owner, when they want the page link or a QR code to print or post. Often at the counter or on a table card.
2. **Everything on it** (seen): "Share" (dark, opens the phone share sheet when it exists), "Copy link", "Print QR", "PNG", "SVG" (downloads); plus the QR preview and page link text.
3. **States**
| State | How | What they see | Picture |
|---|---|---|---|
| Normal | page published | QR preview and buttons | seen, `owner-en-share.png` |
| Copy ok | "Copy link" with clipboard permission | "Link copied." in a status line (`share-screen.tsx:102`) | seen in action A04 (`shots/actions/A04-delay-1s.png`) |
| Copy refused | clipboard blocked | "Copy didn't work here. Press and hold the link to copy it." | code `share-screen.tsx:104`; seen in the first run (earlier headless run without clipboard permission) |
| Loading, failed, no page yet | — | — | code only |
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, low**: the copy result is a line of text in the status area below the QR preview (`measure/actions.jsonl` A04 reports the line at `top: 778` px). It is not beside the "Copy link" button. The line stays until the next action.
- **WORDS, low**: "Share", "Copy link" and "Print QR" sit in one row; what "Share" does on a phone (system share sheet or copy) was not checked (unsure).
- **unsure**: whether the QR is shown before the page is published was not checked.

### F3 Pages — `apps/owner/screens/pages-editor.tsx`, live editor `apps/owner/screens/live-editor/`

1. **For**: the owner, to change the look of the customer page: template, text and photos. Published with "Publish".
2. **Everything on it** (seen): top bar: "Actions" menu, "العربية", pencil icon (edit mode), eye icon (preview), dark "Publish"; under the bar: business name and "Saved privately" status; "Page template" picker with ten templates (NexTap classic, Espresso, Olive garden, Amber crumbs, Clay studio, Rose velvet, Chef's green, Cake red, Menu blue, Candy cart) in tabs "Calm & classic", "Playful & bold", "Street & poster"; "Button and title text", "Button messages"; "Show me this page".
3. **States**
| State | How | What they see | Picture |
|---|---|---|---|
| Normal | page open | template list, "Saved privately" | seen, `owner-en-pages.png` |
| Publish sheet | press "Publish" | sheet "Orders will follow your hours. After you publish, guests can send orders only at each order type's times. Unless you changed them, those are your opening hours." with "Publish", "Change the times", "Cancel" | seen, `shots/actions/A06-delay-end.png`; no request until "Publish" is pressed |
| Preview frames | page open, scrolled to the frames | both frames load (HTTP 200) and show the business name, location, hours and rating; no JSON text. At 390 px the frames are short strips (77 px EN, 97 px AR) | verified 13:4x UTC, `shots/routes/pages-frames-en.png`, `measure/pages-frames.jsonl` |
4. **By itself**: nothing.
5. **Findings**
- **Checked, no bug**: both preview frames load (HTTP 200) and show the business page content (name, location, hours, rating). At 390 px they are short strips, 77 px tall in English and 97 px in Arabic.
- **MISLEADING, medium**: the screen title is the café name, not "Pages". The sidebar says "Pages" and the screen does not.
- **PURPOSE, medium**: "Page template" and "Publish" are first-visit choices; the screen does not say that the customer page is what changes or that nothing reaches customers until "Publish".
- **COMPETING, low**: the top bar has four controls (Actions, language, pencil, eye) and a dark "Publish".
- **FEEDBACK, medium**: the first press on "Publish" opens a sheet and sends nothing (measured: no request in 2.9 s). The sheet is the only sign that the page is not yet published; the status line still reads "Saved privately" behind it.
- **WORDS, low**: "Orders will follow your hours" is clear; "Unless you changed them, those are your opening hours" is long for a phone.
- **LAYOUT, low**: at 390 px the top bar stacks business name, template label and four controls in one row; the name is cut to "Morning Bun …" (`owner-en-pages.png`).
- **DUPLICATE, low**: "Show me this page" appears here and on all other routes (tour link).

### F4 Products — `apps/owner/screens/catalog/index.tsx`, `save-changes.tsx`, `publish-status.tsx`

1. **For**: the owner or manager, to add, edit, hide or sell out products and their categories, then publish.
2. **Everything on it** (seen in code and in the probe): "Add product", "Add category", "Save categories", "Publish products" (dark), and per product row "Up", "Down", "Delete", "Choose photo".
3. **States**: first view with 4 product rows and a height of 4.52 screens (3818 px). Other states from code: "Saving…", "Saved", "Not saved. Try again." with "Only you see it until you publish" (`save-changes.tsx:123-137`); publish outcomes in `publish-status.tsx:40-47` ("Published. Your customers see it now.", delayed, "Publish your page" link, failed, unconfirmed).
4. **By itself**: nothing.
5. **Findings**
- **CROWDED, high**: the page is 4.52 screens tall with 4 product rows in the first pass (31 interactive elements in view). A price change needs the product row to be found by scrolling, then "Publish products" at the top of the page to make it live. The exact tap count for one change was not measured.
- **FEEDBACK, medium**: "Save categories" → "Catalog draft saved." appears in place (`catalog/index.tsx:139`); the saved state is text only. Measured in action O02 (`shots/actions/O02-delay-end.png`, status "Catalog draft saved.").
- **FEEDBACK, high (measured)**: with a failing save (O02 fail), the page shows "Something went wrong. Try again." as a status line; it does not say which change failed.
- **COMPETING, low**: "Publish products" is the only dark button on the first view (style of "Add product" and "Save categories" not checked).
- **PURPOSE, low**: the subtitle describes the products but does not say that customers only see changes after "Publish products" (the status line says "Only you see it until you publish" per row, code only).

### F5 Planned changes (schedules) — `apps/owner/screens/schedules.tsx`, `live-editor/editors/offers-api.ts`

1. **For**: the owner who wants opening hours or an offer to change on a future day without touching the page by hand.
2. **Everything on it** (seen): "Show me this page"; dark "New schedule" (header); "Scheduled updates" card; empty text "No scheduled updates" with the text "Tap New schedule, choose what changes and when, then publish it." and a second dark "New schedule" button; floating "+" bottom right. In code: "Save draft" / "حفظ المسودة" (`schedules.tsx:433`), "Publish schedule" / "نشر الجدول" (`:446`), "Cancel schedule" with a confirmation (`:309`), "Close editor" (`:459`), "Edit" (تحرير).
3. **States**
| State | How | What they see | Picture |
|---|---|---|---|
| Empty | no schedules | card with two "New schedule" buttons | seen, `owner-en-schedules.png` |
| Editor, saving, published, cancelled | — | code only (`schedules.tsx`, outcome notice) | code only |
4. **By itself**: scheduled changes go live without a tap (not seen in browser).
5. **Findings**
- **DUPLICATE, high**: three ways to start a schedule on an empty screen: the header "New schedule", the empty-card "New schedule", and the round "+" (seen `owner-en-schedules.png`). The first two are dark and look the same.
- **PURPOSE, medium**: the empty text says "Tap New schedule, choose what changes and when, then publish it." — the user must already know what a schedule is; the page subtitle is not the same wording.
- **WORDS, low**: "Planned changes" (sidebar), "Scheduled updates" (card) and "New schedule" (button) name the same object in three words.

### F6 Media — `apps/owner/screens/media.tsx`

1. **For**: the owner, to see photos in the library, delete unused ones and check where each is used.
2. **Everything on it** (seen): "Show me this page"; list of photos with a title ("Item photo" and similar), "used in 1 place" text, and a "Delete" button per photo (only when the photo is not used — `media.tsx` shows delete only when `referencesCount === 0`).
3. **States**: normal (1.49 screens, six visible buttons). Delete: confirm (native browser dialog "Delete Photo 1 (AVIF)? This can't be undone."), then "Deleting…" with all delete buttons disabled, then "Photo deleted." as a status line (`media.tsx:43-54`, action A08 measured: confirm accepted, request answered in 2.5 s, status "Photo deleted." visible at 100 ms, see `shots/actions/A08-delay-end.png`).
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, medium**: the result of "Delete" is a line of text at the top of the list ("Photo deleted."), while the press was on a row further down. Measured in A08.
- **WORDS, medium**: the native confirm uses the photo name ("Photo 1 (AVIF)") — a technical format name shown to a café owner. Native dialog (not the app's own sheet) is different from the rest of the app's confirms (MOTION/WORDS).
- **MISSING, medium**: a photo that is used in a page cannot be deleted; the screen shows "used in 1 place" but does not say where the place is or how to remove the use first (code: no delete button; picture: text only).

### F7 Stats (analytics) — `apps/owner/screens/analytics.tsx`

- **For**: the owner, to see orders and visits. 1.17 screens. No primary button. Seen. Code only for the data states (loading, empty, error). Findings: **PURPOSE, medium**: the page title "Stats" and the sidebar "Stats" do not say what is counted (not checked in code in detail; unsure).

### F8 Wi-Fi sign-ups (leads) — `apps/owner/screens/leads.tsx`

1. **For**: the owner, to see guests who signed up through the Wi-Fi form and to export the list.
2. **Everything on it** (seen): header "Export CSV" (outline, `leads.tsx:113`), description "People who filled in your Wi-Fi form. Old, expired sign-ups are not shown.", "All Wi-Fi forms" filter and "Apply filters"; list; empty state "No active leads".
3. **States**: empty (seen in the first route pass as the list area), export ok (download; code `:81`), export failed ("Export unavailable (500)." measured in A03 fail mode, `shots/actions/A03-fail-end.png`), "Confirm delete" inline after "Delete" (`leads.tsx:302`), load failed (ErrorState with retry, code).
4. **By itself**: nothing.
5. **Findings**
- **WORDS, high**: the sidebar says "Wi-Fi sign-ups" and the subtitle says "People who filled in your Wi-Fi form". The Arabic heading "تسجيلات الواي فاي" is literal. Both are clear for the owner but the sidebar also has "Wi-Fi setup" (F9), so two Wi-Fi items sit next to each other.
- **DUPLICATE, low**: "Wi-Fi sign-ups" and "Wi-Fi setup" both show Wi-Fi in their names, one for the form's answers and one for the form's settings.
- **FEEDBACK, medium**: after "Export CSV" succeeds nothing is shown on the screen (measured in A03 delay: no text at 100 ms, 1 s or end; the download is the only sign). The failure shows a text line.
- **unsure**: what an export with no rows gives was not checked.

### F9 Wi-Fi setup — `apps/owner/screens/wifi.tsx`, `live-editor/editors/wifi-form-editor.tsx`

- **For**: the owner, once, to set the network name and the sign-up form for guests.
- **Everything on it** (seen): form fields (network name / password / form question fields, code), "Done" (dark, `wifi.tsx`), status line.
- **States**: saved: "Wi-Fi saved. Publish the page to show the change to customers." (`wifi.tsx:30`, measured in O03 at 100 ms, 1 s and end, `shots/actions/O03-delay-end.png`); failed: "Something went wrong. Try again." as alert (O03 fail).
- **Findings**
- **MISLEADING, medium**: "Done" is dark and says "Saved" in the line under it, but the change does not reach customers until "Publish" on the Pages screen (F3). The line does say so, but the button says "Done", which reads as finished.
- **FEEDBACK, low**: the save message appears at the top of the form, not next to the "Done" button (seen in picture `owner-en-wifi.png`).

### F10 Pager devices — `apps/owner/screens/pager-devices.tsx`, `pager-devices.ts`, `pager-order.tsx`

1. **For**: the owner, to pair the phones or pagers that ring when a guest orders (the "ring" devices), set limits, and send a test ring.
2. **Everything on it** (seen): "Stop orders" (header), "Connect this device" (dark), "Turn on counter mode", "Save" (×4), "Save limits", "Send test ring", "Edit", "Remove" per device; height 3.37 screens; 8 visible buttons.
3. **States** (measured in A11, O01 is not measured — see Part 1): "Send test ring" delay: "Rang 1 device." and "Counter mode is off." at 100 ms; fail: "Something went wrong. Try again." as alert and "Counter mode is off." as status.
4. **By itself**: pager rings are not measured.
5. **Findings**
- **COMPETING, high**: 8 visible buttons in the first view, and four buttons named "Save" plus "Save limits" on one screen. Identical names make it hard to tell which "Save" saves which card without reading each card (PURPOSE/SPEED).
- **WORDS, medium**: "Counter mode is off." appears in the same status area as "Rang 1 device." (A11). The owner reads both as results of the ring. The second is a state, not a result.
- **CROWDED, medium**: 3.37 screens; the pager list is below the fold.
- **unsure**: "Rang 1 device." and "Counter mode is off." are shown together after a test. The screen does not say which device rang or how the two relate (not checked further).
- **DUPLICATE, low**: "Stop orders" is in the header here and on Home (F1).

### F11 Order history — `apps/owner/screens/order-history.tsx`

- Seen (1.15 screens, 6 buttons, no dark button). Code for the list rows and states (loading, empty, failed).
- Finding **PURPOSE, low**: no first-line description of what a "guest order" is or where the order goes (code and picture).
- Finding **MISSING, medium**: no way to search for one order by table or code from the screen (not in code; unsure whether the list has filters — check the screen before deciding).

### F12 Loyalty stamps — `apps/owner/screens/loyalty.tsx`

1. **For**: the owner, to set up the stamp card (stamps needed, reward, wait between stamps), add cashiers and their PINs, turn on counter mode for a phone, and look up or fix a guest card.
2. **Everything on it** (seen): "Stamps are on" checkbox; "Stamps for one free item" number; "Wait between stamps on one card" number + unit select (minutes); "Free item (English)" and "(Arabic)" fields; "Most stamps one cashier can give a day"; the group-orders choice ("No line", "One stamp, for the guest who sends the order", "A stamp for each guest who added their number"); "Save program" (grey until a change); "Cashiers and PINs" with Name, Role (select: Cashier / Manager), PIN fields, "Add", "Turn off", "New PIN", "Tables", "Turn on cashier mode on this phone"; guest card lookup with "Remove" and "Yes, delete the card"; fix count "Confirm change" / "Save". Height 3.88 screens (3274 px).
3. **States** (seen): default (picture `owner-en-loyalty.png`), save ok ("Saved. It works now." under the form, A01 delay at 2.9 s), save failed ("Something went wrong. Try again." alert, A01 fail), turn-on counter mode failure (A02: see Part 1). Empty cashier list, long names, and conflict are code only.
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, high (measured)**: while "Save program" waits, the button is grey (disabled) and there is no spinner (`busy = 0` at 100 ms and 1 s, A01 delay). Nothing else on the screen says it is working. The result line appears above the button, below the group-orders block, 400 px down from the top of the page at the end (`shots/actions/A01-delay-end.png`).
- **COMPETING, medium**: "Save program" is grey until something changes, so the first-view has no dark button on a page of 3.88 screens.
- **LAYOUT, medium**: the round "+" button covers the right side of the "Free item (Arabic)" input and the PIN field (seen `shots/actions/A01-delay-100ms.png` and `owner-en-loyalty.png`).
- **WORDS, medium**: "Stamps for one free item" and "Wait between stamps on one card" are two different waits; the page does not say which one applies to a cashier's second press (code: `cooldownMinutes`).
- **MISLEADING, medium**: "Turn on cashier mode on this phone" (A02) returned the alert "Add a manager first: only a manager's PIN can take a phone out of cashier mode." in the delay run. The text talks about taking a phone *out* of cashier mode when the owner pressed *turn on*. The cause was not confirmed (the seeded café had a manager, so the message may be from a different check). Unsure.
- **SPEED, medium**: to add a cashier, the owner fills Name, Role, PIN, then presses "Add" (4 steps). Turning on counter mode needs a manager PIN first (the alert above).
- **BUG, medium (code)**: on success the counter-mode switch does a full page reload (`window.location.replace("/owner/")`, `loyalty.tsx:~389-393`). Every other save on this screen keeps the page in place.

### F13 Change page link (requests) — `apps/owner/screens/url-requests.tsx`

- **For**: the owner, to ask NexTap to change the page's web address (slug). 1.19 screens.
- **Everything on it** (seen): "Send request" (dark, disabled until the slug and reason are filled, `url-requests.tsx`), the fields, the status line "Request sent" text (code `:57`).
- **States**: disabled (default), sent (code), failed (code). Not measured in browser.
- **Findings**
- **MISLEADING, medium**: the owner can send a request but the page address does not change for the customers until NexTap decides; the screen title "Change page link" suggests the owner changes it directly (code: a request goes to `slug-change-requests`).
- **MISSING, medium (unsure)**: after sending, the owner has no place in this screen to see the request's status; the code read did not show a list of requests here. Not checked in browser.

### F14 People & access (collaborators) — `apps/owner/screens/collaborators.tsx`

1. **For**: the owner, to invite a person to help manage the café, and to decide which pages each person may use.
2. **Everything on it** (seen in the first view): "Invite collaborator" card with "Email address" (email input), "Send invitation" (dark, `collaborators.tsx:210-211`), status notice under the form (`:213-216`); list of people with their status, "Resend" (`:407-414`), "Revoke" (`:416-423`, no confirm), per-page access checkboxes and "Save page access" (`~:283-350`).
3. **States** (code, plus the picture of the empty list): invite sent, invite failed, revoke, resend, save access. The action run for this screen did not reach the input in the first attempt (see Part 1; A09 not run).
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, high (code)**: one shared status line (`notice`, `collaborators.tsx:35`) is drawn only under the invite form (`:213-216`). "Resend", "Revoke" and "Save page access" report through the same line, so the result of a press on a person's row appears far above that row. This is the same placement problem as the Products and Media screens.
- **BUG, medium (code)**: "Revoke" (`:416-423`) has no confirmation step, while "Remove" on Loyalty asks first (`loyalty.tsx:431`). A wrong tap removes the person's access at once (code only; not reproduced).
- **COMPETING, low**: "Send invitation" is the only dark button, while "Save page access" (further down) is the main action for the second job.
- **WORDS, medium**: "Revoke" (إلغاء in Arabic) is the same Arabic word as "Cancel" (إلغاء) used elsewhere, so the Arabic button can read as "cancel the invite" or "cancel the access".

### F15 Plan & usage (usage) — `apps/owner/screens/usage.tsx`

- Seen (1.88 screens, 7 buttons, no dark button). Code: the plan name, usage bars and limits. Findings: **PURPOSE, medium**: no line says what the plan allows or who to call to change it (the page says "contact NexTap" in code only; unsure). **MISSING, medium**: no way to see a locked feature's tier from the place where the lock happens (code only; for example Loyalty needs tier 4 — the staff app shows it; the owner's locked state was not seen).

### F16 Help — `apps/owner/screens/help.tsx`

- Seen (2.10 screens, 10 buttons, no dark button). Heading "How can we help?" (Arabic "محتاج مساعدة في إيه؟"). Findings: **DUPLICATE, low**: "How to do this" and "Show me this page" on other screens lead to the same kind of help. **PURPOSE, low**: the owner cannot tell which help item answers a problem without reading them (`owner-en-help.png`).

### F17 Owner sign-in / session ended — `apps/owner/screens/sign-in.tsx`, `workspace.tsx` — code only

- A 401 response on an owner call shows the sign-in screen (`workspace.tsx`, `sign-in.tsx`); a POST to sign in goes to the same origin (`sign-in.tsx:51`).
- Findings: **MISSING, high (code)**: no screen says "your session ended, your changes on this screen are not saved". A half-finished form may be lost when the sign-in screen replaces it (code only, not tested).
- **MISSING, medium (code)**: no offline screen. Offline shows as per-screen text ("Couldn't reach NexTap. Check your internet connection and try again.") in each place that fetches data.
- Unknown owner routes (`*`) redirect to Home (no 404 screen; code).

---

### Cashier phone (counter mode in the owner app, `apps/owner/screens/counter/`)

The cashier phone is the owner app in counter mode: `counter/cashier-app.tsx`, `pin-pad.tsx`, `counter-ring/` (ring, banners, vibration). It is opened with "Turn on cashier mode on this phone" (F12). The pages below were reached by the counter-phone route in the browser (`cashier-states.spec.ts`, `act-cashier.spec.ts`). Pictures are 390×844 in English.

#### F18 Ring gate ("Tap anywhere to turn the ring on")

1. **For**: a counter phone that has just opened the app. It needs one tap before it can ring for orders.
2. **Everything on it** (seen): a full yellow screen; title "Tap anywhere to turn the ring on"; text "After the app opens, the phone needs one tap before it can ring for orders." No button; the whole screen is the target.
3. **States**: shown once per open (seen, `shots/routes/cashier-en-ring-gate.png`). Note: the file `shots/routes/cashier-en-signin-list.png` is the **same ring-gate picture**, not the sign-in list (the capture ran before the list appeared). The sign-in list was measured by its buttons only (5 visible buttons) and has no correct picture yet.
4. **By itself**: nothing.
5. **Findings**
- **PURPOSE, high**: a new person sees a yellow screen with no button and no word for "ring"; the reason (orders can ring the phone) is not stated, and the tap target is not shown.
- **unsure**: what the screen shows right after the tap was not captured; the "Ring on" text is seen later in the header (F20).
- **MISLEADING, medium**: the file name and the test name say "sign-in list", but the picture the audit saved for it shows this screen. Anyone who reads the screenshot folder would be misled.

#### F19 Sign-in list ("Who is at the counter?")

1. **For**: the first person at a shared counter phone each shift.
2. **Everything on it** (measured): header "Counter" with the café and "Front counter" label, "Ring on" text (top right), "العربية"; heading "Who is at the counter?"; one button per cashier (the test café had "Counter Sara"); 5 visible buttons, 3 interactive in the main area, no dark button (`measure/cashier-states.jsonl`).
3. **States**: normal (measured); no cashiers yet (code: an empty list message; not seen); wrong PIN goes to F20.
4. **By itself**: nothing.
5. **Findings**
- **MISSING, high**: no screen for "I am not on the list" (a new cashier, a lost cashier). The only way to add a cashier is the owner's Loyalty screen (F12), so the counter phone cannot add one (code; not seen).
- **MISSING, medium**: no screen for a cashier who forgot the PIN. "New PIN" exists only on the owner's Loyalty screen (`loyalty.tsx`, `pinFor`).
- **unsure**: the picture of this screen was not captured (see F18).

#### F20 PIN pad ("PIN for Counter Sara")

1. **For**: the cashier who picked their name.
2. **Everything on it** (seen, `shots/routes/cashier-en-pin-pad.png`): header "Cashier mode", café name · "Front counter", "Ring on", "العربية"; title "PIN for Counter Sara"; hint "4 to 6 digits"; keys 1–9, backspace, 0, "OK" (grey until 4 digits); "Back".
3. **States**: empty (seen); wrong PIN: "Wrong PIN." as an alert under the hint (seen, `shots/routes/cashier-en-wrong-pin.png`); server failure: "Something went wrong. Try again." (C04 fail, measured; `shots/actions/C04-fail-end.png`); busy: "OK" disabled while the request runs (C04 delay: disabled at 100 ms, 1 s and end, no spinner, `busy = 0`).
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, medium (measured)**: while the PIN is checked, "OK" is disabled and nothing else changes (no spinner, no "Checking…" text). The screen looks frozen for the length of the request (C04 delay: 2.8 s measured).
- **WORDS, low**: "4 to 6 digits" tells the cashier the length but not that the PIN is set by the owner (Loyalty screen).
- **SPEED, low**: a 4-digit PIN needs 4 taps and "OK": there is no auto-submit (code: the OK button is the submit).

#### F21 Stamp panel (after sign-in)

1. **For**: the cashier, for each guest: add a stamp from the phone number, undo the last stamp, find a card, or scan a free-item code.
2. **Everything on it** (seen, `shots/routes/cashier-en-stamp-panel-empty.png`): header with the cashier name ("Counter Sara") and café · "Front counter", "Ring on", "العربية"; a card "Get order alerts on this phone." with a dark "Turn on" button (ring); "Scan a guest's order" (outline); "Orders now" with On-site / Delivery / Pickup "Open" badges and "Stop orders"; "Guest's phone number" field (placeholder "01x xxxx xxxx"); "Add stamp" (disabled grey), "Find card" (disabled outline), "Scan free-item code"; "How stamps work" (collapsed); footer "Sign out", "Help", "Leave cashier mode". Height 1.1 screens (925 px). The DOM also has the "Give 1 … ?" confirm and "Name" field after a card is found (code: `cashier-app.tsx:393`, `:433`).
3. **States**
| State | How | What they see | Picture |
|---|---|---|---|
| Empty (seen) | after sign-in | above; "Add stamp" grey, no hint why | `cashier-en-stamp-panel-empty.png` |
| Card found, "New guest •••567, 1 of 5 stamps" | type a number, "Find card" or "Add stamp" | live card text, "Add name", "Undo last stamp" enabled | measured in C01 (`shots/actions/C01-delay-end.png`) |
| Stamp added | "Add stamp" ok | "Stamp added." in a status area | measured C01 delay end |
| Undo | "Undo last stamp" ok | "Last stamp undone." | measured C02 delay end |
| Failed | any press with the server failing | "Something went wrong. Try again." as alert; the button is enabled again | C01, C02, C03 fail |
| Cooldown | the same card within the wait | "Add stamp" label becomes "Next stamp from HH:MM" | code (`:410`) |
| Ring on / off | "Turn on" | header "Ring on" or "Ring off" text | seen (header) |
| Many guests, long names | — | — | code only |
| Order arrives, multi-order list | — | — | code only (see F22) |
4. **By itself**: order alerts (ring and the "New order" takeover, F22) arrive without a tap. Timing and sound were not measured.
5. **Findings**
- **FEEDBACK, high (measured)**: a stamp press shows "Stamp added." in a status line far from the form, and during the request "Add stamp" is disabled with no spinner. C01 delay: button disabled at 100 ms and 1 s; the status line only at the end (~2.6 s).
- **PURPOSE, medium**: "Add stamp" is grey and nothing says why (it needs a phone number of at least 7 digits, `needMin`, code only). A new cashier cannot tell what to type.
- **COMPETING, medium**: at the bottom of the first view, "Add stamp" (grey), "Find card" (outline) and "Scan free-item code" (outline) each start a different job; the footer has three more buttons.
- **CROWDED, medium**: 1.1 screens with the order list, the stamp form, the footer and the "How stamps work" collapse. The order list is above the form; a cashier who only wants a stamp scrolls past the order list.
- **MISSING, medium**: no way to see a guest's card total before adding a stamp (the card shows "1 of 5 stamps" only after the add or find).
- **MISLEADING, low**: the footer says "Sign out" but the same screen has "Leave cashier mode" in the footer and the header says "Ring on". A cashier can read "Leave cashier mode" as "sign out of the phone"; the two do different things (code: sign-out keeps the phone in cashier mode; leave mode turns it off; unsure, not checked).
- **FEEDBACK, medium (measured)**: C05 "Sign out" with a failing request shows nothing in 2.9 s (action C05, fail). The cashier cannot tell whether they are still signed in.

#### F22 "New order" takeover (ring)

1. **For**: the cashier when a guest order arrives on this phone.
2. **Everything on it** (seen, `shots/routes/cashier-en-order-arrived.png`): a full red screen; title "New order"; a large card with a green "Table 4" badge, guest name "Mona", and "1× Flat white"; the rest of the card is empty red; one big white "Got it" button; footer "Sign out", "Help", "Leave cashier mode".
3. **States**: single order (seen). Two or more orders: a list with rows that have "Confirm" / "تأكيد" (done), "Ignore", "Open", and a swipe (right = confirm, left = ignore) (code: `counter-ring-host.tsx` ~150–170). "told" banner: a stamp banner at the top that hides after 8 s (code: `counter-ring-host.tsx:166`). "answerFailed" alert text (code). Not seen.
4. **By itself**: the takeover appears when an order arrives; the phone vibrates in a pattern 400 / 150 / 400 ms, repeated every 2 s (`ringer.ts:97-99`). Sound, the exact time from order to screen, and the vibration were not verified (headless browser).
5. **Findings**
- **MISLEADING, high (code, seen label)**: "Got it" does not confirm the order. Its code (`counter-ring-host.tsx:183-189`) silences the sound, removes the order from the queue on this phone and opens the order's page; it does not send a "done" to the server. A cashier who presses "Got it" believes the order is taken care of; the guest and the owner see no change.
- **MISLEADING, medium**: the screen says "New order" with a red background and a big "Got it" but the card has no price, no time and no notes; the order's total is not shown here.
- **FEEDBACK, low (code)**: after "Got it", the takeover is removed before the order page loads; if that page fails, the order is no longer on this screen (code only).
- **SPEED, medium (code)**: with several orders, each one needs a row tap ("Confirm") or a swipe (`counter-ring-host.tsx`). No bulk action was found in the code read.
- **MOTION, low (code)**: the swipe on a row is a gesture with no visible hint in the code read; motion was not watched (reduced motion).
- **unsure**: the screen is full red for every order (not a warning colour); whether a long order list scrolls was not checked.

### Waiter page (public, `/b/<slug>/waiter`, `workers/phase1-foundation/public/profile-assets/waiter.js`)

The waiter page is a public page for staff at the tables; no sign-in. It reads order codes that guests show on their phones. Orders are kept only in this phone's storage (`localStorage`). Pictures are 390×844, English, unless said otherwise.

#### F24 Table orders — empty

1. **For**: a waiter at the start of a shift, to take in orders from guests' phones.
2. **Everything on it** (seen, `shots/routes/waiter-en-empty.png`): header with the café name and avatar; "Help"; title "Table orders"; sub-text "For staff. Scan the order code on a guest's phone to see the order and its total."; dark "Scan order code"; "Open" heading; "No orders yet today."; "Done" heading; "Change cashier number" (outline).
3. **States**: empty (seen). Refused old code (F26). Twelve orders (F27). Offline reload, Arabic (code and measured; see Part 4).
4. **By itself**: nothing.
5. **Findings**
- **MISLEADING, medium**: "No orders yet today." is shown, but orders are stored on this phone only; a waiter on a different phone sees a different list. The screen does not say that the list is per phone (code: `localStorage`).
- **PURPOSE, low**: the word "order code" is not explained on the screen; the help link opens text with the rules.
- **MISSING, medium**: no screen explains why the list is empty after a new day (the list drops orders after a day; code only).

#### F25 Scan window (camera not available in the browser)

1. **For**: the waiter, to scan a guest's order code with the camera.
2. **Everything on it** (seen, `shots/routes/waiter-en-scan-window.png`): a sheet over the list; "The camera cannot open here. Allow the camera for this page and try again."; text box "Or paste the code's text (from the phone's camera app, for example)"; "Add order"; "Take a photo of the code"; "Close".
3. **States**: camera refused (seen, the message above); camera open (code: the scanner; not seen); paste accepted (measured: "Order added." in W02); paste refused (F26).
4. **By itself**: the camera scan reads codes as they come into view (code; not testable headless).
5. **Findings**
- **WORDS, medium**: "Allow the camera for this page and try again" is the only instruction; "Take a photo of the code" is a second way that the picture does not explain. Both buttons are outline and the same width.
- **MISLEADING, low**: "The camera cannot open here" suggests the phone has no camera; the real reason may be a refused permission (code).
- **LAYOUT, low**: the paste box is the main target when the camera fails; it sits under the message (seen).

#### F26 Refused old code

1. **For**: a waiter who pastes an order code that is too old.
2. **Everything on it** (seen, `shots/routes/waiter-en-refused-old.png`): the message "This order code is more than 3 hours old, so it was not added. Ask the guest to order again." under the scan button.
3. **States**: refused (seen). Refused for "not on the menu" and "not an order code" (code: the messages are in `waiter.js` and the same dialog; the strings are "This is not an order code." seen in a run where the camera blocked the paste).
4. **By itself**: nothing.
5. **Findings**
- **FEEDBACK, medium**: the refusal text sits under "Scan order code" with no icon and no colour change; it looks like a heading (seen).
- **WORDS, low**: "Ask the guest to order again" is clear; "This is not an order code." is not a fix for the waiter (no next step).

#### F27 Twelve orders and "Done"

- **Seen** (`shots/routes/waiter-en-many.png`, `waiter-en-one-done.png`, full-page pictures): twelve open cards, each with table, guest, items, service and tax, total, "Done", "Show to cashier" and "WhatsApp cashier"; the page is about 4,400 px tall (about five screens). After "Done" on Table 12 the card moves to a "Done" section at the bottom and its button reads "Reopen" (still picture; motion not checked).
- **Code** (`waiter.js:191-205, 352-358`): "Done" changes the card's status on this phone only (no request). "WhatsApp cashier" needs a saved cashier number (code).
- **Findings** (code): **MISLEADING, high**: "Done" looks like it marks the order done for the kitchen or the cashier; it changes only this phone's list (`waiter.js:358`). **MISSING, high**: there is no screen where the waiter's "Done" reaches the cashier or the owner. **SPEED, medium**: to see an order's total, the waiter opens the card (code only).

#### F28 Waiter tier 1 and offline

- Tier 1 cafés have no waiter page: `/b/<slug>/waiter` returns a short 404 page "No waiter page" (code: `src/routes/waiter-page.ts`).
- Offline: the page keeps a copy and says so on reload (code, `waiter-help.js`). Measured: not captured in the final run.
- **MISSING, medium (code)**: no message on the waiter page tells a waiter that the list is on this phone only; "Done orders are gone the next day" is in the help text only (`waiter-help.js`).

---

### Staff app (`apps/staff/`, English and Arabic, 390×844)

Staff are NexTap's own team. The staff app shows every business. It does not load `phone.css`, so buttons keep their small default sizes unless the screen sets a size. Each route below was loaded in both languages (`measure/staff.jsonl`). Only the ones with a picture or a measured action are marked seen.

| ID | Route | Heading | Visible buttons | Dark buttons (first view) | Height | Notes |
|---|---|---|---|---|---|---|
| F28 | `/` Business directory | Business directory | 4 | none | 6.67 screens (EN), 6.82 (AR) | list of businesses, search, "Show archived businesses"; seen `staff-en-directory.png` |
| F29 | `/business/:id` Business overview | Business overview | 4 | none | 5.06 / 4.87 | code and measured only |
| F30 | Branches & pages | Branches & pages | 6 | AR only: "إنشاء فرع" | 1.18 | measured |
| F31 | Profile factory | Profile factory | 5 | none | 1.00 | measured |
| F32 | Color palettes | Color palettes | 14 | none | 1.99 | measured |
| F33 | Staff access | Staff access | 7 | "Save role" ×2 | 1.00 | measured |
| F34 | Owner grants | Owner grants | 4 | "Invite owner" | 1.00 | measured; action S02 |
| F35 | Media library | Media library | 7 | none | 2.21 | measured |
| F36 | Schedules | Schedules | 5 | none | 1.00 | seen `staff-en-business_biz_cav86cldol_schedules.png`: no page selected |
| F37 | Analytics | Analytics | 5 | none | 1.00 | measured |
| F38 | Leads | Leads | 5 | none | 1.00 | measured |
| F39 | Card inventory | Card inventory | 4 | none | 1.00 | measured |
| F40 | Manufacturing | Manufacturing | 4 | "Create batch" | 1.02 | measured; action S03 |
| F41 | URL review | URL review | 3 | none | 1.00 | measured |
| F42 | Audit log | Audit log | 3 | none | 1.00 | measured |
| F43 | Support & recovery | Support & recovery | 4 | none | 1.00 | measured |
| F44 | Business settings | Business settings | 3 | none | 3.92 | measured |

Plan tier (inside Business overview, F29; action S01): seen in `shots/actions/S01-fail-end.png`. It has four radio choices (Tier 1 to Tier 4 with image limits), "Reason (required for the audit log)", and "Update plan" (dark).

Staff findings (verified in the pictures or the action rows):

- **FEEDBACK / WORDS, high (measured, seen)**: when a plan change fails, the raw code `internal_error` is shown next to "Update plan" (`S01-fail-end.png`). The same raw code appears in "Create batch" (S03 fail: status "internal_error") and "Invite owner" (S02 fail: alert "internal_error"). The owner app shows "Something went wrong. Try again." for the same kind of failure. A staff member reads a code, not a sentence.
- **MISLEADING, medium (measured, unsure of the cause)**: in one "Create batch" sample both the success line "BATCH-… created with 25 cards." and an alert "Retry — A batch can't be made again. Download its file again instead." were on screen together (S03 delay, at 100 ms, 1 s and end). Either the alert was left over from an earlier attempt in the same page or the screen shows both at once. Unsure.
- **MISLEADING, medium (measured)**: "Invite owner" (S02 delay) showed "The invitation is saved, but the email was not sent. Use Send again in…" at 100 ms, before the request had been answered. The text may come from an earlier invite in the same page. Unsure.
- **LAYOUT, medium (seen, `staff-en-directory.png`)**: on the directory the search box and the row dividers run to the right edge of the card at 390 px; the card edge is not visible on the right. Cause not checked further.
- **PURPOSE, high (seen, `staff-en-business_biz_cav86cldol_schedules.png`)**: the Schedules screen says "Pick a page to see its schedules." but the page list is empty until one is chosen, "Load schedules" is outline and looks like a search. Nothing is selected on arrival.
- **COMPETING, medium (measured)**: most staff routes have no dark button in the first view (eight of seventeen). The primary action on those screens is an outline button of the same look as "Cancel" elsewhere. Unsure whether this is intended; the staff app has no press effect (phone.css is owner-only).
- **SPEED, medium (code)**: the staff app's directory is the first screen; a staff member opens a business by a long row (name plus owner email) and then a route list (17 routes). Taps to reach "Schedules" from the directory: directory → business → sidebar → Schedules (about four taps), not measured in full.
- **MISSING, high (code)**: `staff/features/staff-state.tsx` shows the 401 text "Cloudflare Access sign-in is required. Sign in, then retry." and no sign-in control. A staff member whose access expired has no button to go to sign-in (code only).
- **BUG, low (code)**: unknown staff addresses render `NotAvailable` (`main.tsx:35`). Not seen in the browser.

---

---

## Part 2: Motion inventory

**Present (code):**

- Owner screen entry: `nx-screen-in` 0.22 s on `.nx-screen > *` (`phone.css:19`), only with `prefers-reduced-motion: no-preference`.
- Owner press: button `transition` and `:active` scale 0.97 (`phone.css`), same condition.
- Shared button: `active:translate-y-px` only (`button.tsx`).
- Help tour: `nx-help-in` (`tour.css:96`).
- Dialogs and sheets: `data-open:animate-in` duration 100 ms (dialog, alert dialog), sheet 150 / 200 ms, sidebar 200 ms.
- Morph dialog: `md-content-in`, `md-fade-in`, `md-fade-out` (`morph-dialog.css:62-70`).
- Cashier: `slideIn` element animation 180 ms ease-out with a reduced-motion check (`counter-ring-host.tsx:~118-120`); row swipe transition 160 ms (`~91-93`).
- QR "gold swarm" animation with a reduced-motion check (`gold-swarm.ts:47`).
- Spinners: `shared/components/ui/spinner.tsx:6` uses `animate-spin` **without** `motion-safe`, so it spins even when reduced motion is on. Owner `publish-feedback.tsx:21`, `catalog/save-changes.tsx:128` and `confirm-sheet.tsx:23` use `motion-safe:animate-spin`. Onboarding files also use plain `animate-spin` (excluded area).
- Skeleton `animate-pulse` (`shared/components/ui/skeleton.tsx:7`), photo picker `animate-pulse` (`photo-picker.tsx:195`).

**Absent or not found:** no view transitions API; no motion library (0 files); no toast animation; no animation found in code for a save result, a photo delete, an order arriving on the waiter page, or a waiter card moving to Done (`waiter-en-one-done.png` is a still picture; motion was not checked).

**Measured with reduced motion only.** Every route and action pass in this area used `reducedMotion: "reduce"`. The motion above is therefore from code, not from watching it.

## Part 3: Shared parts (apps owner + staff + shared, excluding tests and examples)

| Part | Where | Uses |
|---|---|---|
| `Button` (`apps/shared/components/ui/button.tsx`) | shared | 127 files (owner 97, staff 22). Sizes: `touch` 112, `sm` 92, `touch-icon` 26, `touch-lg` 20, `icon-sm` 10, `lg` 5, `icon` 2. Variants: `outline` 216, `ghost` 100, `secondary` 28, `destructive` 25, `link` 4. No spinner inside the button. |
| Raw `<button>` | owner / staff | 40 occurrences (owner 39, staff 0) |
| `Card` | shared | 18 files (owner 6, staff 12) |
| `Input` | shared | 72 files (owner 58, staff 11); `Textarea` 7 |
| `Checkbox` (component) | shared | 5 files; native checkbox 17 occurrences (owner 7, staff 7); no switch component (role=switch 0) |
| `Select` | shared | 9 files (owner 2, staff 5); native `<select>` 23 (owner 15, staff 8) |
| `AlertDialog` | shared | 8 files; `Dialog` 1 file; `Sheet` 5; `DropdownMenu` 5; `Popover` 0; `Tooltip` 2 |
| `Badge` 19, `Alert` 9, `Skeleton` 4, `Spinner` 0, `Avatar` 0 | shared | — |
| `data-state.tsx` (`LoadingState`, `EmptyState`, `ErrorState`, `AsyncRegion`) | shared | 37 files (owner 20, staff 17) |
| `PageHeader` | `owner/ui.tsx:108` | 16 owner and staff files |
| `Frame` | `owner/ui.tsx:144` | 1 definition, used on most owner forms |
| Toast library | none | 0 files; feedback is inline status text, plus the counter-ring banner (8 s) |

## Part 4: Tokens and hard-coded values (file:line examples)

- Text sizes outside the scale: `text-[15px]` ×25, `text-[13px]` ×5, `text-[17px]` ×2, `text-[11px]` ×2, `text-[11.5px]` ×2, `text-[0.6rem]`, `text-[22px]`, `text-[14.5px]`, `text-[13.5px]`.
- Radius outside the token: `rounded-[10px]` ×25 (the theme token is `--radius: 0.625rem` in `uiux/components/styles.css`).
- Hex colours outside tokens: 30 in owner, staff and shared (`shared/qr/n-logo.ts` 14, `owner/screens/onboarding/style-colours.ts` 5 — excluded area, `staff/features/palette-creator.tsx` 4, `shared/qr/profile-qr-files.ts` 2, `owner/plan-palette.tsx` 2, `branded-qr.ts` 1, `share-screen.tsx` 1, `morph-dialog.css` 1).
- Shadows: `shadow` 27, `shadow-lg` 9, `shadow-md` 6, `shadow-xl` 4, `shadow-sm` 2, `shadow-xs` 1 (six or more sizes in use).
- Text scale in use: `text-sm` 715, `text-xs` 208, `text-base` 115, `text-lg` 17, `text-xl` 28, `text-2xl` 10, `text-3xl` 2.
- Radius classes in use: `rounded-lg` 97, `rounded-md` 90, `rounded` 62, `rounded-xl` 50, `rounded-full` 45.
- Target size: owner phone CSS forces 44 px buttons and fields (`phone.css`, pointer coarse or under 768 px); staff does not load it, so staff buttons are `sm` (h-7) or `default` (h-8) on a phone. Target size of staff rows was not measured in the browser.

## Part 5: Main action per route (390×844, English, first view)

"Reachable" = the main control's bottom edge is above 844 px in the first view (no scroll). Measured in `measure/owner-en.jsonl` and `measure/staff.jsonl`.

| Route | Main job | Main control (first view) | Reachable without scroll | Other visible controls |
|---|---|---|---|---|
| Owner Home | see orders, edit page | "Edit your page" (dark) | yes, bottom at y≈300 | "Copy the editing link", "Stop orders", checklist |
| Share & QR code | share link or QR | "Share" (dark) | yes, y≈714 | "Copy link", "Print QR", "PNG", "SVG" |
| Pages | publish the page | "Publish" (dark, top bar) | yes, y≈111 | template list, edit and preview icons |
| Products | publish products, edit items | "Publish products" (dark) | yes, y≈320 | "Add product", "Add category", "Save categories", row buttons (Up, Down, Delete, Choose photo) |
| Planned changes | create a scheduled change | "New schedule" (dark, ×2) | yes, y≈320 | floating "+" |
| Media | find and delete photos | none (list) | — | "Delete" per unused photo |
| Stats | read numbers | none | — | — |
| Wi-Fi sign-ups | export the list | "Export CSV" (outline, header) | — | "All Wi-Fi forms", "Apply filters" |
| Wi-Fi setup | save Wi-Fi details | "Done" (dark) | yes, y≈832 (just) | form fields |
| Pager devices | pair and test pager | "Connect this device" (dark) | yes, y≈744 | "Stop orders", "Turn on counter mode", four "Save", "Save limits", "Send test ring" |
| Order history | read past orders | none (list) | — | — |
| Loyalty stamps | set stamp card, cashiers | "Save program" (grey until changed) | yes (about y≈430 in picture) | cashier fields, "Add", "Turn off", "Turn on cashier mode on this phone" |
| Change page link | request a new link | "Send request" (dark) | yes, y≈612 | slug and reason fields |
| People & access | invite a person | "Send invitation" (dark) | yes, y≈512 | "Save page access" further down |
| Plan & usage | read plan | none | — | — |
| Help | find an answer | none | — | 10 buttons |
| Staff directory | open a business | "New business" (outline) | yes | search, "Show archived businesses" |
| Staff business overview | plan and status | none dark | yes | (the plan-tier block with "Update plan" is on a staff route; its route was not checked) |
| Staff branches | create a branch | "إنشاء فرع" dark (AR only) | yes | — |
| Staff staff access | change a role | "Save role" (dark, ×2) | yes, y≈470 | role selects |
| Staff owner grants | invite an owner | "Invite owner" (dark) | yes, y≈372 | — |
| Staff manufacturing | create a batch | "Create batch" (dark) | yes, y≈408 | quantity field |
| Staff schedules | see a page's schedules | none (page must be picked) | — | "Select a page", "Load schedules" |
| Cashier sign-in list | pick name | one button per cashier | yes | "Turn on ring", "العربية" |
| Cashier PIN pad | enter PIN | "OK" (grey until 4 digits) | yes | keys, "Back" |
| Cashier stamp panel | add a stamp | "Add stamp" (grey until ≥7 digits) and "Turn on" (dark, ring) | yes | "Find card", "Scan free-item code", footer |
| Waiter table orders | take order codes | "Scan order code" (dark) | yes, y≈232 | "Change cashier number" |

Staff routes not in this table have no dark button and no single main action; they are listed in Part 2 (F28–F44).

## Part 6: Page length and tap to content

**Page length** (390×844, EN, document height ÷ 844): see the table in Part 2 and the staff table in Part 2 (F28–F44). Longest: staff directory 6.67; staff business overview 5.06; owner Products 4.52; waiter with 12 orders about 5.2 (full-page picture); owner Loyalty 3.88; owner Pager devices 3.37.

**Tap to first useful content** (`measure/tap-time.jsonl`, `tap-time.spec.ts`, headless, no network delay):

- Measured with the second run (heading changed and main text present): owner Loyalty stamps 126 ms, owner Products 162 ms, staff Analytics 213 ms. The earlier rows (for example 62–101 ms) were from a first run whose test accepted the old page text and are **not** used.
- **Not measured**: most sidebar taps in the second run timed out at the click (Planned changes, Media, Pager devices, Home, staff Leads, Schedules, Business settings). The sidebar link was not clickable after the previous page loaded, so the run did not reach them. The cold address `/catalog` load was not timed.
- These times are from a local stack with no delay and a headless browser. They say nothing about a phone on a slow network.

---

### Added: Arabic (ten busiest owner routes, 390×844) and 1280×800 (every owner route, English)

Pictures: `shots/routes/extra-390-ar-busy10-<route>[-full].png` and `shots/routes/extra-1280-en-<route>[-full].png`. Rows: `measure/routes-extra.jsonl`.

| Pass | Route | Screens (page length) | Dark buttons before the fold | First dark button (text @ y px) | Interactive items visible |
|---|---|---|---|---|---|
| 390-ar-busy10 | overview | 2.06 | 1 | تعديل صفحتك @300 | 12 |
| 390-ar-busy10 | catalog | 4.43 | 1 | نشر المنتجات @320 | 31 |
| 390-ar-busy10 | pages | 1 | 1 | نشرنشر الصفحة كاملة @111 | 22 |
| 390-ar-busy10 | loyalty | 3.67 | 0 | حفظ البرنامج @1621 | 14 |
| 390-ar-busy10 | pager-devices | 3.3 | 1 | ربط هذا الجهاز @744 | 10 |
| 390-ar-busy10 | order-history | 1.06 | 0 | none | 7 |
| 390-ar-busy10 | leads | 1.37 | 0 | none | 12 |
| 390-ar-busy10 | schedules | 1 | 2 | جدول جديد @300 | 8 |
| 390-ar-busy10 | media | 1.52 | 0 | none | 6 |
| 390-ar-busy10 | collaborators | 1.43 | 1 | إرسال الدعوة @512 | 8 |
| 1280-en | overview | 1.56 | 1 | Edit your page @188 | 26 |
| 1280-en | share | 1.26 | 1 | Share @412 | 25 |
| 1280-en | pages | 1.26 | 1 | PublishPublish whole page @109 | 36 |
| 1280-en | catalog | 3.4 | 1 | Publish products @188 | 56 |
| 1280-en | schedules | 1.26 | 2 | New schedule @188 | 21 |
| 1280-en | media | 1.26 | 0 | none | 19 |
| 1280-en | analytics | 1.26 | 0 | none | 19 |
| 1280-en | leads | 1.26 | 0 | none | 26 |
| 1280-en | wifi | 1.26 | 0 | none | 27 |
| 1280-en | pager-devices | 2.81 | 1 | Connect this device @668 | 23 |
| 1280-en | order-history | 1.26 | 0 | none | 20 |
| 1280-en | loyalty | 2.44 | 0 | Save program @1125 | 29 |
| 1280-en | requests | 1.26 | 1 | Send request @548 | 22 |
| 1280-en | collaborators | 1.26 | 1 | Send invitation @464 | 21 |
| 1280-en | usage | 1.45 | 0 | none | 20 |
| 1280-en | help | 2.18 | 0 | none | 24 |

The Pages route was retaken after the preview fix: `shots/routes/extra-390-en-pages*.png`, `extra-390-ar-pages*.png`, `extra-1280-en-pages*.png`, and `pages-frames-en.png` / `pages-frames-ar.png` (preview frames, see F3). All three answer 200 with no JSON text.

## Top findings

1. **MISLEADING, high (code)**: the cashier's "Got it" on a new order does not confirm the order; it only silences and opens it (F22).
2. **MISLEADING, high (code)**: the waiter's "Done" changes only this phone's list; it does not reach the cashier or the owner (F27).
3. **FEEDBACK, high (measured)**: on the owner's Loyalty screen, "Save program" goes grey while it waits, with no spinner; the result line appears above the button 400 px down (F12; A01).
4. **FEEDBACK, high (measured)**: on the stamp panel, a stamp add shows "Stamp added." far from the form, and the button is only disabled while it waits (F21; C01).
5. **WORDS / FEEDBACK, high (measured, seen)**: staff failures show the raw code `internal_error` (plan tier S01, owner invite S02 on F34, batch S03 on F40).
6. **DUPLICATE, high (seen)**: three ways to start a schedule on an empty screen (F5).
7. **PURPOSE, high (seen)**: the cashier's ring gate is a yellow screen with no button; and the screenshot named "sign-in list" is that same ring gate (F18).

## Missing screens

Walked through the real day of each person in this area. "Checked" means the search covered the whole owner, cashier, waiter and staff code, not only this area. Likelihood is my estimate. None of these items design a screen; they describe the need only.

**Café owner (owner app)**

| When | What happens today | Checked | How often (estimate) |
|---|---|---|---|
| First day, first publish | the Home checklist (3 of 4) and the Pages sheet explain the steps; there is no single "your page is live" moment beyond a status line | browser (F1, F3) | every new café, once |
| Publish fails or cannot be confirmed | the message "We couldn't confirm that it was published; it may have worked. Check y…" (A07 fail) tells the owner to check, but there is no screen that shows what is live now | browser (A07) and code | rare, but each time it happens |
| Busy hour, orders arrive on the owner's phone | the owner's app shows "Orders now" with Open / Stop orders only, not the orders themselves; live orders are on the counter and waiter devices | browser (F1) | every busy day |
| Stop orders, and then wanting to start again | the "Stop orders" sheet asks for a scope and a time (seen); whether the screen shows when the stop ends or how to resume early was not checked | browser (O04 sheet), code | often at quiet times |
| Session ends while editing | the owner app shows the sign-in screen; a half-done form may be lost (F17) | code only | occasional |
| Offline on a busy day | no global offline screen; each screen shows "Couldn't reach NexTap…" in its own place | code | occasional |
| New cashier joins | the owner adds the cashier and PIN on Loyalty (F12); the cashier then waits for the owner to do it. No screen on the counter phone to request a cashier | code and browser (F12, F19) | each new hire |
| Cashier forgets PIN | only the owner can set a "New PIN" (Loyalty); no self-service or reset code | code | weekly |
| Lost or stolen counter phone | "Remove" on Pager devices and "Turn off" for the cashier exist; no screen says "sign out this phone everywhere" or shows which phones are in counter mode | code and browser (F10, F12) | rare |
| Wrong Wi-Fi or page change request | the change page link request (F13) has no status screen after sending | code | rare |
| End of day | no end-of-day summary; Stats (F7) has no "today" totals in the first view (not checked in code in detail) | browser (F7) | every day |

**Café cashier (counter phone)**

| When | What happens today | Checked | How often (estimate) |
|---|---|---|---|
| Start of shift | ring gate (yellow screen, one tap), sign-in list, PIN | browser (F18–F20) | every shift |
| Phone does not ring | the ring gate says the phone needs one tap; there is no "test ring" or sound check on the counter phone (the owner has "Send test ring", F10) | code and browser | each shift when a phone is new |
| Busy hour, many orders | each order needs a row tap or a swipe; "Got it" only opens the order and does not confirm it (F22) | code | every busy hour |
| Guest with a wrong number | "Find card" and "Add stamp" give "Something went wrong" on failure; no way to correct a number on the card once added | browser (C01, C03) and code | often |
| Session ends mid-shift | sign-out failure shows nothing (C05 fail); the cashier cannot tell whether the phone is still signed in | browser (C05) | occasional |
| Wrong PIN | "Wrong PIN." only; no count of tries and no lock message (code not read in full) | browser (F20) | often on a new shift |
| Leaving the phone at the end of day | "Leave cashier mode" and "Sign out" both exist; what each does is not shown on the screen | browser (F21) and code | every day |

**Waiter (public waiter page)**

| When | What happens today | Checked | How often (estimate) |
|---|---|---|---|
| First shift | the empty screen says "No orders yet today." and "Scan order code"; no explanation that the list is on this phone only | browser (F24) | every new waiter |
| Camera refused | the paste box is the only path; the message does not say how to allow the camera | browser (F25) | often on new phones |
| Busy hour, twelve orders | a long single list with Done / Show to cashier / WhatsApp on each card (`waiter-en-many.png`, 12 cards, scroll) | browser (F27) | every busy hour |
| Wrong "Done" | "Reopen" brings the card back, on this phone only; the cashier and owner see nothing (`waiter-en-one-done.png`) | browser (F27) | often |
| Phone reloads or is offline | a copy of the page is kept; orders on this phone's list are the only copy | code (offline), browser (reload) | occasional |
| End of day / new day | the list drops orders after a day (help text); no export or print of the day's orders | code (`waiter-help.js`) | every day |
| Lost phone | the orders on it are gone; no way to recover them from another phone | code | rare |
| Old order code | "This order code is more than 3 hours old…" (F26); no screen for a guest who needs to be told how to re-order other than the message | browser (F26) | several times a week |

**New employee (any app)**

- No onboarding for the waiter or cashier role inside the app; the waiter has "Help" and the cashier has "Help" in the footer (seen). Both are text only (code).

**NexTap team (staff app)**

| When | What happens today | Checked | How often (estimate) |
|---|---|---|---|
| Access expired | 401 text asks to sign in with Cloudflare Access, with no sign-in button (code) | code | occasional |
| Plan change fails | raw `internal_error` next to the button (S01 fail) | browser | occasional |
| Unknown address | NotAvailable page (code) | code | rare |
| Schedules for a business | no page selected on arrival (seen) | browser | every use |

Summary of missing moments: no sign-in or session-ended screen that keeps work, no lost-phone or counter-phone revocation screen, no cashier self-service for PIN or joining, no waiter or cashier explanation of "this phone only", no end-of-day view for the owner, and no status view for a sent change-link request.

---

## Not seen

- **Motion**: the route and action passes ran with `reducedMotion: "reduce"`. The motion checks in Part 1b used normal motion. Not measured: Save pressed (M8) and the product Delete confirm (M7b–c); see Part 1b.
- **Sound and vibration**: not verifiable in a headless browser. Ring pattern is from `ringer.ts` only.
- **Live ring and multi-order list**: the two-order list rows (K04 Confirm, K05 Ignore) are in Part 1a; both errored in the final run (their buttons were not found), so they are not measured. Only Got it (K01) and the single order card (K02, K03) were measured on the cashier phone.
- **Waiter camera**: scan window was seen with no camera; the live scanner and "Take a photo" path were not.
- **Waiter offline reload**: the picture exists (`waiter-en-offline-reload.png`) but its text was not read; treat as unsure.
- **Sign-in list picture**: not captured (the file of that name is the ring gate).
- **Onboarding**: excluded by the brief.
- **Owner routes at 320 px wide**: not captured. 1280×800 is done for every owner route (Part 5, added section).
- **Arabic action samples**: only route passes (the ten busiest owner routes) ran in Arabic; no action sample was run in Arabic. Staff Arabic routes were run earlier (`measure/staff.jsonl`).
- **Plan-locked and no-permission states**: not reached (the test café is tier 4 with the owner account).
- **Session expired, server conflict (409), stale data on another phone**: not reached; code only.
- **Actions still not measured**: A09 (invite from the earlier pass; K13 covers the invite now), A10 (Revoke, button not found), O01 (Save limits, not found), W01 and W03 (stale status line; W03 picture-checked only), K04, K06–K09 and K12 (errors in Part 1a), M8 and M7b–c (motion, Part 1b).
- **Tap-to-content**: most sidebar taps did not complete (see Part 6).
- **Staff directory row layout**: the overflow was seen in one picture; not checked at other widths.
- **Missing pictures**: `cashier-en-signin-list.png` (shows the ring gate); no picture of the twelve-order owner list; no picture of the cashier multi-order list.

## Reviewer notes
- Accepted. Part 2 says "measured with reduced motion only"; that line is out of date: the M rows in Part 1 were taken with normal motion.
- Open, to take from other areas: product Save and product Delete (products report); Ready and Cancel order (cashier report); order arrival frames (cashier report, item 1).
- O03 fail shows "Wi-Fi saved" together with "Something went wrong": may be left over from the run before it. Check before calling it a bug.
- Labels were not found for 62 of 168 call sites; each redesign slice must list its own actions again from code.
