# Nothing-lost check: TASKS.md sections 1 to 7 and inventory

Checked: branch `claude/uiux-refactoring`, commit `c5e84933` (fetched 2026-12-26 about 01:45 UTC). Start commit to compare with: `24da8a90`. Other sessions keep pushing, so recheck the rows you act on.

How this was checked, and its limits:
- Read-only. No code changed, nothing pushed.
- Code only (C). No browser run, so every UX row (press counts, layout, wording on screen, 320 px) is marked CHECK, meaning it needs the running app.
- Rows whose TASKS.md text already says "Done" are listed as DONE-MARKED and not re-checked. Rows marked "Built" in the section text are listed as BUILT.
- Inventory: every quoted UI string in the 9 inventory files was searched in `apps/` and `workers/phase1-foundation/{src,public}` (case-insensitive, help text excluded). 859 entries in total, 768 unique strings. Found: 600 entries (521 unique). Not found: 259 entries (247 unique). See the update at the end for the correct counts and the one-by-one classification.

Legend: OPEN = code shows it is still not done. PARTLY = some of it is in code. DONE-CODE = code has it, confirm in app. CHECK = needs the running app. DONE-MARKED / BUILT = TASKS.md says so, not re-checked. SKIPPED = owner's decision is pending (see TASKS.md).

## 1 Shared parts

| ID | Result | Evidence and note |
|---|---|---|
| U-1 One save button ("Saving…", ✓ Saved, reason + Try again) | OPEN (likely) | No shared save button found. `apps/owner/saved.ts` only signals a save event. Confirm in app. |
| U-2 One way to show items leaving/arriving | CHECK | |
| U-3 One "are you sure" rule | PARTLY | Staff confirm sheet `apps/staff/features/confirm-sheet.tsx` (S-1 pick). Owner rule not checked. |
| U-4 One unsaved mark and leave question | PARTLY | `apps/owner/leave-guard.tsx` used by catalog, schedules, pager devices, collaborators, offers. Not on every screen. |
| U-5 One state line and one Publish | CHECK | `publish-status.tsx` exists; "Publish products" text not found any more. |
| U-6 Empty, loading, failed, offline states with a next step | CHECK | Catalog still says "Products changed elsewhere… reload, and make them again" (`catalog/index.tsx:185`); no Reload button seen in code. |
| U-7 Floating + covers rows and numbers | CHECK | |
| U-8 First-visit tour card covers main button | CHECK | |
| U-9 One word, one Arabic register, café time everywhere | CHECK | Owner day labels format `YYYY-MM-DD` keys with `timeZone: "UTC"` (order-history, sales, home texts). Probably right for day keys, but the rule says café time. Cashier/ring clock: TASKS note says still on phone clock (open). |
| U-10 Locks say what is locked, why, how to ask | PARTLY | Staff: `NoRight` shows the role and who to ask (S-10). Owner lock card contact not checked. |
| U-11 Reduced motion, 44 px targets, 320 px text | PARTLY | Reduced motion used in 11 files. Tap sizes not checked. |

## 2 Orders

Cashier phone

| ID | Result | Evidence and note |
|---|---|---|
| O-1 Orders first; stamps and stops one step away | CHECK | `screens/counter/` has more-page, bottom-bar. |
| O-2 Presses per order | CHECK | |
| O-3 Next order after Confirm (2 s) | CHECK | |
| O-4 "Being made" shows items | CHECK | "Being made (n)" exists in `order-history/made-orders.tsx`. |
| O-5 Open order shown twice | CHECK | |
| O-6 New order replaces open one with no message | CHECK | `orders/new-order.tsx`. |
| O-7 Customer cancels while ringing | CHECK | `order-rows.tsx` has a cancelled state. |
| O-8 Cancel after confirm | CHECK | |
| O-9 Ready row only "Close"; cancel from list gone | CHECK | Row still shows "Close" for cancelled rows only (`order-rows.tsx:74`). Cancel from list not seen. |
| O-10 Alerts blocked, "Turn on" does nothing, closed-app warning | CHECK | `status-lines.tsx:23` Turn on button. |
| O-12 "Got it" does not say what happens | OPEN (likely) | Ring button still "Got it" (`cashier-ring.tsx:97`, `counter-ring/copy.ts:27`). |
| O-13 Ring gate page with no button; two "Turn on" buttons compete | OPEN | Both "Turn on" (`status-lines.tsx:23`) and "Turn on ring" (`status-lines.tsx:35`) still present. |
| O-14 Confirm and Ignore no undo | PARTLY | Ring Confirm is held for Undo (`cashier-ring.tsx:1`). Ignore not checked. |
| O-15 "Ignore (fake order)" label | CHECK | Only the explanation line is in code (`new-order.tsx:96`). |
| O-16 Pill covers Find card; queue covers stamp fields | CHECK | |
| O-17 Newest order below the fold; show new one came | CHECK | |
| O-18 "New guest" for known customer without name | CHECK | Could not find the exact string in workers source; search was inconclusive. |
| O-19 Offline and ended sign-in share one message | PARTLY | Sign-in screen splits them (`apps/owner/screens/sign-in.tsx`). Order-not-confirmed wording not checked. |
| O-23 1280 px queue stretched | CHECK | |
| O-35 Counter mode off: new order changes nothing; on: ring covers screen | CHECK | |
| O-37 Turning cashier mode off asks nothing | OPEN (likely) | No confirm wording found in `counter-mode.ts` or `more-page.tsx`. Confirm in app. |
| O-41 Owner cannot see which phone rang | OPEN (likely) | No "rang" device line found (only in inventory). |

Order card and pager devices

| ID | Result | Evidence and note |
|---|---|---|
| O-40 Shared tables shown per phone | BUILT | Part done per TASKS. |

Waiter page (`workers/phase1-foundation/public/profile-assets/waiter.js`)

| ID | Result | Evidence and note |
|---|---|---|
| O-51 No alert for a new order on a waiter-only phone | OPEN | No alert, sound, vibration or notification code in waiter.js. |
| O-53 Cancelled/changed orders not shown; waiters can't see each other's | OPEN | No cancel or change handling in waiter.js. |
| O-54 13 cards, no count/search | PARTLY | Count and short rows built; no search (per TASKS). |
| O-55 New or lost phone starts empty | OPEN | By design, not changed. |
| O-57 "Call the waiter" or "bill" request from a table | OPEN | No request in waiter.js. The "bill" text there is the order total, not a request. |

Order history

| ID | Result | Evidence and note |
|---|---|---|
| O-60 to O-63, O-65 | BUILT | Per TASKS. Order history code present (`apps/owner/order-history/`). |
| O-64 States explained, Clear apart from Download | BUILT (in part) | Per TASKS. |
| O-66 Name required and sent | DONE-MARKED | |
| O-67 Links drawn as buttons lose outline | PARTLY | Fixed on cashier page only (per TASKS). `order-made.tsx` and `order-page.tsx` still use `buttonVariants`. |

## 3 Products

| ID | Result | Evidence and note |
|---|---|---|
| P-1 "Published. Your customers see it now." for empty menu | CHECK | Text in `catalog/publish-status.tsx:40`. Empty-menu case not checked. |
| P-2 "Guests see it as sold out" under every product | CHECK | `sold-out-switch.tsx:88` default note. |
| P-3 Search and filter | DONE-CODE | `catalog/product-list.tsx:92` search box "Search N products". Row photos not checked. |
| P-4 Price on the row, one press | CHECK | |
| P-5 Moving a product 40 to 1 | CHECK | Up/Down buttons still in `catalog/index.tsx`, so probably still step by step. |
| P-6 Sold out: today's list, "all back", end times | PARTLY | "Mark items sold out" in quick menu. End time: 4 AM only. "All back" not found. |
| P-7 Two product editors, two category editors | CHECK | `catalog/product-page.tsx` and `add-product.tsx`. |
| P-8 Open product about 2 screens | CHECK | |
| P-9 Products, Add, Categories on one page | CHECK | |
| P-10 No undo after delete | OPEN | `catalog/product-page.tsx:202-203` still "You can't get it back." No undo. |
| P-11 Changed elsewhere: Reload button | PARTLY | Wording now says reload (`catalog/index.tsx:185`). Button not seen. |
| P-12 Limit of products shown | CHECK | |
| P-13 Saving one product also saves other unfinished edits | CHECK | |
| P-14 Empty choice blocks save with no name | CHECK | |
| P-15 Remove a product photo | PARTLY | `media.tsx` shows "not used on the page / Delete". Product-level remove not checked. |
| P-16 Photos all "Item photo" | OPEN (name part) | Label still "Item photo" (`media.tsx:129`). "Used in N places" added (`media.tsx:157`). |
| P-17 Add form in both languages | CHECK | |
| P-18 Category with products: move them | DONE-CODE | `catalog/category-sheet.tsx:100` "Move them to:". |
| P-19 Menu import hidden in page editor | CHECK | Not in catalog code. |
| P-20 Result shown at top, away from press | CHECK | |
| P-21 Delete ends offer before product; last size row deletes chart | CHECK | |
| P-22 Planned changes: form, time zone typed by hand, "No end date" | PARTLY | "No end date" wording in `schedule-labels.ts`. Time zone is a field in `schedules.tsx:386`. Layout not checked. |
| P-23 Offers end after 7 days, only a hint in the box | OPEN | Only hint remains: "Empty means 7 days after the start." (`catalog/offer-sheet.tsx:100`). |

## 4 Page editor

| ID | Result | Evidence and note |
|---|---|---|
| E-1 Style picker takes 500 px on first open | CHECK | |
| E-2 Which changes are not live | CHECK | "changed, not published yet" not found in code. |
| E-3 Undo, older versions, take offline, change style again | OPEN | No "take the page offline" or "revert to live page" in owner live-editor. Older versions exist only in staff. |
| E-4 Order types, times, charges only from cart | CHECK | |
| E-5 Order-times question before "not ready" | CHECK | |
| E-6 Publish failed: Try again | PARTLY | Retry wired in publish bar (`live-editor-screen.tsx:346-354`). Top line text not checked. |
| E-7 Preview fails: retry | PARTLY | Retry for draft errors (`live-editor-screen.tsx:358`). |
| E-8 Phone top bar crowded | CHECK | `live-editor/top-bar.tsx`. |
| E-9 320 px titles cut | CHECK | |
| E-10 Delete acts at once; "Same hours every day" opens closed days | PARTLY | Photo delete has Undo. "Same hours every day" text not found. |
| E-11 Time zone list, no search | CHECK | |
| E-12 Offers: unfinished look saved; no preview; 7-day end | PARTLY | 7-day hint only. |
| E-13 Service card has 7 groups | CHECK | |
| E-14 Two counts for missing texts | CHECK | |
| E-15 Not editable items | CHECK | |
| E-16 Edit pill covers toolbar, drag, scroll | CHECK | |
| E-17 Loyalty, palette, style, logo, cover, Wi-Fi travel with publish unmarked | CHECK | |
| E-18 English day names in Arabic hours window | CHECK | |

## 5 Home, menus, share, Wi-Fi, plan

| ID | Result | Evidence and note |
|---|---|---|
| H-4 "Get your QR code" ticked by opening | CHECK | `home/tiles.tsx` |
| H-8 Many businesses: no search | OPEN | No search in `business-switcher-menu.tsx` or `business-switcher.tsx`. |
| H-9 Stopped orders reminder; "Rest of today" | PARTLY | "Rest of today" exists (`order-stops/texts.ts:113`). Reminder away from Home not seen. |
| H-11 Wi-Fi privacy line for customers | OPEN (likely) | No privacy line in `screens/wifi.tsx`. |
| H-12 Wi-Fi sign-ups: date cut, UTC, raw errors | CHECK | |
| H-13 Page link: raw "approved", timestamp | CHECK | |
| H-14 Plan & usage holds the page style picker | CHECK | `plan-template.tsx` is the style picker and is used from the Plan area. |
| H-15 "Remove N first" with no list | CHECK | Remove-the-rest flow for team tiers (`keep-within-plan.tsx`). Photo-limit list not checked. |
| H-16 "Tier 1" to "Tier 4" wording | CHECK | Owner tier label not found; `plan-features.tsx` has tier numbers. |
| H-17 No activity list (who changed what) | OPEN | "What changed and who did it?" not in owner code. Staff has "Recent activity" only. |

## 6 Loyalty, team, sign-in, help

| ID | Result | Evidence and note |
|---|---|---|
| G-1 Sign-in problems share one title | DONE-CODE | `sign-in.tsx`: separate offline text ("We couldn't reach NexTap") and "Sign in to continue". |
| G-2 Typed text kept when signed out | DONE-CODE | `sign-in.tsx:21` "What you typed is still here." Confirm in app. |
| G-3 Account page (email, other phones) | DONE-CODE | `screens/account.tsx`: email, "Sign out your other phones", "Message NexTap" to change email. Phone change not on screen. |
| G-4 Phone picker search | DONE-CODE | `screens/counter/staff-place-list.tsx`: search above 7 names. |
| K-1 Lesson does not continue after reload | DONE-CODE | `help/launcher.tsx:26` stores "resume" in localStorage. |
| K-2 Failed save: lesson points at wrong box | CHECK | |
| K-3 Help Arabic everyday vs formal | OPEN | Everyday words still in help topics (e.g. "دوس", "هات" in `help/topics/docs-counter.ts:33`, `docs-orders.ts:58`). Owner picked formal (2026-12-25). |

Loyalty L-1 to L-7 and team T-1 to T-5 are marked Done in TASKS.md. Not re-checked. Team remove-phones for T-5 found in code (`screens/team/remove-phones.tsx`).

## 7 Numbers

| ID | Result | Evidence and note |
|---|---|---|
| N-1 Taps labels | DONE-MARKED | Owner side per TASKS. |
| N-2 Busiest hours ignore cancelled | DONE-MARKED | Owner side per TASKS. |
| N-3 "Last 7 days" includes today | DONE-MARKED | Owner side per TASKS. |
| N-4 Today, comparison, days, download | PARTLY | Ranges Today / 7 / 30 / All (`order-history/sales-copy.ts:19`). Comparison not approved. Download not checked. |
| N-5 All branches | OPEN | No "all branches" view. This is X-12. |
| N-6 Deleted items, Arabic zero | DONE-MARKED | Owner side per TASKS. |
| N-7 Three day clocks | PARTLY | Owner side done; staff clock still open per TASKS. |
| N-8 Staff analytics per business, export | SKIPPED | Owner decision pending: tell the user at the end. Staff `analytics-export.ts` exists. |

## 8 Staff app (sections in the TASKS text, not in the table)

Rows marked "Picked" and "Built" in TASKS.md section 8 are not re-checked by a tester; only spot-checked in code.

| ID | Result | Evidence and note |
|---|---|---|
| S-1 One-press actions ask first | DONE-CODE | `staff/features/confirm-sheet.tsx`. |
| S-2 Plan change asks first | DONE-CODE | `staff/features/plan-tier.tsx:1`, sheet via `plan-change.ts`. |
| S-3 Failed create, no main page | DONE-CODE | `staff/features/missing-main-page.tsx`, `new-business.tsx`. |
| S-4 Failed publish: Try again | BUILT | Per TASKS. Not spot-checked. |
| S-5 Overview repeats Settings | DONE-CODE | `screens/workspace-overview.tsx`. |
| S-6 List and create form on one page | DONE-CODE | `new-business.tsx` own screen. |
| S-7 Schedule form always open | DONE-CODE | Per TASKS. |
| S-8 Raw English codes | PARTLY | Plain words done. Card screen (rows, typed page ID, card ID and number fields) still waits for a pick. |
| S-9 Grey buttons with no reason | BUILT | Per TASKS. Not tester-checked. |
| S-10 No right: greyed with reason | DONE-CODE | `NoRight` in staff features. |
| S-11 Order charges card disappears on failure | PARTLY | `order-charges-control.tsx` has an error state. Not checked on screen. |
| S-12 "Publish accepted" wording | DONE-CODE | Old wording not found. |
| S-13 No list of cafés that need help today | SKIPPED | Not built, cost or risk. Tell the user at the end. |
| S-14 Audit log undo/filter; card turned off | SKIPPED | Undo skipped; filter not checked. Tell the user at the end. |
| S-15 Invitations: delivered state | SKIPPED | Not built. Tell the user at the end. |
| S-16 390 px search and long names | CHECK | Search exists in `business-directory.tsx`. |
| S-17 Schedule kind drops typed text | DONE-MARKED | Plain bug fixed per TASKS. |

## Inventory check (strings from the 9 files in inventory/)

Search done as described above. These are the strings not found that look like real controls or messages, not demo data:

| Inventory file | String | Result |
|---|---|---|
| ownerhome | "What changed and who did it?" | OPEN (H-17) |
| ownerhome | "Pick what you want to do." | Gone (H-2 duplicate removed, per TASKS). Confirm. |
| ownerhome | "Is my page working?" / "Are my staff's phones ringing?" | CHECK: home health questions (X-2) |
| ownerhome | "Remove N first" | CHECK (H-15) |
| ownerhome | "Copy didn't work here…" | CHECK: copy fallback |
| waiter-and-pager | "Show to cashier" / "WhatsApp cashier" | CHECK: waiter page and send to cashier |
| waiter-and-pager | "Ignore (fake order)" | CHECK (O-15) |
| waiter-and-pager | "No devices connected." | CHECK |
| cashier | "Scan a guest's order" / "امسح طلب عميل" | CHECK: wording may have changed |
| cashier | "Not confirmed (1)" / "(2)" / "(n)" | CHECK: wording may have changed |
| products | "Add the first product to this page's catalog." | CHECK: empty catalog |
| products | "Delete <name>?" | CHECK: confirm wording (P-10) |
| products | "Item photo / 16 KB · not used on the page / Delete" | PARTLY (P-15, P-16) |
| analytics | "How many people tap your buttons and menu items." | CHECK (N-1 taps label) |
| analytics | "Tap counts come with tier 3" | CHECK: tap count tier gate |
| editor | "Same hours every day" | Not found: CHECK (E-10) |
| editor | "Does this change today's hours?" | Not found: CHECK (E-5) |
| editor | "take the page offline" / "revert to live page" | Not found: OPEN (E-3) |
| editor | "Show WhatsApp button" / "Name shown to customers" | CHECK |
| feedback | "Save page access" / "sign out this phone everywhere" | CHECK (owner screens reworded) |
| loyaltyteam | "Change the free item", "Remove a guest", "Yes, delete the card", "Change a PIN", "Turn a counter phone off", "Set a waiter's tables", "Minimum order for a stamp" | Not found by exact text. Loyalty rules are in `screens/loyalty-parts/` (rules, staff, free-item, customers). Needs the running app (L-2, L-4, L-5). |
| loyaltyteam | "Fix the boxes marked in red above." | CHECK (L-6) |
| loyaltyteam | "Manage page access", "Add a cashier or waiter", "No collaborators" | CHECK: team screen reworded |
| staffapp | "Publish needs attention" | CHECK (S-4) |
| staffapp | "Days are counted in UTC." | CHECK (N-7 staff clock) |
| staffapp | "Earlier published versions (1)" | Found in staff (`operations.tsx`) |

## Still open and missing, most important first

1. E-3: owner page cannot be taken offline or reverted; no undo, no older versions (owner side). Level 1.
2. O-51 and O-53: waiter page has no alert for a new order and does not show cancelled or changed orders. Level 1.
3. O-13: two "Turn on" buttons still compete on the ring gate. Level 2.
4. P-10: no undo after deleting a product ("You can't get it back"). Level 1.
5. P-23: offers still end after 7 days with only a hint in the box. Level 1.
6. H-17: no activity list for the owner (who changed what). Level 2.
7. H-8: no business search on the owner's switcher. Level 2.
8. N-5 (X-12): no all-branches view. Level 2.
9. O-57: no "call the waiter" or "bill" request from a table. Level 2.
10. O-12: ring button still says "Got it" and does not say what happens next. Level 1.
11. P-16: product photos still labelled "Item photo". Level 3.
12. K-3: everyday Arabic still in Help topics; owner chose formal. Level 2.
13. H-11: no privacy line on the Wi-Fi form. Level 1 (check in app first).
14. O-37: turning cashier mode off asks nothing (check in app). Level 1.
15. O-41: owner cannot see which phone rang (check in app). Level 2.
16. U-1: no shared "Saving… / Saved / Try again" button found in code (check in app). Level 1.
17. Skipped by decision, to tell the user at the end: S-13 (café help list), S-14 (audit undo), S-15 (invitation delivered state), N-8 (staff analytics per business).

Everything else in sections 1 to 7 is either marked Done in TASKS.md, found in code, or needs the running app. Those rows are in the tables above.

## Questions for the coordinator

- Should the "Done, not live" rows be re-checked here too? I treated them as marked Done.
- Should the staff section 8 rows be re-checked with a tester, or is code spot-checking enough for this pass?
- Is "Tier 1 to 4" wording still wanted on the owner side, or has it been replaced by plan names (H-16)?

---

# Update 2026-12-26: what was lost, and the inventory misses

Coordinator asked for two things: (1) for each of the 12 items, whether the start commit `24da8a90` had it, split into lost and new idea; (2) the inventory misses, classified one by one. This update replaces my earlier inventory count, which was wrong.

## Correction of the inventory count

- The 9 inventory files list 859 quoted strings in total. Some appear in more than one file.
- 768 are unique strings. Of these, 521 were found in current code and 247 were not.
- Per file: 600 of 859 entries were found, and 259 entries were not. The earlier report said "600 of 768 matched", which mixed the two counts. The numbers were not wrong in the table, but the phrase was.
- Search: fixed-string, case-insensitive, over `apps/` and `workers/phase1-foundation/{src,public}`, with help text excluded for current code. For the start commit, help text was included.

## 1. The 12 items: lost or new idea?

Nothing on the list was lost. Eight are new ideas the start commit never had. Five are existing features or wordings that are still there and only need a UI fix.

| # | Item | Start commit `24da8a90` | Verdict |
|---|---|---|---|
| 1 | E-3 owner: take page offline, revert, undo, older versions | Missing. "take the page offline", "revert to live page" not in start code (inventory: "No undo, no older version, no way to take the page offline") | NEW IDEA |
| 2 | O-51 no alert for a new order on a waiter-only phone | Missing. Start `waiter.js` has no alert, sound or vibration code | NEW IDEA |
| 3 | O-13 two "Turn on" buttons compete on the ring gate | Present. Start `counter-ring/ring-button.tsx` had "Turn on ring", and the alerts "Turn on" button was there too | NOT LOST: UI fix only |
| 4 | P-10 no undo after deleting a product | Missing (TASKS P-10 says "No undo after delete" for the start state) | NEW IDEA |
| 5 | P-23 offers end after 7 days, hint only | Present. Start code had the 7-day end (TASKS R1) | NOT LOST: UI fix only |
| 6 | H-17 owner activity list | Missing. "What changed and who did it?" not in start code. Staff had "Recent activity" only | NEW IDEA |
| 7 | H-8 business search on the switcher | Missing. Start switcher had no search | NEW IDEA |
| 8 | N-5 all-branches view | Missing (TASKS N-5, X-12) | NEW IDEA |
| 9 | O-57 "call the waiter" or "bill" request from a table | Missing. The start waiter page's "bill" was the order total, not a request | NEW IDEA |
| 10 | O-12 ring button says "Got it" | Present. Start `counter-ring/copy.ts` had "Got it" | NOT LOST: wording only |
| 11 | K-3 everyday Arabic in Help | Present. TASKS K-3 says the start Help was everyday Arabic | NOT LOST: wording only |
| 12a | P-16 product photos all named "Item photo" | Present. Start `media.tsx` had "Item photo" | NOT LOST: wording only |
| 12b | H-11 no privacy line on the Wi-Fi form | Missing. No privacy line in start Wi-Fi code | NEW IDEA |

Summary: 0 lost. New ideas: 1, 2, 4, 6, 7, 8, 9, 12b. Not lost: 3, 5, 10, 11, 12a.

## 2. Inventory misses: one by one

### 2a. Not in the start commit at all (170 unique strings)

These cannot be lost. Checked against start code (help included). Almost all are:
- demo or sample data (cafe names, prices, dates, "Ahmed K", "Mona", "Espresso 50.00", "helicopter pizza", "Typing test cake", "E2E counter phone");
- counts or templates ("N orders", "Products · N", "Not confirmed (n)", "Received at 12:55");
- labels the inventory wrote for a state (for example "EVERY DAY 8:00 AM - 11:00 PM", "TODAY'S UPDATE, 15 MIN AGO", "/current → /proposed");
- code fragments or internal ids (", act(() => ownerPost(", "loyalty.fix-confirm", "2026-12-24T12:38:38.944Z");
- or text that the start commit never had. Those are new ideas and are listed here: "What changed and who did it?", "take the page offline", "revert to live page", "sign out other devices", "sign out this phone everywhere", "Are my staff's phones ringing?", "Is my page working?", "changed, not published yet", "preview failed", "Tap counts come with tier 3", "Earlier published versions (1)", "Rang 1 device.", "Only an active administrator can manage staff access…", "That code isn't right. 4 tries left.", "Send a new code in 55 s", "Plan updated. N of M live pages republished.".

Verdict for all 170: not lost. New ideas are listed above.

### 2b. In the start commit but not in current code (77 unique strings)

Classification, with the place the words now are:

| Class | Count | Strings (start wording → where it is now) |
|---|---|---|
| Not UI (code fragment or id) | 2 | ", act(() => ownerPost(" and "loyalty.fix-confirm" |
| Help lesson name kept (control reworded) | 12 | "Change a PIN", "Change the free item", "New here?", "Set a waiter's tables", "Set up loyalty stamps", "Stamps for group orders", "Turn a cashier or waiter off or on", "Turn a counter phone off", "Wait and daily limits for stamps", "Add a cashier or waiter", "No thanks", "nothing to work on". Lesson names still in `apps/owner/help/`. |
| Reworded | 27 | See below |
| Moved | 4 | "How many people tap your buttons and menu items." → bottom of Sales (ANALYTICS_SCREEN). "Loading analytics" and "جارٍ تحميل التحليلات" → the Stats page is gone. "آخر 30 يوماً" → the 30-day range now on Sales (`order-history/sales-copy.ts:19`). |
| Removed by an approved decision | 2 | "Pick what you want to do." and "اختر ما تريد فعله." (Home duplicate removed, H-2). |
| Can't tell from code (needs the running app) | 29 | See below |
| Really gone (wording only) | 1 | "Days are counted in UTC." (staff analytics note). The clock issue it described, N-7, is still open. |

Reworded, with the new words and file:
- "Cashier added." → "Added" / "{name} can sign in now." (`loyalty-parts/staff-pages.tsx:130`)
- "Guest removed." → "Card deleted" (`loyalty-parts/customers.tsx`)
- "Remove a guest" → "Delete this card" (`loyalty-parts/customers.tsx:165`)
- "Yes, delete the card" → "Delete this card?" and a typed DELETE (`loyalty-parts/customers.tsx`)
- "Guest's phone number" → "Customer's phone number" (`loyalty-parts/`)
- "Minimum order for a stamp" → "Smallest order for a stamp" (`loyalty-parts/rules.ts`)
- "Use 2 to 20 stamps." → "Choose a stamp count within the allowed range." (`loyalty-parts/errors.ts:27`)
- "Write an amount, such as 150 or 150.50." → "Write an amount up to 1,000,000, such as 150 or 150.50." (`loyalty-parts/`)
- "Write the free item." → "Write the line." (`loyalty-parts/`)
- "Fix the boxes marked in red above." → "Check the values and try again." / "Check these stamps" (`loyalty-parts/errors.ts`)
- "Saved. It works now." → "Saved" (`loyalty-parts/`)
- "Save page access" → "Save" (`screens/team/words.ts:48`)
- "No collaborators" → "Nobody helps you yet…" (`screens/team/words.ts:36`)
- "Invitation revoked." → "Invite cancelled" (`screens/team/words.ts:41`)
- "We couldn't confirm the email was sent. Try Resend." → "…Try Send again." (`screens/team/words.ts:30`)
- "Show to cashier" → "Let the cashier scan this…" and "WhatsApp cashier" → "Send on WhatsApp" with "Cashier's WhatsApp number" (`workers/phase1-foundation/public/profile-assets/waiter.js`)
- "Ignore (fake order)" → "Ignore" (`screens/order-page.tsx`); the explanation "For a fake order. Not counted in sales." is kept.
- "Add a photo under this one" → "Add photos under this one" (`live-editor/photos/open-photo.tsx:75`)
- "Clear this page's order history on this phone?" → "Clear the orders saved on this phone?" (`screens/order-history.tsx:61`)
- "No orders in this time range." → "No orders in these days." (`order-history/sales-copy.ts:75`); "No orders on this phone yet" → "No orders yet" (`screens/order-history.tsx:58`)
- "Does this change today's hours?" → "Different hours today" (`live-editor/editors/hours-editor.tsx:137`)
- "Show me in the app" → "Show me this page" (`ui.tsx:115`)
- "places used" → "used in N places" (`screens/media.tsx:157`)
- "وقف الطلبات" → "متوقف حتى تشغّله" / "Stopped until you turn it on" (`order-stops/texts.ts:83`)
- "Save program" → one press with Saved and Undo (approved loyalty design; listed here, counted once)

Can't tell from code (29). These need the running app. The strings are not in current code, and I found no clear replacement:
- Page editor: "A tap on this branch opens", "Add in Edit", "Book now sends the guest to", "Name shown to customers", "Show WhatsApp button", "Same as phone", "Egyptian mobile, for example 01012345678.", "Same hours every day". The editor files they came from (branch, cta, social, contact editors) are not in current code by those names. The page editor was rebuilt, so the controls may now have other words. The E-10 "same hours" control is the one to check first.
- Team and access: "Access stays explicit", "Manage page access", "Business access required", "Only the business owner can manage invitations.", "No business pages are assigned to this account", "Retry access check". `access.tsx` still has a retry, but I did not find the label.
- Loyalty and orders: "Scan a guest's order" and "امسح طلب عميل" (the scan screen exists, the label does not); "Ignore (fake order)" is now "Ignore"; "الطلبات دلوقتي" (cashier tab label); "Tap the free item boxes." (help line gone from current help).
- Staff: "Create the first schedule below.", "Load schedules", "Pick a page to see its schedules." (schedules are now a page picker, S-7), "Incoming requests for this business appear here.", "Publish needs attention" and "قُبل طلب النشر…" (S-4 changed the publish message), "Product added to the catalog draft".
- Pager and waiter: "No devices connected.", "No orders yet today." and "لا توجد طلبات اليوم بعد." (waiter empty line; the owner has "No orders today.").
- Other: "See the steps with pictures".

Coverage note: the first pass only confirmed the 77 strings by search. A running-app pass is needed for the 29 "can't tell" items. The "really gone" item is wording only.

## 3. Answers to the coordinator's questions

- Lost by the start commit's standard: none of the 12 items. Eight are new ideas and five are still there.
- Inventory: 170 unique misses were never in the start commit (demo data, templates, ids, or new ideas). 77 were in the start commit: 2 non-UI, 12 help names kept, 27 reworded, 4 moved, 2 removed by decision, 29 can't tell, 1 really gone (wording only). That sums to 77.
- Items to report (really gone or can't tell): the 29 "can't tell" strings above, and the one wording note "Days are counted in UTC.". The most important to check in the app are "Same hours every day", "Show WhatsApp button", "Name shown to customers", "Scan a guest's order", and "Show to cashier"'s replacement on the waiter page.

---

# Update 2026-12-26 (running app): the 29 "can't tell" items

Run: local Worker (`start-local-worker.mjs`, run id check1), owner app on 4194, staff app on 4193, commit `c5e84933`. Owner sign-in by test headers (phase2-owner, owner@example.test, business biz-test-001, page page-test-001). A user with no access was simulated with other@example.test. Nothing was saved, published, sent or invited. Pages were only opened and read.

## Really gone or cut back (what a person can no longer see or do)

1. **"Only the business owner can manage invitations."**: the reason is gone. A user with no access to the page (other@example.test) opens Team and sees the "Invite someone" form, and the "Send invitation" button is enabled. The top line says "You don't have access to this. Ask the business owner." The server's refusal was NOT tested (I did not press Send). Steps: open `/owner/businesses/biz-test-001/pages/page-test-001/collaborators` as other@example.test, press "Invite someone". Level 1 if the server accepts the invite.
2. **"Same as phone"** (WhatsApp shortcut): the switch that copied the mobile number to WhatsApp is gone. The WhatsApp line has its own Number field only. Steps: Your page → Phone and links → WhatsApp. The owner can still type the same number, so nothing is blocked. Level 3.
3. **"Egyptian mobile, for example 01012345678."** (hint): dropped on the Mobile line. The number field still works. Steps: Your page → Phone and links → Mobile. Level 3.
4. **"Days are counted in UTC."** is now "Days are counted in the business's local time." (Analytics, staff). Not gone, but the new text says local time. N-7 still decides whether the code matches it. Not checked.

## Kept, reworded (checked in the running app or in code)

| Old text | Now | Where | How checked |
|---|---|---|---|
| Same hours every day | "Which days?" with "All days", then "What time?", "Save for N days" | Your page → Opening hours | Running app |
| Book now sends the guest to | "It opens" (segmented choice) | CTA editor, `live-editor/editors/cta-fields.tsx` | Code |
| Show WhatsApp button | "Buttons on your page" switch (on by default) | Your page → Phone and links → WhatsApp | Running app |
| Name shown to customers | "Name (optional)" | `live-editor/contact/entry-screen.tsx`, `add-screen.tsx` | Code |
| A tap on this branch opens | "A press on this location opens" | `live-editor/editors/branch-editor.tsx:57` | Code |
| Add in Edit | "Add" button, with "Customers won't see … until you add them." | `live-editor/sample-note.tsx` | Code |
| Scan a guest's order / امسح طلب عميل | "Scan order" / "مسح طلب" | `screens/counter/` | Code, cashier phone not run |
| Business access required | "You don't have access to this. Ask the business owner." | Owner app, any screen | Running app |
| Retry access check | "Retry" | `screens/access.tsx` | Running app |
| No collaborators | "Nobody helps you yet. Invite someone…" | Team page | Running app |
| No devices connected. | "No phone is connected" and "Connect the phone of whoever takes orders…" | Pager devices | Running app |
| Create the first schedule below. / Pick a page to see its schedules. | After choosing the page in the dropdown: "New planned change" and "No planned changes" | Staff → Schedules | Running app |
| Incoming requests for this business appear here. | "Requests from this business's owner appear here." | Staff → address requests | Running app |
| Publish needs attention | "No recovery items need attention" (empty state) | Staff → Support & recovery | Running app |
| No orders yet today. (waiter) | "No open orders. Ask the guest for their order code." | `waiter.js` | Code |
| Show to cashier / WhatsApp cashier | "Let the cashier scan this…" / "Send on WhatsApp" and "Cashier's WhatsApp number" | `waiter.js` | Code |
| Ignore (fake order) | "Ignore" (the "For a fake order…" line is kept) | `screens/order-page.tsx` | Code |
| How many people tap your buttons… / Loading analytics | Moved to Presses: "No presses yet. Every button and menu item on your page is counted…" / "Loading page presses" | `order-history/presses` | Code (presses page not opened with data) |
| الطلبات دلوقتي (cashier tab) | "الطلبات" | `screens/counter/` | Code |

## Not reached (needs data I did not create)

- "Access stays explicit", "Manage page access": they show with helpers. No helper is set up on biz-test-001.
- "No business pages are assigned to this account": needs an account that has a business but no page. other@example.test gets "This email has no business yet" instead.
- "Load schedules": loading text only.
- "Product added to the catalog draft": needs adding a product. Not done.
- "Tap the free item boxes.": help line, not in current help. The control "Press to pick from your menu" exists.
- "قُبل طلب النشر…" (publish accepted): needs a failed publish.
- Scan camera, cashier PIN and orders: need a cashier phone.
- "See the steps with pictures": not in the start code either. Not lost.

## Other things seen (not in the 29)

- Opening hours shows "Time zone: UTC" for the test page. Whether that is right for a Cairo café is an open question from the handoff (planned changes said UTC too).
